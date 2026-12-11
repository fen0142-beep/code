// 學員管理「班級幹部」視窗：選一個班 → 設定班長（該班學員）與各組學長（該組學員），可多位。
// - 職務存在 class_leaders，跟班級名單分開保存（重新匯入名單不會洗掉）
// - 已設定但已不在此班／此組的人：仍列出並標灰色「已不在此班」，可移除
// - 按「儲存」才寫入（saveClassLeaders 只刪移除的、只加新加的）
// 判斷邏輯在 src/lib/classLeaders.js
import { useEffect, useMemo, useState } from 'react'
import SearchableSelect from '../SearchableSelect'
import { getAllStudents, getClassLeaders, saveClassLeaders } from '../../lib/supabase'
import {
  classNamesOf, groupNamesOf, membersOf, leadersOfClass, draftToRows, isLeaderStillIn,
} from '../../lib/classLeaders'

const EMPTY_DRAFT = { classLeaders: [], groups: {} }

function RoleField({ title, ids, candidates, studentMap, className, groupName, onAdd, onRemove }) {
  const options = candidates
    .filter(s => !ids.includes(s.student_id))
    .map(s => ({ value: s.student_id, label: s.name, sublabel: s.student_id }))
  return (
    <div className="border border-gray-200 rounded-lg p-3">
      <p className="text-sm font-semibold text-gray-700 mb-2">{title}</p>
      <div className="flex flex-wrap gap-2 mb-2">
        {ids.length === 0 && <span className="text-sm text-gray-400">尚未設定</span>}
        {ids.map(id => {
          const st = studentMap.get(id)
          const still = isLeaderStillIn({ class_name: className, group_name: groupName }, st)
          return (
            <span key={id} className={`inline-flex items-center gap-1 text-sm rounded-full border px-2.5 py-1 ${
              still ? 'bg-amber-50 border-amber-200 text-gray-800' : 'bg-gray-100 border-gray-200 text-gray-400'}`}>
              {st?.name || id}
              {!still && <span className="text-xs">（已不在此班）</span>}
              <button type="button" onClick={() => onRemove(id)} className="ml-0.5 text-gray-400 hover:text-red-600" title="移除">✕</button>
            </span>
          )
        })}
      </div>
      <SearchableSelect
        value=""
        onChange={v => { if (v) onAdd(v) }}
        options={options}
        placeholder="＋ 新增…"
        searchPlaceholder="搜尋姓名／編號…"
        emptyHint="沒有可選的學員"
        clearable={false}
        className="w-full sm:w-72"
      />
    </div>
  )
}

export default function ClassLeadersModal({ onClose, onSaved }) {
  const [students, setStudents] = useState([])
  const [leaders, setLeaders] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [className, setClassName] = useState('')
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')

  async function load() {
    setLoading(true)
    setLoadError(false)
    const [st, ld] = await Promise.all([getAllStudents(''), getClassLeaders()])
    setLoading(false)
    if (st.error || ld.error) { setLoadError(true); return }
    setStudents(st.students || [])
    setLeaders(ld.leaders || [])
  }
  useEffect(() => { load() }, [])

  const studentMap = useMemo(() => new Map(students.map(s => [s.student_id, s])), [students])
  const liveClasses = useMemo(() => classNamesOf(students), [students])
  // 目前所有班名；已設定職務但班名已不存在的班也列出，方便移除
  const classOptions = useMemo(() => {
    const extra = [...new Set(leaders.map(l => l.class_name))].filter(c => !liveClasses.includes(c))
    return [...liveClasses.map(c => ({ value: c, label: c })), ...extra.map(c => ({ value: c, label: `${c}（已無此班）` }))]
  }, [liveClasses, leaders])

  const saved = useMemo(() => (className ? leadersOfClass(leaders, className) : EMPTY_DRAFT), [leaders, className])
  useEffect(() => { setDraft(saved) }, [saved])
  const dirty = JSON.stringify(draftToRows(draft)) !== JSON.stringify(draftToRows(saved))

  const groupNames = useMemo(() => {
    if (!className) return []
    const set = new Set([...groupNamesOf(students, className), ...Object.keys(draft.groups)])
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true }))
  }, [students, className, draft.groups])

  function changeClass(v) {
    if (dirty && !window.confirm('這一班還沒儲存，確定要切換嗎？（未儲存的變更會不見）')) return
    setClassName(v)
    setMsg('')
  }

  const addClassLeader = id => setDraft(d => ({ ...d, classLeaders: [...d.classLeaders, id] }))
  const removeClassLeader = id => setDraft(d => ({ ...d, classLeaders: d.classLeaders.filter(x => x !== id) }))
  const addGroupLeader = g => id => setDraft(d => ({ ...d, groups: { ...d.groups, [g]: [...(d.groups[g] || []), id] } }))
  const removeGroupLeader = g => id => setDraft(d => {
    const list = (d.groups[g] || []).filter(x => x !== id)
    const groups = { ...d.groups }
    if (list.length) groups[g] = list
    else delete groups[g]
    return { ...d, groups }
  })

  async function handleSave() {
    setSaving(true)
    setMsg('')
    const res = await saveClassLeaders(className, draftToRows(draft))
    if (!res.success) {
      setSaving(false)
      setMsg('❌ 儲存失敗，請確認網路後再試一次。')
      return
    }
    const ld = await getClassLeaders()
    setSaving(false)
    if (!ld.error) setLeaders(ld.leaders || [])
    setMsg('✅ 已儲存')
    onSaved?.()
  }

  function handleClose() {
    if (dirty && !window.confirm('還沒儲存，確定要關閉嗎？')) return
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-gray-100">
          <h3 className="text-lg font-bold text-gray-800">班級幹部</h3>
          <button type="button" onClick={handleClose} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
        </div>

        <div className="px-6 py-4 overflow-y-auto space-y-4">
          {loading && <p className="text-gray-500">讀取中…</p>}
          {loadError && (
            <p className="text-red-600">
              資料讀取失敗，請確認網路。
              <button type="button" onClick={load} className="ml-2 underline">再試一次</button>
            </p>
          )}
          {!loading && !loadError && (
            <>
              <p className="text-sm text-gray-500">班長、學長可在刷卡報名時看到自己負責的班（組）報名狀況。職務跟班級名單分開保存，重新匯入名單不會洗掉；換學期班名改了要重新指定。</p>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">選擇班級</label>
                <SearchableSelect
                  value={className}
                  onChange={changeClass}
                  options={classOptions}
                  placeholder="（請選擇班級）"
                  searchPlaceholder="搜尋班名…"
                  clearable={false}
                  className="w-full sm:w-72"
                />
              </div>

              {className && (
                <div className="space-y-3">
                  <RoleField
                    title="班長" ids={draft.classLeaders}
                    candidates={membersOf(students, className)} studentMap={studentMap}
                    className={className} groupName={null}
                    onAdd={addClassLeader} onRemove={removeClassLeader}
                  />
                  {groupNames.map(g => (
                    <RoleField
                      key={g} title={`${g} 學長`} ids={draft.groups[g] || []}
                      candidates={membersOf(students, className, g)} studentMap={studentMap}
                      className={className} groupName={g}
                      onAdd={addGroupLeader(g)} onRemove={removeGroupLeader(g)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-100">
          {msg && <span className="text-sm mr-auto">{msg}</span>}
          <button type="button" onClick={handleClose} className="border border-gray-300 text-gray-600 hover:bg-gray-50 text-sm font-medium px-4 py-2 rounded-lg">
            關閉
          </button>
          <button type="button" onClick={handleSave} disabled={!className || saving || !dirty}
            className="bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium px-5 py-2 rounded-lg disabled:opacity-50">
            {saving ? '儲存中…' : '儲存'}
          </button>
        </div>
      </div>
    </div>
  )
}
