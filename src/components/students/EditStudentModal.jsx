// 學員管理「編輯學員」視窗（點學員姓名開啟，可改姓名/電話/班級；從 StudentsPage.jsx 搬出）
// 最下方「刪除學員」：只有完全沒有報名、代報、功德主紀錄的學員才可以刪（見 getStudentDeleteBlockers）
// A 開頭（非在籍）學員多一格「CTIS 學編」：CTIS 匯出時用這個學編（格式整理與檢查用 src/lib/ctis/ctisPreview.js）
import { useState, useEffect } from 'react'
import { updateStudentFull, getStudentDeleteBlockers, deleteStudent, getStudentBrief } from '../../lib/supabase'
import { toHalfWidth, normalizeCtisIdInput } from '../../lib/ctis/ctisPreview'
import { describeDeleteBlockers, deleteFailedText, DELETE_INFO_TEXT } from '../../lib/studentDeleteHelpers'

function formFromStudent(student) {
  const classes = (student.student_classes || []).map(c => ({
    class_name: c.class_name || '',
    group_name: c.group_name || '',
  }))
  return {
    student_id: student.student_id,
    name: student.name || '',
    phone: student.phone || '',
    classes: classes.length > 0 ? classes : [{ class_name: '', group_name: '' }],
    ctis_student_id: student.ctis_student_id || '',
  }
}

const isAStudent = id => /^A/i.test(String(id || ''))

export default function EditStudentModal({ student, onClose, onSaved, onDeleted }) {
  const [editForm, setEditForm] = useState(() => formFromStudent(student))
  const [editError, setEditError] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const showCtis = isAStudent(student.student_id)
  const [ctisLoaded, setCtisLoaded] = useState(!showCtis)
  const ctisCheck = editForm.ctis_student_id.trim() ? normalizeCtisIdInput(editForm.ctis_student_id) : { value: '', error: null }

  // 刪除學員：null＝查詢中；{ canDelete, message }＝查詢結果
  const [deleteCheck, setDeleteCheck] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  useEffect(() => {
    let alive = true
    getStudentDeleteBlockers(student.student_id).then(blockers => {
      if (blockers.error) console.warn('[刪除學員] 查詢紀錄失敗：', blockers.error)
      if (alive) setDeleteCheck(describeDeleteBlockers(blockers))
    })
    return () => { alive = false }
  }, [student.student_id])

  // A 開頭學員：讀目前登記的 CTIS 學編（學員清單沒有帶這一欄）
  useEffect(() => {
    if (!showCtis) return undefined
    let alive = true
    getStudentBrief(student.student_id).then(({ student: s, error }) => {
      if (!alive) return
      if (error) setEditError(error)
      else setEditForm(f => ({ ...f, ctis_student_id: s?.ctis_student_id || '' }))
      setCtisLoaded(true)
    })
    return () => { alive = false }
  }, [showCtis, student.student_id])

  function updateEditClassRow(idx, patch) {
    setEditForm(f => ({
      ...f,
      classes: f.classes.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }))
  }

  function addEditClassRow() {
    setEditForm(f => ({ ...f, classes: [...f.classes, { class_name: '', group_name: '' }] }))
  }

  function removeEditClassRow(idx) {
    setEditForm(f => ({ ...f, classes: f.classes.filter((_, i) => i !== idx) }))
  }

  async function handleEditSave(e) {
    e.preventDefault()
    if (!editForm.name.trim()) return setEditError('姓名為必填')
    if (showCtis && ctisCheck.error) return setEditError(ctisCheck.error)
    if (showCtis && !ctisLoaded) return setEditError('CTIS 學編還在讀取中，請稍等一下再按儲存。')

    setEditSaving(true)
    const payload = {
      name: editForm.name.trim(),
      phone: editForm.phone.trim(),
      classes: editForm.classes
        .filter(c => c.class_name.trim())
        .map(c => ({ class_name: c.class_name.trim(), group_name: c.group_name.trim() })),
    }
    if (showCtis) payload.ctis_student_id = ctisCheck.value || null
    const { success, error } = await updateStudentFull(editForm.student_id, payload)
    setEditSaving(false)
    if (!success) return setEditError(`儲存失敗：${error}`)
    onClose()
    await onSaved?.()
  }

  async function handleDelete() {
    const name = student.name || ''
    const id = student.student_id
    if (!window.confirm(`確定要刪除學員「${name}」（編號 ${id}）？\n\n${DELETE_INFO_TEXT}`)) return
    setDeleting(true)
    setDeleteError('')
    const { success, error } = await deleteStudent(id)
    setDeleting(false)
    if (!success) {
      console.warn('[刪除學員] 刪除失敗：', error)
      setDeleteError(deleteFailedText(error))
      return
    }
    onClose()
    await onDeleted?.({ name, studentId: id })
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 max-h-[85vh] overflow-y-auto">
        <h3 className="text-lg font-bold text-gray-800 mb-1">編輯學員</h3>
        <p className="text-xs text-gray-400 font-mono mb-5">學員編號：{editForm.student_id}</p>
        <form onSubmit={handleEditSave} className="flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              姓名 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={editForm.name}
              onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">電話</label>
            <input
              type="text"
              value={editForm.phone}
              onChange={e => setEditForm(f => ({ ...f, phone: e.target.value }))}
              placeholder="可留空"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          {showCtis && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">CTIS 學編</label>
              <input
                type="text"
                value={editForm.ctis_student_id}
                disabled={!ctisLoaded}
                onChange={e => setEditForm(f => ({ ...f, ctis_student_id: toHalfWidth(e.target.value).toUpperCase() }))}
                placeholder={ctisLoaded ? '可留空；CTIS 批次報名時用這個學編' : '讀取中…'}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:bg-gray-50"
              />
              {ctisCheck.error
                ? <p className="text-xs text-red-500 mt-1">{ctisCheck.error}</p>
                : <p className="text-xs text-gray-400 mt-1">非在籍學員在 CTIS 的學員編號；有填的話，CTIS 批次報名就不用再手動報名</p>}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-gray-700">班級／組別</label>
              <button
                type="button"
                onClick={addEditClassRow}
                className="text-xs text-amber-700 hover:underline"
              >
                ＋ 新增一個班級
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {editForm.classes.map((c, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={c.class_name}
                    onChange={e => updateEditClassRow(idx, { class_name: e.target.value })}
                    placeholder="班級（例：初級日間班）"
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <input
                    type="text"
                    value={c.group_name}
                    onChange={e => updateEditClassRow(idx, { group_name: e.target.value })}
                    placeholder="組別（可留空）"
                    className="w-24 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  {editForm.classes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeEditClassRow(idx)}
                      className="text-gray-300 hover:text-red-500 text-lg leading-none px-1"
                      title="刪除這個班級"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-1">班級留空即代表這位學員不屬於這個班級了</p>
          </div>

          {editError && (
            <p className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {editError}
            </p>
          )}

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
              disabled={editSaving}
              className="flex-1 bg-amber-700 hover:bg-amber-800 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
            >
              {editSaving ? '儲存中…' : '儲存'}
            </button>
          </div>
        </form>

        {/* 刪除學員（最下方，降權為灰色；只限沒有任何紀錄的學員） */}
        <div className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-4 flex items-start gap-3">
          <div className="flex-1 text-xs text-gray-500">
            <p className="font-medium text-gray-600">刪除學員</p>
            <p className="mt-0.5">
              {deleteCheck === null
                ? '檢查是否可刪除…'
                : deleteCheck.canDelete ? DELETE_INFO_TEXT : deleteCheck.message}
            </p>
            {deleteError && <p className="mt-1 text-red-500">{deleteError}</p>}
          </div>
          {deleteCheck?.canDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="shrink-0 text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-300 text-gray-500 bg-white hover:bg-gray-100 hover:text-red-600 hover:border-red-300 transition-colors disabled:opacity-50"
            >
              {deleting ? '刪除中…' : '🗑 刪除學員'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
