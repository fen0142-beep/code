// 「📤 CTIS 匯出」分頁主體：讀設定／欄位對應記憶／本活動動態欄位與場次欄位，分三個區塊：
// ① 模板與欄位對應 ② 活動時間設定 ③ 預覽與匯出（CtisPreviewTable）。
// 所有計算都呼叫 src/lib/ctis/（第 1 批），這裡只管畫面、草稿與存檔。有未存檔的修改時，切換分頁或離開前會提醒。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getCtisSettings, getCtisMemory, saveCtisSettings, appendEventFields,
  getEventFields, getEventSessionFields, getEventSessions,
} from '../../lib/supabase'
import { suggestAllMappings, dropInvalidOneIfAnswered } from '../../lib/ctis/ctisSuggest'
import { candidateColumnsForFields, applyCreatedFields } from '../../lib/ctis/ctisFieldsFromTemplate'
import { withEventDates } from '../../lib/ctis/ctisTimes'
import { headerKey } from '../../lib/ctis/ctisHeader'
import CtisTemplateUpload from './CtisTemplateUpload'
import CtisColumnMapTable from './CtisColumnMapTable'
import CtisCreateFieldsModal from './CtisCreateFieldsModal'
import CtisTimeSettings from './CtisTimeSettings'
import CtisPreviewTable from './CtisPreviewTable'
import { fieldOptionValue } from './CtisColumnMapRow'

const SECTIONS = [
  { key: 'map',     label: '① 模板與欄位對應' },
  { key: 'time',    label: '② 活動時間設定' },
  { key: 'preview', label: '③ 預覽與匯出' },
]
const PERIOD_LABELS = { morning: '上午', afternoon: '下午', evening: '晚上' }
const UNSAVED_MSG = 'CTIS 批次報名設定還沒有儲存，離開後剛剛的修改會不見。確定要離開嗎？'
const flashKey = eventId => `ctis_flash_${eventId}`

/** 分頁最上方的白話步驟說明（可收合，預設展開；收合狀態不記住） */
function CtisIntroBox() {
  const [open, setOpen] = useState(true)
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-base text-amber-800">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between gap-2 text-left font-medium"
        aria-expanded={open}
      >
        <span>ℹ️ 這個分頁是做什麼的？</span>
        <span className="text-sm text-amber-700 shrink-0">{open ? '收起 ▲' : '展開 ▼'}</span>
      </button>
      {open && (
        <p className="mt-2">
          這裡用來把這場活動的報名資料，整理成山上 CTIS 可以「批次匯入」的 Excel。步驟：① 上傳山上給的模板、確認每一欄要填什麼 → ② 設定用齋與交通時間 → ③ 預覽檢查（紅色要改、黃色請確認），處理需要手動報名的人 → 下載 Excel，交給山上匯入。
        </p>
      )}
    </div>
  )
}

function sessionLabel(s) {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(s.date || '')
  const date = m ? `${+m[1]}/${+m[2]}` : (s.date || '')
  return [date, PERIOD_LABELS[s.time_period] || '', s.dharma_name || ''].filter(Boolean).join(' ')
}

function sessionFieldApplies(field, session) {
  const ids = field.show_if_session_ids || []
  if (ids.length > 0) return ids.includes(session.session_id)
  const periods = field.show_if_period || []
  return periods.length === 0 || periods.includes(session.time_period)
}

/** 分類下拉「對應報名欄位」的選項：一般欄位＋每一場的場次欄位（標示是哪一場） */
function buildFieldOptions(fields, sessionFields, sessions) {
  const list = (fields || []).map(f => ({
    value: fieldOptionValue(f.field_key), label: f.field_label, field: f, sessionId: null,
  }))
  for (const s of sessions || []) {
    for (const f of sessionFields || []) {
      if (!sessionFieldApplies(f, s)) continue
      list.push({
        value: fieldOptionValue(f.field_key, s.session_id),
        label: `【${sessionLabel(s)}】${f.field_label}`,
        field: f,
        sessionId: s.session_id,
      })
    }
  }
  return list
}

const stripSuggestion = ({ mapping: _m, suggestSource: _s, edited: _e, ...rest }) => rest

export default function CtisExportTab({ event, registrationCount = 0, onFieldsChanged }) {
  const eventId = event?.event_id
  const rootRef = useRef(null)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [memory, setMemory] = useState([])
  const [fields, setFields] = useState([])
  const [sessionFields, setSessionFields] = useState([])
  const [sessions, setSessions] = useState([])
  const [draft, setDraft] = useState(null)
  const [savedSnapshot, setSavedSnapshot] = useState('')
  const [section, setSection] = useState('map')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [showCreate, setShowCreate] = useState(false)

  const dirty = !!draft && JSON.stringify(draft) !== savedSnapshot
  const suggestCtx = useMemo(() => ({ memory, fields, event }), [memory, fields, event])

  const load = useCallback(async () => {
    if (!eventId) return
    setLoading(true)
    setLoadError('')
    const [setRes, memRes, fRes, sfRes, sRes] = await Promise.all([
      getCtisSettings(eventId), getCtisMemory(), getEventFields(eventId),
      getEventSessionFields(eventId), getEventSessions(eventId),
    ])
    const firstErr = setRes.error || memRes.error
      || (fRes.error && '讀取本活動報名欄位失敗，請重新整理再試一次。')
      || (sfRes.error && '讀取本活動場次欄位失敗，請重新整理再試一次。')
      || (sRes.error && '讀取本活動場次失敗，請重新整理再試一次。')
    if (firstErr) { setLoadError(firstErr); setLoading(false); return }

    const s = setRes.settings
    const base = {
      template_name: s.template_name ?? null,
      // 不是「需填1」的欄卻勾著「有回答就填 1」→ 自動取消
      columns: dropInvalidOneIfAnswered(s.columns || []),
      time_settings: withEventDates(s.time_settings, event),
      include_rejected: !!s.include_rejected,
    }
    setMemory(memRes.memory)
    setFields(fRes.fields)
    setSessionFields(sfRes.fields)
    setSessions(sRes.sessions)
    setSavedSnapshot(JSON.stringify(base))
    setDraft({ ...base, columns: suggestAllMappings(base.columns, { memory: memRes.memory, fields: fRes.fields, event }) })
    const flash = sessionStorage.getItem(flashKey(eventId))
    if (flash) { setMsg(flash); sessionStorage.removeItem(flashKey(eventId)) }
    setLoading(false)
  }, [eventId, event])

  useEffect(() => { load() }, [load])

  // 未存檔提醒：關閉／重新整理網頁，或點這個分頁以外的按鈕、連結（切換分頁、側邊選單）
  useEffect(() => {
    if (!dirty) return undefined
    const onBeforeUnload = e => { e.preventDefault(); e.returnValue = UNSAVED_MSG; return UNSAVED_MSG }
    const onClickCapture = e => {
      const target = e.target instanceof Element ? e.target.closest('a[href], button') : null
      if (!target || rootRef.current?.contains(target)) return
      if (!window.confirm(UNSAVED_MSG)) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClickCapture, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClickCapture, true)
    }
  }, [dirty])

  const fieldOptions = useMemo(() => buildFieldOptions(fields, sessionFields, sessions), [fields, sessionFields, sessions])
  const candidateCount = useMemo(
    () => (draft ? candidateColumnsForFields(draft.columns, fields).length : 0),
    [draft, fields],
  )

  const update = patch => { setDraft(prev => ({ ...prev, ...patch })); setMsg(''); setError('') }

  function handleTemplateApply(newColumns, fileName, message) {
    update({ template_name: fileName, columns: dropInvalidOneIfAnswered(suggestAllMappings(newColumns, suggestCtx)) })
    setMsg(message)
  }

  function handleApplySuggestions() {
    update({ columns: suggestAllMappings(draft.columns.map(stripSuggestion), suggestCtx) })
    setMsg('已把每一欄都換成系統建議，確認後請按「儲存設定」。')
  }

  function handleChangeColumn(i, next) {
    setDraft(prev => ({ ...prev, columns: prev.columns.map((c, j) => (j === i ? next : c)) }))
    setMsg('')
  }

  async function handleSave() {
    setSaving(true)
    setError('')
    setMsg('')
    const { success, error: err } = await saveCtisSettings(eventId, draft)
    setSaving(false)
    if (!success) { setError(err); return }
    setSavedSnapshot(JSON.stringify(draft))
    setMsg('✅ 已儲存 CTIS 批次報名設定，欄位對應也記下來了，下次其他活動用同樣的欄名會自動帶入。')
  }

  /** 「也匯出未核准的人」：只改這一項並馬上存（用上次儲存的設定，不會連帶存到還沒儲存的其他修改）。回傳錯誤訊息（成功回 null） */
  async function handleIncludeRejected(value) {
    const saved = savedSnapshot ? JSON.parse(savedSnapshot) : { ...draft }
    const next = { ...saved, include_rejected: value }
    const res = await saveCtisSettings(eventId, next)
    if (!res.success) return res.error
    setSavedSnapshot(JSON.stringify(next))
    setDraft(prev => ({ ...prev, include_rejected: value }))
    return null
  }

  /** 依模板建立報名欄位：只新增欄位 → 對應改成指向新欄位 → 存設定。回傳錯誤訊息（成功回 null） */
  async function handleCreateFields(newFields) {
    const res = await appendEventFields(eventId, newFields)
    if (!res.success) return res.error
    const createdKeys = new Set(res.created.map(f => headerKey(f.header)))
    const columns = applyCreatedFields(draft.columns, res.created).map(c => (
      createdKeys.has(headerKey(c.header)) ? { ...c, suggestSource: 'created', edited: false } : c
    ))
    const next = { ...draft, columns }
    const saved = await saveCtisSettings(eventId, next)
    if (!saved.success) {
      setDraft(next)
      return `報名欄位已經新增 ${res.created.length} 個，但 CTIS 設定沒有存成功：${saved.error} 請關閉視窗後按「儲存設定」。`
    }
    setShowCreate(false)
    const done = `✅ 已新增 ${res.created.length} 個報名欄位（${res.created.map(f => f.field_label).join('、')}），對應也已改成這些新欄位並儲存。可以到「報名欄位」分頁調整欄位的細節。`
    if (onFieldsChanged) {
      sessionStorage.setItem(flashKey(eventId), done)
      setSavedSnapshot(JSON.stringify(next))
      setDraft(next)
      onFieldsChanged()
    } else {
      await load()
      setMsg(done)
    }
    return null
  }

  if (loading) return <p className="text-base text-gray-500 py-8 text-center">讀取 CTIS 批次報名設定中…</p>
  if (loadError) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-5 space-y-3">
        <p className="text-base text-red-600">{loadError}</p>
        <button onClick={load} className="border border-gray-300 text-gray-700 hover:bg-gray-50 text-base px-4 py-2 rounded-lg">重新讀取</button>
      </div>
    )
  }

  const hasColumns = draft.columns.length > 0

  return (
    <div ref={rootRef} className="space-y-6">
      <CtisIntroBox />

      <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border border-gray-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex gap-2 flex-wrap">
          {SECTIONS.map(s => (
            <button
              key={s.key}
              onClick={() => setSection(s.key)}
              className={`px-4 py-2 text-base rounded-lg border transition-colors ${
                section === s.key
                  ? 'bg-amber-600 border-amber-600 text-white'
                  : 'bg-white border-gray-300 text-gray-700 hover:border-amber-400'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-base text-amber-700 font-medium">● 有修改還沒儲存</span>}
          <button
            onClick={handleSave}
            disabled={!dirty || saving}
            className="bg-amber-600 hover:bg-amber-700 text-white text-base font-semibold px-5 py-2 rounded-lg transition-colors disabled:opacity-40"
          >
            {saving ? '儲存中…' : '💾 儲存設定'}
          </button>
        </div>
      </div>

      {error && <p className="text-base text-red-600">{error}</p>}
      {msg && <p className="text-base text-green-700 px-3 py-2 bg-green-50 border border-green-200 rounded-lg">{msg}</p>}

      {section === 'map' && (
        <>
          <CtisTemplateUpload templateName={draft.template_name} columns={draft.columns} onApply={handleTemplateApply} />
          {hasColumns && (
            <CtisColumnMapTable
              columns={draft.columns}
              fieldOptions={fieldOptions}
              suggestCtx={suggestCtx}
              onChangeColumn={handleChangeColumn}
              onApplySuggestions={handleApplySuggestions}
              onOpenCreateFields={() => setShowCreate(true)}
              candidateCount={candidateCount}
            />
          )}
        </>
      )}

      {section === 'time' && (
        <CtisTimeSettings value={draft.time_settings} onChange={time_settings => update({ time_settings })} />
      )}

      {section === 'preview' && (
        <CtisPreviewTable
          event={event}
          columns={draft.columns}
          timeSettings={draft.time_settings}
          includeRejected={draft.include_rejected}
          onIncludeRejectedChange={handleIncludeRejected}
          dirty={dirty}
        />
      )}

      {showCreate && (
        <CtisCreateFieldsModal
          columns={draft.columns}
          fields={fields}
          registrationCount={registrationCount}
          onClose={() => setShowCreate(false)}
          onCreate={handleCreateFields}
        />
      )}
    </div>
  )
}
