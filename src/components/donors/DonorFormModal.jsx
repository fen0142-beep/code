// 功德主單筆新增／編輯視窗
import { useState } from 'react'
import SearchableSelect from '../SearchableSelect'
import { addEventDonor, updateEventDonor } from '../../lib/supabase'

// ── 單筆新增 / 編輯 modal ──────────────────────────────────
export default function DonorFormModal({ eventId, fields, editingDonor, studentOptions, onClose, onSaved }) {
  const isEdit = !!editingDonor
  const [form, setForm] = useState({
    student_id: editingDonor?.student_id ?? '',
    name:       editingDonor?.name       ?? '',
    answers:    Object.fromEntries(fields.map(f => [f.field_key, editingDonor?.answers?.[f.field_key] ?? ''])),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')

  // 從學員下拉選 → 自動帶入 student_id 與 name
  function pickStudent(value) {
    if (!value) {
      setForm(f => ({ ...f, student_id: '' }))
      return
    }
    const s = studentOptions.find(o => o.value === value)
    setForm(f => ({
      ...f,
      student_id: value,
      name: s?.label || f.name,
    }))
  }

  function setAnswer(key, value) {
    setForm(f => ({ ...f, answers: { ...f.answers, [key]: value } }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!form.name.trim()) { setError('姓名不可為空'); return }
    setSaving(true)
    const fn = isEdit
      ? () => updateEventDonor(editingDonor.donor_id, form)
      : () => addEventDonor(eventId, form)
    const { donor, error: err } = await fn()
    setSaving(false)
    if (err) {
      setError(err.includes('uq_event_donors')
        ? '此活動已有同一學員／同名訪客的功德主紀錄'
        : err)
      return
    }
    onSaved(donor)
  }

  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-lg rounded-2xl shadow-xl"
      >
        <div className="px-5 pt-5 pb-3 border-b flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-800">
            {isEdit ? '✏️ 編輯功德主' : '＋ 新增功德主'}
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl leading-none">×</button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">從學員清單選（選填 → 自動帶入姓名與編號）</label>
            <SearchableSelect
              value={form.student_id}
              onChange={pickStudent}
              options={studentOptions}
              placeholder="（訪客或手動輸入姓名 → 留空即可）"
              searchPlaceholder="搜尋姓名／編號…"
              className="w-full"
              clearable
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-gray-600 mb-1">姓名 *</label>
              <input
                required
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
              />
            </div>
            {fields.map(f => (
              <div key={f.field_key} className="sm:col-span-2">
                <label className="block text-xs font-medium text-gray-600 mb-1">{f.field_label}</label>
                <input
                  value={form.answers[f.field_key] ?? ''}
                  onChange={e => setAnswer(f.field_key, e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
                />
              </div>
            ))}
          </div>
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <p className="text-xs text-gray-400">提示：空白欄位不會顯示在報到頁</p>
        </div>
        <div className="px-5 py-3 border-t flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
          >取消</button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm bg-purple-600 hover:bg-purple-700 text-white rounded-lg disabled:opacity-50"
          >{saving ? '儲存中…' : (isEdit ? '儲存修改' : '新增')}</button>
        </div>
      </form>
    </div>
  )
}
