/**
 * FieldRow — 報名題目的一題（EventDetailPage、TemplatesPage、EventsPage 定期活動範本共用）
 * 收起時只顯示一行摘要（FieldSummaryRow），展開才是編輯區（FieldEditor）。
 * 只有摘要列可以拖曳排序；編輯區裡的輸入框、選取文字不會觸發拖曳。
 */
import FieldSummaryRow from './fields/FieldSummaryRow'
import FieldEditor from './fields/FieldEditor'
import { FIELD_DRAG_TYPE } from './fields/useFieldListEditor'

// 只處理「拖題目」這種拖曳；在輸入框裡拖選文字不算
const isFieldDrag = e => Array.from(e.dataTransfer?.types || []).includes(FIELD_DRAG_TYPE)

export default function FieldRow({
  field, onChange, onRemove, allFields, index,
  onDragStart, onDragOver, onDrop, isDragOver,
  expanded = false, onToggle,
}) {
  return (
    <div
      onDragOver={e => { if (!isFieldDrag(e)) return; e.preventDefault(); onDragOver?.(index) }}
      onDrop={e => { if (!isFieldDrag(e)) return; e.preventDefault(); onDrop?.(index) }}
      className={`border rounded-xl bg-white transition-all ${
        isDragOver ? 'border-amber-400 bg-amber-50 scale-[1.01]'
          : expanded ? 'border-amber-300 shadow-sm' : 'border-gray-200'
      }`}
    >
      <FieldSummaryRow
        index={index}
        field={field}
        allFields={allFields}
        expanded={expanded}
        onToggle={onToggle}
        onDragStart={onDragStart}
        onDragEnd={() => onDragOver?.(null)}
      />
      {expanded && (
        <FieldEditor
          field={field}
          allFields={allFields}
          onChange={onChange}
          onRemove={onRemove}
        />
      )}
    </div>
  )
}
