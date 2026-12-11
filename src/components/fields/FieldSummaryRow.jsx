// 報名題目收起時的一行摘要：拖曳把手、題號、題目、題型、必填、條件、選項簡述。點一下展開／收起。
// 整列可拖曳排序（draggable 只放在這一列，不放在編輯區）。
import { fieldSummary } from '../../lib/fields/fieldSummary'
import { FIELD_DRAG_TYPE } from './useFieldListEditor'

function Tag({ className, children }) {
  return <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${className}`}>{children}</span>
}

export default function FieldSummaryRow({ index, field, allFields, expanded, onToggle, onDragStart, onDragEnd }) {
  const s = fieldSummary(field, allFields)
  return (
    <div
      draggable
      onDragStart={e => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData(FIELD_DRAG_TYPE, String(index))
        onDragStart?.(index)
      }}
      onDragEnd={onDragEnd}
      onClick={onToggle}
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle?.() } }}
      className={`flex items-center gap-2 px-3 py-2.5 cursor-pointer select-none rounded-xl ${
        expanded ? 'bg-amber-50 rounded-b-none border-b border-amber-200' : 'hover:bg-gray-50'
      }`}
    >
      <span
        className="cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-500 text-base leading-none px-0.5"
        title="按住拖曳調整順序"
      >⠿</span>
      <span className="text-sm text-gray-400 w-6 text-right shrink-0">{index + 1}.</span>
      <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
        <span className={`text-sm font-medium mr-1 ${field.field_label ? 'text-gray-800' : 'text-gray-400'}`}>
          {field.field_label || '（還沒填欄位名稱）'}
        </span>
        <Tag className="bg-blue-50 text-blue-700 border border-blue-200">{s.typeLabel}</Tag>
        {s.required && <Tag className="bg-red-50 text-red-600 border border-red-200">必填</Tag>}
        {s.conditionText && <Tag className="bg-purple-50 text-purple-700 border border-purple-200">{s.conditionText}</Tag>}
        {s.optionsText && <span className="text-xs text-gray-400 truncate">{s.optionsText}</span>}
      </div>
      <span className="text-xs text-gray-400 shrink-0">{expanded ? '收起 ▲' : '編輯 ▼'}</span>
    </div>
  )
}
