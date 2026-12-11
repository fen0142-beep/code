// 職責：綜合看板用的台北時間日期工具（純函式）。
// 日期一律用 'YYYY-MM-DD' 字串（台北時間）表示，避免時區換算錯誤。
import { taipeiDateString } from '../eventRetention.js'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

/** 任何時間（Date、ISO 字串、'YYYY-MM-DD'）→ 台北日期 'YYYY-MM-DD'；無效回 null */
export function toTaipeiDate(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'string' && DATE_RE.test(value)) return value
  return taipeiDateString(value instanceof Date ? value : new Date(value))
}

function toUtcMs(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** 'YYYY-MM-DD' 加 n 天 */
export function addDays(dateStr, n) {
  if (!dateStr) return null
  return new Date(toUtcMs(dateStr) + n * 86400000).toISOString().slice(0, 10)
}

/** b − a 的天數（同一天為 0） */
export function diffDays(a, b) {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / 86400000)
}

/** a 到 b（含頭尾）的每一天；a > b 回空陣列 */
export function dateRange(a, b) {
  if (!a || !b) return []
  const out = []
  for (let d = a; d <= b; d = addDays(d, 1)) out.push(d)
  return out
}

/** 'YYYY-MM-DD' → 'MM/DD'（看板橫軸） */
export function formatMonthDay(dateStr) {
  if (!dateStr) return ''
  return `${dateStr.slice(5, 7)}/${dateStr.slice(8, 10)}`
}

/** 'YYYY-MM-DD' → 星期中文（日、一…六） */
export function weekdayZh(dateStr) {
  if (!dateStr) return ''
  return WEEKDAYS[new Date(toUtcMs(dateStr)).getUTCDay()]
}
