// 場次子題目（程式內部仍叫「場次共用子欄位」event_session_fields）編輯器（純 controlled，受 value/onChange 控制）
//
// 目前只有 EventSessionFieldsPanel 用它（活動設定 ④，auto-save）。
// 2026-12-09 介面優化第 4 批：改成跟「報名題目」一致的白話版——每題一行摘要、點一下展開、一次只展開一題。
//
// 兩種回呼（時機跟改版前完全一樣）：
//   onChange(next)  — 編輯中（輸入框打字、選項改字、新增空白選項）。父元件只更新 state，不存。
//   onCommit(next)  — 行為完成、需要存（輸入框離開 onBlur、換題型、必填、出現時機、看板統計用途、
//                     停車車種、刪選項、新增／刪除題目、上移／下移）。EventSessionFieldsPanel 收到就存。
// 若父元件不需要區分 onChange / onCommit，可只傳 onChange。
import { useMemo, useState } from 'react'
import { FIELD_TYPE_CHOICES } from '../lib/fieldTypes'
import { patchMeta, renameMetaKey } from '../lib/fields/optionMeta'
import {
  PERIOD_LABEL, PERIOD_ORDER, SESSION_FIELD_TYPES, appearMode, sessionFieldSummary,
} from '../lib/fields/sessionFieldSummary'
import { DASHBOARD_ROLES as FIELD_DASHBOARD_ROLES, PARKING_KINDS } from './fields/FieldAdvanced'

// 清洗與檢查已搬到 src/lib/fields/sessionFieldsSave.js；這裡照舊轉出，呼叫端不用改
export { cleanSessionFieldsForSave, validateSessionFields } from '../lib/fields/sessionFieldsSave'

const PERIOD_OPTIONS = PERIOD_ORDER.map(value => ({ value, label: PERIOD_LABEL[value] }))

// 題型按鈕：只有這裡支援的三種，名稱沿用報名題目的白話
const TYPE_CHOICES = FIELD_TYPE_CHOICES.filter(c => SESSION_FIELD_TYPES.includes(c.type))

// 看板統計用途：沿用報名題目的白話；場次子題目跟改版前一樣不提供「統計身分別」
const DASHBOARD_ROLES = FIELD_DASHBOARD_ROLES.filter(r => r.value !== 'identity')

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-400'

function slugifyLabel(label) {
  const trimmed = (label || '').trim().toLowerCase()
  if (!trimmed) return ''
  return trimmed
    .replace(/[\s／/\-—,，、。.]+/g, '_')
    .replace(/[^a-z0-9_一-龥]+/g, '')
    .slice(0, 32)
}

const EMPTY_FIELD = () => ({
  _key: typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : String(Math.random()),
  field_id: null,
  field_key: '',
  field_label: '',
  field_type: 'radio',
  options: [],
  show_if_period: [],
  show_if_session_ids: [],
  required: true,
  dashboard_role: null,
  option_meta: null,
})

/**
 * 把外部傳入的 fields（可能來自 DB / 模板）正規化加上 _key（穩定的 React key）
 * 外部 value 變動時用 useMemo 重算。
 */
function ensureKeys(fields) {
  return (Array.isArray(fields) ? fields : []).map(f => ({
    _key:           f._key || f.field_id || (typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : String(Math.random())),
    field_id:       f.field_id ?? null,
    field_key:      f.field_key ?? '',
    field_label:    f.field_label ?? '',
    field_type:     f.field_type || 'radio',
    options:        Array.isArray(f.options) ? f.options : [],
    show_if_period: Array.isArray(f.show_if_period) ? f.show_if_period : [],
    show_if_session_ids: Array.isArray(f.show_if_session_ids) ? f.show_if_session_ids : [],
    required:       f.required ?? true,
    dashboard_role: f.dashboard_role || null,
    option_meta:    f.option_meta || null,
  }))
}

function sessionOptionLabel(s) {
  const dateStr = s.date ? (() => {
    const [, mm, dd] = s.date.split('-')
    return `${parseInt(mm)}/${parseInt(dd)}`
  })() : ''
  const periodLabel = PERIOD_OPTIONS.find(p => p.value === s.time_period)?.label || s.time_period || ''
  const parts = [dateStr, periodLabel].filter(Boolean).join(' ')
  return s.dharma_name ? `${parts}・${s.dharma_name}` : parts
}

export default function SessionFieldsEditor({
  value,
  onChange,
  onCommit,                  // 若未提供則 fallback 用 onChange
  heading = '📋 場次子欄位',
  description = '學員勾選任一場次時，下方會出現的問題（例：午齋、停車）。可以指定只在某些時段或某些場次出現。',
  emptyHint = '還沒有場次子欄位，點下方「＋ 新增欄位」開始設定',
  statusSlot = null,         // 父元件想顯示 saving 狀態時塞進這個位置（右上角）
  sessions = [],              // 該活動實際場次陣列（含 session_id/date/time_period/dharma_name），有值才提供「只在某些場次」
}) {
  const fields = useMemo(() => ensureKeys(value), [value])
  const commit = onCommit || onChange
  const [expandedKey, setExpandedKey] = useState(null) // 一次只展開一題（用 _key 記，上移下移後仍是同一題）

  function update(next)   { onChange(next) }
  function emit(next)     { commit(next) }

  function updateField(key, patch) {
    update(fields.map(f => f._key === key ? { ...f, ...patch } : f))
  }
  function commitField(key, patch) {
    emit(fields.map(f => f._key === key ? { ...f, ...patch } : f))
  }

  function addField() {
    const nf = EMPTY_FIELD()
    emit([...fields, nf])
    setExpandedKey(nf._key) // 新增後自動展開新題
  }
  function removeField(key) {
    emit(fields.filter(f => f._key !== key))
    if (expandedKey === key) setExpandedKey(null)
  }
  function moveUp(idx) {
    if (idx === 0) return
    const next = [...fields]
    ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
    emit(next)
  }
  function moveDown(idx) {
    if (idx === fields.length - 1) return
    const next = [...fields]
    ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
    emit(next)
  }

  return (
    <div className="mt-4 bg-emerald-50 rounded-xl border border-emerald-200 p-4 sm:p-5">
      <div className="flex items-start justify-between mb-3 gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-emerald-800">{heading}</p>
          {description && <p className="text-xs text-gray-600 mt-0.5">{description}</p>}
        </div>
        {statusSlot}
      </div>

      {fields.length === 0 ? (
        <p className="text-sm text-gray-500 text-center py-4 bg-white rounded-lg border border-dashed border-emerald-200">
          {emptyHint}
        </p>
      ) : (
        <div className="space-y-2">
          {fields.map((f, idx) => {
            const expanded = expandedKey === f._key
            return (
              <div key={f._key} className={`bg-white border rounded-lg ${expanded ? 'border-emerald-400 shadow-sm' : 'border-emerald-200'}`}>
                <SessionFieldSummaryRow
                  index={idx}
                  field={f}
                  sessions={sessions}
                  expanded={expanded}
                  isFirst={idx === 0}
                  isLast={idx === fields.length - 1}
                  onToggle={() => setExpandedKey(k => (k === f._key ? null : f._key))}
                  onMoveUp={() => moveUp(idx)}
                  onMoveDown={() => moveDown(idx)}
                />
                {expanded && (
                  <SessionFieldEditor
                    field={f}
                    fields={fields}
                    sessions={sessions}
                    updateField={updateField}
                    commitField={commitField}
                    emit={emit}
                    onRemove={() => removeField(f._key)}
                  />
                )}
              </div>
            )
          })}
        </div>
      )}

      <button
        type="button"
        onClick={addField}
        className="mt-3 text-sm text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition-colors"
      >
        ＋ 新增欄位
      </button>
    </div>
  )
}

/** 收起時的一行：▲▼、題號、題目、題型、必填、出現時機。點文字區展開／收起。 */
function SessionFieldSummaryRow({ index, field, sessions, expanded, isFirst, isLast, onToggle, onMoveUp, onMoveDown }) {
  const s = sessionFieldSummary(field, sessions)
  return (
    <div className={`flex items-center gap-2 px-2 py-2 ${expanded ? 'bg-emerald-50/60 border-b border-emerald-100 rounded-t-lg' : ''}`}>
      <div className="flex flex-col shrink-0">
        <button type="button" onClick={onMoveUp} disabled={isFirst} title="上移"
          className="px-1 leading-none rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 disabled:opacity-20 text-xs">▲</button>
        <button type="button" onClick={onMoveDown} disabled={isLast} title="下移"
          className="px-1 leading-none rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 disabled:opacity-20 text-xs">▼</button>
      </div>
      <button type="button" onClick={onToggle} aria-expanded={expanded}
        className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap text-left">
        <span className="text-sm text-gray-400 w-5 text-right shrink-0">{index + 1}.</span>
        <span className={`text-sm font-medium mr-1 ${field.field_label ? 'text-gray-800' : 'text-gray-400'}`}>
          {field.field_label || '（還沒填欄位名稱）'}
        </span>
        <span className="text-xs px-2 py-0.5 rounded-full whitespace-nowrap bg-blue-50 text-blue-700 border border-blue-200">{s.typeLabel}</span>
        {s.required && <span className="text-xs px-2 py-0.5 rounded-full whitespace-nowrap bg-red-50 text-red-600 border border-red-200">必填</span>}
        {s.appearText && <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">{s.appearText}</span>}
      </button>
      <button type="button" onClick={onToggle} className="text-xs text-gray-400 shrink-0 px-1">{expanded ? '收起 ▲' : '編輯 ▼'}</button>
    </div>
  )
}

/** 展開後的編輯區。每個動作呼叫 updateField（只改畫面）或 commitField／emit（存檔）的時機，跟改版前一一對應。 */
function SessionFieldEditor({ field: f, fields, sessions, updateField, commitField, emit, onRemove }) {
  // 使用者在「這題在哪些場次出現？」自己選的方式；沒選過就依資料判斷（場次指定優先，跟前台規則一樣）
  const [chosenMode, setChosenMode] = useState(null)
  const periods = f.show_if_period || []
  const sessionIds = f.show_if_session_ids || []
  const mode = chosenMode ?? appearMode(f)
  const canPickSessions = sessions.length > 0 || sessionIds.length > 0
  const showParkingMeta = f.dashboard_role === 'parking_kind' && f.field_type === 'radio'

  function setOption(i, val) {
    const prev = (f.options || [])[i]
    const opts = [...(f.options || [])]
    opts[i] = val
    const newMeta = prev !== val ? renameMetaKey(f.option_meta, prev, val) : f.option_meta
    updateField(f._key, { options: opts, option_meta: newMeta })
  }
  function addOption() {
    updateField(f._key, { options: [...(f.options || []), ''] })
  }
  function removeOption(i) {
    const removed = (f.options || [])[i]
    commitField(f._key, {
      options: (f.options || []).filter((_, j) => j !== i),
      option_meta: renameMetaKey(f.option_meta, removed, ''),
    })
  }

  // 切換出現方式：選「所有場次」才清掉兩種設定並存檔；選另外兩種只換畫面，等使用者真的點了時段／場次才存
  function changeMode(next) {
    setChosenMode(next)
    if (next === 'all' && (periods.length > 0 || sessionIds.length > 0)) {
      commitField(f._key, { show_if_period: [], show_if_session_ids: [] })
    }
  }
  function togglePeriod(period) {
    const next = periods.includes(period) ? periods.filter(p => p !== period) : [...periods, period]
    const patch = { show_if_period: next }
    // 使用者自己切到「只在某些時段」：場次指定會蓋過時段，所以這時才清掉場次指定
    if (chosenMode === 'periods' && sessionIds.length > 0) patch.show_if_session_ids = []
    commitField(f._key, patch)
  }
  function toggleSessionId(sessionId) {
    const next = sessionIds.includes(sessionId) ? sessionIds.filter(id => id !== sessionId) : [...sessionIds, sessionId]
    const patch = { show_if_session_ids: next }
    // 使用者自己切到「只在某些場次」：這時才清掉用不到的時段設定（舊資料只打開看、點場次都不會清）
    if (chosenMode === 'sessions' && periods.length > 0) patch.show_if_period = []
    commitField(f._key, patch)
  }

  return (
    <div className="p-3 sm:p-4 space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">欄位名稱</label>
        <input
          value={f.field_label}
          onChange={e => {
            const label = e.target.value
            const patch = { field_label: label }
            if (!f.field_id && (!f.field_key || f.field_key === slugifyLabel(f.field_label))) {
              patch.field_key = slugifyLabel(label)
            }
            updateField(f._key, patch)
          }}
          onBlur={() => emit(fields)}
          placeholder="例：午齋"
          className={inputCls}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">欄位類型</label>
        <div className="grid grid-cols-3 gap-2 max-w-md">
          {TYPE_CHOICES.map(c => {
            const active = f.field_type === c.type
            return (
              <button
                key={c.type}
                type="button"
                onClick={() => { if (!active) commitField(f._key, { field_type: c.type }) }}
                className={`border rounded-lg px-2 py-1.5 text-left transition-colors ${
                  active ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-gray-300 text-gray-700 hover:border-emerald-400'
                }`}
              >
                <span className="block text-sm font-medium">{c.label}</span>
                <span className={`block text-xs ${active ? 'text-emerald-100' : 'text-gray-400'}`}>{c.hint || ' '}</span>
              </button>
            )
          })}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer w-fit">
        <input
          type="checkbox"
          checked={f.required ?? true}
          onChange={e => commitField(f._key, { required: e.target.checked })}
          className="accent-emerald-600 w-4 h-4"
        />
        一定要填（必填）
      </label>

      {f.field_type === 'radio' && (
        <div>
          <label className="block text-sm font-medium text-gray-600 mb-1">選項</label>
          <div className="space-y-2">
            {(f.options || []).map((opt, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-xs text-gray-400 w-4 text-right">{i + 1}.</span>
                <input
                  value={opt}
                  onChange={e => setOption(i, e.target.value)}
                  onBlur={() => emit(fields)}
                  placeholder={`選項 ${i + 1}`}
                  className={`flex-1 min-w-0 ${inputCls}`}
                />
                <button type="button" onClick={() => removeOption(i)} title="刪除此選項"
                  className="text-gray-300 hover:text-red-400 text-lg leading-none px-1">×</button>
              </div>
            ))}
            <button type="button" onClick={addOption}
              className="text-sm text-emerald-700 hover:text-emerald-900 border border-dashed border-emerald-300 hover:border-emerald-500 px-3 py-1 rounded">
              ＋ 新增選項
            </button>
          </div>
        </div>
      )}

      <div className="bg-purple-50/50 border border-purple-100 rounded-lg px-3 py-2.5 space-y-2">
        <div className="flex items-center gap-2 flex-wrap text-sm text-gray-700">
          <span>這個欄位在哪些場次出現？</span>
          <select value={mode} onChange={e => changeMode(e.target.value)}
            className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-400">
            <option value="all">所有場次</option>
            <option value="periods">只在某些時段</option>
            {canPickSessions && <option value="sessions">只在某些場次</option>}
          </select>
        </div>
        {mode === 'periods' && (
          <div className="flex gap-2 flex-wrap">
            {PERIOD_OPTIONS.map(p => {
              const on = periods.includes(p.value)
              return (
                <button key={p.value} type="button" onClick={() => togglePeriod(p.value)}
                  className={'text-sm px-3 py-1 rounded-lg border transition-colors ' + (
                    on ? 'bg-emerald-100 border-emerald-400 text-emerald-800' : 'bg-white border-gray-300 text-gray-500 hover:bg-gray-50'
                  )}>
                  {p.label}{on ? ' ✓' : ''}
                </button>
              )
            })}
          </div>
        )}
        {mode === 'sessions' && (
          <div className="flex flex-wrap gap-2">
            {sessions.map(s => (
              <label key={s.session_id}
                className="flex items-center gap-1 text-sm bg-white border border-emerald-200 rounded px-2 py-0.5 cursor-pointer">
                <input type="checkbox" checked={sessionIds.includes(s.session_id)}
                  onChange={() => toggleSessionId(s.session_id)} className="accent-emerald-600" />
                {sessionOptionLabel(s)}
              </label>
            ))}
          </div>
        )}
      </div>

      <details className="border border-gray-200 rounded-lg">
        <summary className="px-3 py-2 text-sm text-gray-500 cursor-pointer select-none">進階設定（一般不用動）</summary>
        <div className="px-3 pb-3 pt-1 space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              欄位代號<span className="text-gray-400 font-normal ml-1">（自動填入，通常不需更改）</span>
            </label>
            <input
              value={f.field_key}
              onChange={e => updateField(f._key, { field_key: e.target.value })}
              onBlur={() => emit(fields)}
              placeholder="自動填入"
              className={`sm:w-72 text-gray-500 ${inputCls}`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              看板統計用途<span className="text-gray-400 font-normal ml-1">（推動看板用；不確定就留「一般欄位」）</span>
            </label>
            <select
              value={f.dashboard_role || ''}
              onChange={e => commitField(f._key, { dashboard_role: e.target.value || null })}
              className="border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-400"
            >
              {DASHBOARD_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          {showParkingMeta && (
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">每個選項代表的車種</label>
              {(f.options || []).length === 0 && <p className="text-xs text-gray-400">先在上面新增選項</p>}
              <div className="space-y-1.5 max-w-sm">
                {(f.options || []).map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-sm text-gray-700 flex-1 min-w-0 truncate">{opt || `選項 ${i + 1}`}</span>
                    <select
                      value={f.option_meta?.[opt] || ''}
                      onChange={e => commitField(f._key, { option_meta: patchMeta(f.option_meta, opt, e.target.value) })}
                      className="border border-emerald-200 bg-emerald-50 text-emerald-800 rounded px-1.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-400"
                    >
                      {PARKING_KINDS.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </details>

      <div className="flex justify-end">
        <button type="button" onClick={onRemove}
          className="text-red-500 hover:text-red-700 hover:bg-red-50 text-sm px-3 py-1.5 rounded-lg border border-red-200 transition-colors">
          🗑 刪除這個欄位
        </button>
      </div>
    </div>
  )
}
