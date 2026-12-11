// 職責：報名題目收起時的一行摘要文字（純函式，不碰畫面、不碰資料庫）。
// 單元測試：test/unit_field_summary.mjs
import { FIELD_TYPE_LABEL } from '../fieldTypes.js'

const OPTION_MAX_CHARS = 12
const OPTION_MAX_LIST = 3

function shorten(text) {
  const s = String(text ?? '')
  return s.length > OPTION_MAX_CHARS ? s.slice(0, OPTION_MAX_CHARS) + '…' : s
}

/** 條件顯示的題目，是不是「身分別」類（看板統計身分別，或代號就是 identity） */
function isIdentityField(parent, key) {
  return parent?.dashboard_role === 'identity' || key === 'identity'
}

/** show_if → 一句白話；沒有條件回空字串 */
export function conditionText(field, allFields = []) {
  const showIf = field?.show_if
  if (!showIf) return ''
  const key = Object.keys(showIf)[0]
  if (!key) return ''
  const value = String(showIf[key] ?? '')
  const parent = (allFields || []).find(f => f.field_key === key)
  if (isIdentityField(parent, key)) return `只有${value || '（未選）'}看到`
  const title = parent?.field_label || key
  return `${title}選${value || '（未選）'}才看到`
}

/** 單選／複選的選項簡述；其他題型回空字串 */
export function optionsText(field) {
  if (field?.field_type !== 'radio' && field?.field_type !== 'checkbox') return ''
  const opts = field.options || []
  if (opts.length === 0) return '還沒有選項'
  if (opts.length > OPTION_MAX_LIST) return `${opts.length} 個選項`
  return opts.map(shorten).join('／')
}

/** 一題的摘要：{ typeLabel, required, conditionText, optionsText } */
export function fieldSummary(field, allFields = []) {
  return {
    typeLabel: FIELD_TYPE_LABEL[field?.field_type] ?? (field?.field_type || ''),
    required: field?.required ?? true,
    conditionText: conditionText(field, allFields),
    optionsText: optionsText(field),
  }
}
