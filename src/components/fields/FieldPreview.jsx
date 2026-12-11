// 「學員看到的樣子」預覽：用前台同一個 DynamicForm 畫出目前畫面上的題目（含還沒儲存的修改）。
// 試填的答案只存在這個元件裡，不會存進資料庫。
import { useState } from 'react'
import DynamicForm from '../DynamicForm'

export default function FieldPreview({ fields, editingIndex }) {
  const [answers, setAnswers] = useState({})
  // DynamicForm 用 field_id 當 key，新加還沒儲存的題目沒有 field_id，補一個預覽用的
  const previewFields = (fields || [])
    .filter(f => f.field_key)
    .map((f, i) => ({ ...f, field_id: f.field_id ?? `preview_${i}` }))
  const editing = editingIndex !== null && editingIndex !== undefined ? fields[editingIndex] : null

  return (
    <div className="border border-gray-200 rounded-xl bg-white overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-gray-50 border-b border-gray-200">
        <span className="text-sm font-medium text-gray-700">👀 學員看到的樣子</span>
        <button type="button" onClick={() => setAnswers({})} className="text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded px-2 py-0.5">清除試填</button>
      </div>
      <div className="px-4 py-2 text-xs text-gray-500 border-b border-gray-100 space-y-1">
        <p>可以在下面試填，看看有條件的欄位會不會出現；試填的內容不會存起來。</p>
        {editing && (
          <p className="bg-yellow-50 border border-yellow-200 text-yellow-800 rounded px-2 py-1">
            正在修改：{editing.field_label || '（還沒填欄位名稱）'}
          </p>
        )}
      </div>
      <div className="p-4 max-h-[70vh] overflow-y-auto">
        {previewFields.length === 0
          ? <p className="text-sm text-gray-400 text-center py-6">還沒有欄位</p>
          : <DynamicForm fields={previewFields} answers={answers} onChange={setAnswers} />}
      </div>
    </div>
  )
}
