// 報名題目的「進階設定（一般不用動）」：題目代號、看板統計用途、停車車種對照。預設收起來。
// value 與存法都和改版前 FieldRow 相同（dashboard_role、option_meta 格式不變）。
import { patchMeta } from '../../lib/fields/optionMeta'

// 看板統計用途（原「看板角色」）；value 是存進資料庫的值，不能改
export const DASHBOARD_ROLES = [
  { value: '',             label: '一般欄位（不特別統計）' },
  { value: 'identity',     label: '統計身分別人數' },
  { value: 'lunch_total',  label: '統計午齋份數' },
  { value: 'parking_kind', label: '統計停車車種' },
]

// 停車車種：每個選項代表的車種
export const PARKING_KINDS = [
  { value: '',           label: '—' },
  { value: 'motorcycle', label: '機車' },
  { value: 'car',        label: '汽車' },
  { value: 'none',       label: '不算' },
]

const inputCls = 'border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-amber-400'

export default function FieldAdvanced({ field, onChange }) {
  const options = field.options || []
  const optionMeta = field.option_meta || null
  const showParkingMeta = field.dashboard_role === 'parking_kind' && field.field_type === 'radio'

  return (
    <details className="border border-gray-200 rounded-lg">
      <summary className="px-3 py-2 text-sm text-gray-500 cursor-pointer select-none">進階設定（一般不用動）</summary>
      <div className="px-3 pb-3 pt-1 space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">
            欄位代號<span className="text-gray-400 font-normal ml-1">（自動填入，通常不需更改）</span>
          </label>
          <input
            value={field.field_key}
            onChange={e => onChange({ ...field, field_key: e.target.value })}
            className={`w-full sm:w-72 text-gray-500 ${inputCls}`}
            placeholder="自動填入"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">
            看板統計用途<span className="text-gray-400 font-normal ml-1">（推動看板用；不確定就留「一般欄位」）</span>
          </label>
          <select
            value={field.dashboard_role || ''}
            onChange={e => onChange({ ...field, dashboard_role: e.target.value || null })}
            className={inputCls}
          >
            {DASHBOARD_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        {showParkingMeta && (
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">每個選項代表的車種</label>
            {options.length === 0 && <p className="text-xs text-gray-400">先在上面新增選項</p>}
            <div className="space-y-1.5 max-w-sm">
              {options.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-sm text-gray-700 flex-1 min-w-0 truncate">{opt || `選項 ${i + 1}`}</span>
                  <select
                    value={optionMeta?.[opt] || ''}
                    onChange={e => onChange({ ...field, option_meta: patchMeta(optionMeta, opt, e.target.value) })}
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
  )
}
