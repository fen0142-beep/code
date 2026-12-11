// 報名題目展開後的編輯區：題目文字、題型按鈕、必填、選項、條件一句話、進階設定、刪除這題。
// 寫回 field 的方式跟改版前的 FieldRow 完全相同（欄位名稱、格式都不變）。
import { FIELD_TYPE_CHOICES } from '../../lib/fieldTypes'
import { renameMetaKey } from '../../lib/fields/optionMeta'
import FieldConditionEditor from './FieldConditionEditor'
import FieldAdvanced from './FieldAdvanced'

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-amber-400'

export default function FieldEditor({ field, allFields, onChange, onRemove }) {
  const options = field.options || []
  const optionMeta = field.option_meta || null
  const hasOptions = field.field_type === 'radio' || field.field_type === 'checkbox'

  function handleLabelBlur(label) {
    // 還沒有題目代號時，離開輸入框就用題目文字當代號（同改版前）
    if (!field.field_key && label) onChange({ ...field, field_label: label, field_key: label })
  }

  function setOption(i, val) {
    const prev = options[i]
    const next = [...options]
    next[i] = val
    const newMeta = prev !== val ? renameMetaKey(optionMeta, prev, val) : optionMeta
    onChange({ ...field, options: next, option_meta: newMeta })
  }

  function removeOption(i) {
    const newMeta = renameMetaKey(optionMeta, options[i], '')
    onChange({ ...field, options: options.filter((_, j) => j !== i), option_meta: newMeta })
  }

  return (
    <div className="p-4 space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">欄位名稱</label>
        <input
          value={field.field_label}
          onChange={e => onChange({ ...field, field_label: e.target.value })}
          onBlur={e => handleLabelBlur(e.target.value)}
          className={inputCls}
          placeholder="例：身分別、是否掛單、午齋"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-600 mb-1">欄位類型</label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {FIELD_TYPE_CHOICES.map(c => {
            const active = field.field_type === c.type
            return (
              <button
                key={c.type}
                type="button"
                onClick={() => onChange({ ...field, field_type: c.type })}
                className={`border rounded-lg px-2 py-1.5 text-left transition-colors ${
                  active ? 'bg-amber-600 border-amber-600 text-white' : 'bg-white border-gray-300 text-gray-700 hover:border-amber-400'
                }`}
              >
                <span className="block text-sm font-medium">{c.label}</span>
                <span className={`block text-xs ${active ? 'text-amber-100' : 'text-gray-400'}`}>{c.hint || ' '}</span>
              </button>
            )
          })}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer w-fit">
        <input
          type="checkbox"
          checked={field.required ?? true}
          onChange={e => onChange({ ...field, required: e.target.checked })}
          className="accent-amber-600 w-4 h-4"
        />
        一定要填（必填）
      </label>

      {hasOptions && (
        <div>
          <label className="block text-sm font-medium text-gray-600 mb-1">選項</label>
          <div className="space-y-2">
            {options.map((opt, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-xs text-gray-400 w-4 text-right">{i + 1}.</span>
                <input
                  value={opt}
                  onChange={e => setOption(i, e.target.value)}
                  className={`flex-1 ${inputCls}`}
                  placeholder={`選項 ${i + 1}`}
                />
                <button type="button"
                  onClick={() => removeOption(i)}
                  className="text-gray-300 hover:text-red-400 text-lg leading-none px-1 transition-colors"
                  title="刪除此選項"
                >×</button>
              </div>
            ))}
            <button type="button"
              onClick={() => onChange({ ...field, options: [...options, ''] })}
              className="text-sm text-amber-700 hover:text-amber-900 border border-dashed border-amber-300 hover:border-amber-500 px-3 py-1 rounded transition-colors"
            >＋ 新增選項</button>
          </div>
        </div>
      )}

      <FieldConditionEditor field={field} allFields={allFields} onChange={onChange} />

      <FieldAdvanced field={field} onChange={onChange} />

      <div className="flex justify-end pt-1">
        <button type="button"
          onClick={onRemove}
          className="text-red-500 hover:text-red-700 hover:bg-red-50 text-sm px-3 py-1.5 rounded-lg border border-red-200 transition-colors"
        >🗑 刪除這個欄位</button>
      </div>
    </div>
  )
}
