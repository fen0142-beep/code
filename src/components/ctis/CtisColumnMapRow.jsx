// CTIS 匯出 ①：欄位對應表的一列——欄名、山上說明（可收合）、資料來源下拉、細項（選欄位／選項對照／計算種類／統一值）。
// 只負責顯示與改 mapping，計算一律由 src/lib/ctis/ 處理。
import { buildIdentityOptionMap, withEditedFlag, allowsOneIfAnswered } from '../../lib/ctis/ctisSuggest'

export const KIND_OPTIONS = [
  { value: 'student', label: '學員資料' },
  { value: 'field',   label: '對應報名欄位' },
  { value: 'calc',    label: '系統計算' },
  { value: 'manual',  label: '師父填' },
  { value: 'blank',   label: '留空' },
]

const STUDENT_SOURCES = [
  { value: 'student_id', label: '學員編號（CTIS 學編）' },
  { value: 'name',       label: '姓名' },
  { value: 'surname',    label: '姓（系統從姓名拆）' },
  { value: 'given_name', label: '名（系統從姓名拆）' },
  { value: 'seq',        label: '序號（1、2、3…）' },
  { value: 'dharma_name', label: '法名（系統沒有，會是空白）' },
]

// 規格 3.1 calc 清單的白話名稱
export const CALC_OPTIONS = [
  { value: 'arrive_date',      label: '抵寺日期' },
  { value: 'arrive_time',      label: '抵寺時間' },
  { value: 'leave_date',       label: '離寺日期' },
  { value: 'leave_time',       label: '離寺時間' },
  { value: 'depart_date',      label: '出發日期（搭精舍車才有）' },
  { value: 'depart_time',      label: '出發時間（搭精舍車才有）' },
  { value: 'serve_start_date', label: '護持開始日期（義工才有）' },
  { value: 'serve_start_time', label: '護持開始時間（義工才有）' },
  { value: 'serve_end_date',   label: '護持結束日期（義工才有）' },
  { value: 'serve_end_time',   label: '護持結束時間（義工才有）' },
  { value: 'ride',             label: '搭車（有搭車填 1）' },
  { value: 'ride_info',        label: '搭車資訊（日期＋大車／小車）' },
  { value: 'parking',          label: '需要停車證（自行開車填 1）' },
  { value: 'plate',            label: '車牌號碼' },
  { value: 'meal',             label: '用齋' },
  { value: 'attend_all',       label: '有報名就填 1' },
]

const MEAL_OPTIONS = [
  { value: 'breakfast', label: '早齋' },
  { value: 'lunch',     label: '午齋' },
  { value: 'dinner',    label: '藥石' },
]

const SOURCE_TAGS = {
  memory:  { text: '上次記憶', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  rule:    { text: '內建規則', cls: 'bg-green-50 text-green-700 border-green-200' },
  attend:  { text: '內建規則', cls: 'bg-green-50 text-green-700 border-green-200' },
  label:   { text: '同名欄位', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  created: { text: '依模板新建的欄位', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
}

const selectCls = 'border border-gray-300 rounded-lg px-2 py-1.5 text-base bg-white max-w-full'

export const optionText = opt => (typeof opt === 'string' ? opt : (opt?.label ?? opt?.value ?? ''))
export const fieldOptionValue = (fieldKey, sessionId) => `${sessionId || ''}|${fieldKey || ''}`

function defaultMappingFor(kind) {
  if (kind === 'student') return { kind, source: 'name' }
  if (kind === 'field') return { kind, fieldKey: '' }
  if (kind === 'calc') return { kind, calc: '' }
  return { kind }
}

/** 選了某個欄位後的 optionMap：單選且有允許清單才需要；身分別用預設對照，其他同名的直接對上 */
function initialOptionMap(field, column) {
  const allowed = column.rule?.allowed || []
  if (field?.field_type !== 'radio' || allowed.length === 0) return undefined
  const isIdentity = field.field_key === 'identity' || field.dashboard_role === 'identity' || /身分別/.test(column.header)
  if (isIdentity) return buildIdentityOptionMap(field)
  const map = {}
  for (const o of field.options || []) {
    const t = optionText(o)
    if (t && allowed.includes(t)) map[t] = t
  }
  return map
}

function OptionMapEditor({ field, allowed, optionMap, onChange }) {
  const opts = (field?.options || []).map(optionText).filter(Boolean)
  if (opts.length === 0) return null
  return (
    <div className="mt-2 border border-gray-200 rounded-lg p-2 bg-gray-50">
      <p className="text-sm text-gray-600 mb-1">選項對照（左邊是我們報名表的選項，右邊選山上允許的值）</p>
      <table className="text-base">
        <tbody>
          {opts.map(o => (
            <tr key={o}>
              <td className="pr-2 py-0.5 text-gray-800">{o}</td>
              <td className="pr-2 text-gray-400">→</td>
              <td className="py-0.5">
                <select
                  className={selectCls}
                  value={optionMap?.[o] ?? ''}
                  onChange={e => {
                    const next = { ...(optionMap || {}) }
                    if (e.target.value === '') delete next[o]
                    else next[o] = e.target.value
                    onChange(next)
                  }}
                >
                  <option value="">（照原樣填入）</option>
                  {allowed.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function CtisColumnMapRow({ column, index, fieldOptions, suggestCtx, onChange }) {
  const m = column.mapping || { kind: 'manual' }
  const allowed = column.rule?.allowed || []
  // 改回跟系統建議完全一樣 → 小標恢復原本的來源；不一樣 → 已手動調整（比對在 ctisSuggest.js）
  const setMapping = mapping => onChange(withEditedFlag(column, mapping, suggestCtx))

  const selectedField = m.kind === 'field'
    ? fieldOptions.find(o => o.value === fieldOptionValue(m.fieldKey, m.sessionId))
    : null
  const tag = column.edited
    ? { text: '已手動調整', cls: 'bg-amber-50 text-amber-800 border-amber-300' }
    : SOURCE_TAGS[column.suggestSource]

  return (
    <tr className="align-top">
      <td className="px-3 py-3 text-gray-400 text-sm">{index + 1}</td>
      <td className="px-3 py-3 min-w-[9rem]">
        <p className="text-base font-semibold text-gray-800 break-all">{column.header}</p>
        {tag && <span className={`inline-block mt-1 text-xs border rounded-full px-2 py-0.5 ${tag.cls}`}>{tag.text}</span>}
        {column.note && (
          <details className="mt-1">
            <summary className="text-sm text-gray-500 cursor-pointer select-none hover:text-gray-700">山上說明</summary>
            <p className="text-sm text-gray-700 whitespace-pre-wrap mt-1 bg-gray-50 rounded p-2">{column.note}</p>
          </details>
        )}
      </td>
      <td className="px-3 py-3">
        <select
          className={selectCls}
          value={m.kind}
          onChange={e => setMapping(defaultMappingFor(e.target.value))}
        >
          {KIND_OPTIONS.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
      </td>
      <td className="px-3 py-3 min-w-[16rem]">
        {m.kind === 'student' && (
          <select className={selectCls} value={m.source || ''} onChange={e => setMapping({ kind: 'student', source: e.target.value })}>
            {STUDENT_SOURCES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        )}

        {m.kind === 'field' && (
          <div>
            <select
              className={selectCls}
              value={selectedField ? selectedField.value : ''}
              onChange={e => {
                const opt = fieldOptions.find(o => o.value === e.target.value)
                if (!opt) { setMapping({ kind: 'field', fieldKey: '' }); return }
                const next = { kind: 'field', fieldKey: opt.field.field_key }
                if (opt.sessionId) next.sessionId = opt.sessionId
                const om = initialOptionMap(opt.field, column)
                if (om) next.optionMap = om
                setMapping(next)
              }}
            >
              <option value="">— 請選擇報名欄位 —</option>
              {fieldOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {m.fieldKey && !selectedField && (
              <p className="text-sm text-red-600 mt-1">原本對應的欄位「{m.fieldKey}」已經不在本活動，請重新選擇。</p>
            )}
            {selectedField && selectedField.field.field_type === 'radio' && allowed.length > 0 && (
              <OptionMapEditor
                field={selectedField.field}
                allowed={allowed}
                optionMap={m.optionMap}
                onChange={optionMap => setMapping({ ...m, optionMap })}
              />
            )}
            {selectedField && allowsOneIfAnswered(column) && (
              <label className="flex items-center gap-2 mt-2 text-base text-gray-600">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-blue-600"
                  checked={!!m.oneIfAnswered}
                  onChange={e => {
                    const next = { ...m }
                    if (e.target.checked) next.oneIfAnswered = true
                    else delete next.oneIfAnswered
                    setMapping(next)
                  }}
                />
                有回答就填 1（不填回答內容）
              </label>
            )}
          </div>
        )}

        {m.kind === 'calc' && (
          <div className="flex flex-wrap gap-2">
            <select
              className={selectCls}
              value={m.calc || ''}
              onChange={e => setMapping(e.target.value === 'meal'
                ? { kind: 'calc', calc: 'meal', meal: m.meal || 'lunch' }
                : { kind: 'calc', calc: e.target.value })}
            >
              <option value="">— 請選擇計算種類 —</option>
              {CALC_OPTIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            {m.calc === 'meal' && (
              <select className={selectCls} value={m.meal || 'lunch'} onChange={e => setMapping({ ...m, meal: e.target.value })}>
                {MEAL_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )}
          </div>
        )}

        {m.kind === 'manual' && (
          <div>
            <input
              type="text"
              className="border border-gray-300 rounded-lg px-2 py-1.5 text-base w-full"
              placeholder="整欄統一值（可空白）"
              value={m.fixed ?? ''}
              onChange={e => {
                const v = e.target.value
                setMapping(v === '' ? { kind: 'manual' } : { kind: 'manual', fixed: v })
              }}
            />
            <p className="text-sm text-gray-500 mt-1">
              {m.fixed ? '每個人這一欄都會填這個值。' : '空白＝到預覽時再一格一格填。'}
            </p>
          </div>
        )}

        {m.kind === 'blank' && <p className="text-sm text-gray-500 py-1.5">匯出時這一欄一律空白。</p>}
      </td>
    </tr>
  )
}
