// 學員管理「新增學員」視窗（從 StudentsPage.jsx 搬出）
// - 在籍學員：手填山上編號；字母開頭的編號保留給系統自動編號，不收
// - 非在籍／親友：系統自動編號（前綴＋民國年＋流水號，見 src/config/studentId.js）
// - 防止覆蓋：importStudents 是 upsert，送出前一律再查一次編號是否已存在；
//   自動編號撞號（兩台電腦同時新增）就重新產生，手填已存在就詢問合併／覆蓋
import { useState, useEffect } from 'react'
import { importStudents, generateSelfStudentId, getStudentForAdd } from '../../lib/supabase'
import { SELF_ID_PREFIX } from '../../config/studentId'
import { normalizeStudentId } from '../../lib/studentIdHelpers'

const EMPTY_FORM = { student_id: '', name: '', class_name: '', group_name: '' }
const MODE_ENROLLED = 'enrolled'
const MODE_SELF = 'self'

export default function AddStudentModal({ onClose, onSaved }) {
  const [mode, setMode] = useState(MODE_ENROLLED)
  const [addForm, setAddForm] = useState(EMPTY_FORM)
  const [addError, setAddError] = useState('')
  const [addSaving, setAddSaving] = useState(false)
  const [addSuccess, setAddSuccess] = useState(false)
  const [savedId, setSavedId] = useState('')

  // 單筆衝突詢問
  const [conflictModal, setConflictModal] = useState(false)
  const [pendingAddRow, setPendingAddRow] = useState(null)
  const [pendingExisting, setPendingExisting] = useState(null)

  // 非在籍自動編號
  const [selfId, setSelfId] = useState({ studentId: '', lastId: null, loading: false, error: '' })

  async function refreshSelfId() {
    setSelfId(s => ({ ...s, loading: true, error: '' }))
    const { studentId, lastId, error } = await generateSelfStudentId()
    setSelfId({ studentId: studentId ?? '', lastId, loading: false, error: error ? `產生編號失敗：${error}` : '' })
    return studentId
  }

  useEffect(() => {
    if (mode === MODE_SELF && !addSuccess) refreshSelfId()
  }, [mode, addSuccess]) // eslint-disable-line react-hooks/exhaustive-deps

  async function doAddStudent(row, classMode) {
    setAddSaving(true)
    const { success, error } = await importStudents([row], { classMode })
    setAddSaving(false)
    if (!success) return setAddError(`儲存失敗：${error}`)
    setSavedId(row.student_id)
    setAddSuccess(true)
    await onSaved?.()
  }

  // 非在籍：確認自動編號沒被別人用掉，撞號就重新產生（最多試 3 次）
  async function resolveFreeSelfId() {
    let candidate = selfId.studentId || await refreshSelfId()
    for (let i = 0; i < 3 && candidate; i++) {
      const { student, error } = await getStudentForAdd(candidate)
      if (error) { setAddError(`檢查編號失敗：${error}`); return null }
      if (!student) return candidate
      candidate = await refreshSelfId()
    }
    setAddError('自動編號一直撞號，請稍後再試一次')
    return null
  }

  async function handleAddStudent(e) {
    e.preventDefault()
    const { name, class_name, group_name } = addForm
    const isSelf = mode === MODE_SELF
    const manualId = normalizeStudentId(addForm.student_id)
    if (!isSelf && !manualId) return setAddError('學員編號為必填')
    if (!isSelf && manualId.startsWith(SELF_ID_PREFIX)) {
      return setAddError('英文字母開頭的編號保留給系統自動編號，請改用非在籍選項')
    }
    if (!name.trim()) return setAddError('姓名為必填')

    setAddError('')
    setAddSaving(true)

    let studentId = manualId
    if (isSelf) {
      studentId = await resolveFreeSelfId()
      if (!studentId) { setAddSaving(false); return }
    }

    const row = {
      student_id: studentId,
      name: name.trim(),
      class_name: class_name.trim(),
      group_name: group_name.trim(),
    }

    if (!isSelf) {
      // 送出前再查一次資料庫（不只看畫面上目前載入的名單）→ 已存在就詢問合併或覆蓋
      const { student: existing, error } = await getStudentForAdd(studentId)
      if (error) { setAddSaving(false); return setAddError(`檢查編號失敗：${error}`) }
      if (existing) {
        setAddSaving(false)
        setPendingAddRow(row)
        setPendingExisting(existing)
        setConflictModal(true)
        return
      }
    }

    setAddSaving(false)
    await doAddStudent(row, 'replace')
  }

  function continueAdding() {
    setAddSuccess(false)
    setAddForm(EMPTY_FORM)
    setSavedId('')
  }

  const existingHasClasses = (pendingExisting?.student_classes ?? []).length > 0

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">

        {/* 編號已存在：詢問合併或覆蓋 */}
        {conflictModal ? (
          <div>
            <h3 className="text-lg font-bold text-gray-800 mb-2">
              {existingHasClasses ? '學員已有班級紀錄' : '這個學員編號已存在'}
            </h3>
            <p className="text-sm text-gray-600 mb-5">
              編號 <span className="font-mono">{pendingAddRow?.student_id}</span> 目前是「{pendingExisting?.name}」
              {existingHasClasses ? '，且已有班級' : ''}。存檔後姓名會改成「{pendingAddRow?.name}」。請選擇處理方式：
            </p>
            <div className="flex flex-col gap-3">
              <button
                disabled={addSaving}
                onClick={async () => {
                  setConflictModal(false)
                  await doAddStudent(pendingAddRow, 'merge')
                  setPendingAddRow(null)
                }}
                className="w-full bg-green-600 hover:bg-green-700 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
              >
                合併（保留原班級，加上這個新班級）
              </button>
              <button
                disabled={addSaving}
                onClick={async () => {
                  setConflictModal(false)
                  await doAddStudent(pendingAddRow, 'replace')
                  setPendingAddRow(null)
                }}
                className="w-full bg-red-500 hover:bg-red-600 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
              >
                覆蓋（清掉原班級，只留這次填的）
              </button>
              <button
                onClick={() => { setConflictModal(false); setPendingAddRow(null) }}
                className="w-full border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2.5 rounded-xl transition-colors"
              >
                取消
              </button>
            </div>
            {addError && (
              <p className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">
                {addError}
              </p>
            )}
          </div>
        ) : addSuccess ? (
          <div className="text-center py-8">
            <div className="text-5xl mb-4">✅</div>
            <p className="text-xl font-bold text-gray-800 mb-2">新增完成</p>
            <p className="text-gray-500 mb-6">
              學員「<span className="font-medium text-amber-700">{addForm.name}</span>」已儲存
              {savedId && <>（編號 <span className="font-mono font-medium text-amber-700">{savedId}</span>）</>}
            </p>
            <div className="flex gap-3">
              <button
                onClick={continueAdding}
                className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2.5 rounded-xl transition-colors"
              >
                繼續新增
              </button>
              <button
                onClick={onClose}
                className="flex-1 bg-amber-700 hover:bg-amber-800 text-white font-medium py-2.5 rounded-xl transition-colors"
              >
                關閉
              </button>
            </div>
          </div>
        ) : (
          <>
            <h3 className="text-lg font-bold text-gray-800 mb-5">新增學員</h3>
            <form onSubmit={handleAddStudent} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                {[
                  [MODE_ENROLLED, '在籍學員（填山上編號）'],
                  [MODE_SELF, '非在籍／親友（系統自動編號）'],
                ].map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <input
                      type="radio"
                      name="add-student-mode"
                      checked={mode === value}
                      onChange={() => { setMode(value); setAddError('') }}
                      className="accent-amber-600"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  學員編號 <span className="text-red-500">*</span>
                </label>
                {mode === MODE_SELF ? (
                  <>
                    <input
                      type="text"
                      readOnly
                      value={selfId.loading ? '產生中…' : selfId.studentId}
                      className="w-full border border-gray-200 bg-gray-50 rounded-lg px-3 py-2 text-sm font-mono text-gray-700"
                    />
                    <p className="text-xs text-gray-400 mt-1">
                      {SELF_ID_PREFIX}＋民國年＋流水號{selfId.lastId ? `，接續上一號 ${selfId.lastId}` : '，今年第一號'}
                    </p>
                    {selfId.error && <p className="text-xs text-red-500 mt-1">{selfId.error}</p>}
                  </>
                ) : (
                  <input
                    type="text"
                    value={addForm.student_id}
                    onChange={e => setAddForm(f => ({ ...f, student_id: e.target.value }))}
                    placeholder="例：115005662"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  姓名 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={addForm.name}
                  onChange={e => setAddForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="例：王大明"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">班級</label>
                <input
                  type="text"
                  value={addForm.class_name}
                  onChange={e => setAddForm(f => ({ ...f, class_name: e.target.value }))}
                  placeholder="例：初級日間班（可留空）"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">組別</label>
                <input
                  type="text"
                  value={addForm.group_name}
                  onChange={e => setAddForm(f => ({ ...f, group_name: e.target.value }))}
                  placeholder="例：1 組（可留空）"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              {addError && (
                <p className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {addError}
                </p>
              )}

              <p className="text-xs text-gray-400">
                {mode === MODE_SELF
                  ? '存檔前會再確認編號沒有被別人用掉，撞號會自動換下一號'
                  : '若學員編號已存在，會詢問要合併或覆蓋'}
              </p>

              <div className="flex gap-3 mt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2.5 rounded-xl transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={addSaving || (mode === MODE_SELF && (selfId.loading || !selfId.studentId))}
                  className="flex-1 bg-amber-700 hover:bg-amber-800 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
                >
                  {addSaving ? '儲存中…' : '儲存'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
