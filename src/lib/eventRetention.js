// 職責：活動封存／報名個資保存期限的純函式（不連線 Supabase，可單元測試）。
// 到期規則與資料庫 purge_expired_event_data() 一致：
//   結束日 = date_end，沒有就用 date_start；兩者都沒有 → 不會清除。
//   結束日＋期限 <= 台北今天 → 到期（滿期限當天就到期）。
//   月份相加遇到月底時比照 PostgreSQL：日數超過該月天數就取該月最後一天（例 11/30＋3 個月 = 2/28）。
import { RETENTION_GENERAL_YEARS, RETENTION_RECURRING_MONTHS } from '../config/eventRetention.js'

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000

/** 台北時間的日期字串 YYYY-MM-DD */
export function taipeiDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return null
  return new Date(d.getTime() + TAIPEI_OFFSET_MS).toISOString().slice(0, 10)
}

/** 活動結束日（date_end，沒有就用 date_start；都沒有回傳 null） */
export function eventEndDate(ev) {
  return ev?.date_end || ev?.date_start || null
}

/** 'YYYY-MM-DD' 加 n 個月（月底比照 PostgreSQL 取該月最後一天） */
export function addMonthsClamped(dateStr, months) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return null
  const total = (m - 1) + months
  const ny = y + Math.floor(total / 12)
  const nm = ((total % 12) + 12) % 12          // 0-based
  const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
  const nd = Math.min(d, lastDay)
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(nd).padStart(2, '0')}`
}

/** 此活動的保存期限（月數） */
export function retentionMonths(ev) {
  return ev?.is_recurring ? RETENTION_RECURRING_MONTHS : RETENTION_GENERAL_YEARS * 12
}

/** 預計清除日 YYYY-MM-DD（沒有任何日期回傳 null） */
export function retentionExpiryDate(ev) {
  const end = eventEndDate(ev)
  if (!end) return null
  return addMonthsClamped(end, retentionMonths(ev))
}

/** 是否已到保存期限（now 用台北日期比較） */
export function isRetentionExpired(ev, now = new Date()) {
  const expiry = retentionExpiryDate(ev)
  if (!expiry) return false
  return expiry <= taipeiDateString(now)
}

/** 保存期限說明文字 */
export function retentionDescription() {
  return `一般活動結束滿 ${RETENTION_GENERAL_YEARS} 年、定期活動結束滿 ${RETENTION_RECURRING_MONTHS} 個月`
}

/** 是否已封存 */
export function isArchived(ev) {
  return !!ev?.archived_at
}

/** timestamp → 台北日期 YYYY/MM/DD */
export function formatTaipeiDate(ts) {
  if (!ts) return ''
  const s = taipeiDateString(ts)
  return s ? s.replace(/-/g, '/') : ''
}

/** 已清除活動的提示文字（未清除回傳空字串） */
export function purgedNoticeText(ev) {
  if (!ev?.purged_at) return ''
  return `此活動的報名資料已於 ${formatTaipeiDate(ev.purged_at)} 依保存期限清除，只保留統計`
}
