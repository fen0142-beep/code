// 職責：綜合看板的時間軸計算（累計報名、每日新增、去年同期對齊；純函式）。
import { toTaipeiDate, addDays, diffDays, dateRange } from './dates.js'
import { wholeCancels } from './summary.js'

/**
 * 每天的累計有效報名（start～today，台北日期）。
 *   - 現存報名：registered_at 當天 +1。
 *   - 淨取消者有 created_at：created_at 當天 +1、cancelled_at 當天 −1（取消前那段期間有算到）。
 *   - 淨取消者沒有 created_at（早期紀錄）：不處理，回傳 hasUnmatched=true，圖下註明可能略有誤差。
 *   - 早於 start 的異動算在 start 當天。
 * 回傳 { points: [{ date, count }], hasUnmatched }
 */
export function buildTimeline(rows, netCancels, start, today) {
  const t = toTaipeiDate(today)
  if (!start || !t || start > t) return { points: [], hasUnmatched: false }
  const delta = new Map()
  const bump = (dateValue, n) => {
    let d = toTaipeiDate(dateValue)
    if (!d) return
    if (d < start) d = start
    if (d > t) return
    delta.set(d, (delta.get(d) || 0) + n)
  }
  for (const r of rows || []) bump(r.registered_at, 1)
  let hasUnmatched = false
  for (const c of wholeCancels(netCancels)) {
    if (!c.created_at) { hasUnmatched = true; continue }
    bump(c.created_at, 1)
    bump(c.cancelled_at, -1)
  }
  let running = 0
  const points = dateRange(start, t).map(date => {
    running += delta.get(date) || 0
    return { date, count: running }
  })
  return { points, hasUnmatched }
}

/** 每天新增的有效報名數（start～today） */
export function buildDailyNew(rows, start, today) {
  const t = toTaipeiDate(today)
  if (!start || !t || start > t) return []
  const counts = new Map()
  for (const r of rows || []) {
    let d = toTaipeiDate(r.registered_at)
    if (!d || d > t) continue
    if (d < start) d = start
    counts.set(d, (counts.get(d) || 0) + 1)
  }
  return dateRange(start, t).map(date => ({ date, count: counts.get(date) || 0 }))
}

/**
 * 去年同期：依「距離活動開始還有幾天」對齊。
 *   去年對應日期＝去年 date_start＋(今年日期−今年 date_start)，
 *   人數＝去年在對應日期（含）以前的累計報名。
 * compare：{ name, date_start, registered_at: [...] }；沒有對照活動回 null。
 * 回傳 [{ date, compareDate, count }]（與 dates 一一對應）
 */
export function alignCompare(compare, thisStart, dates) {
  if (!compare || !compare.date_start || !thisStart) return null
  const regDates = (compare.registered_at || []).map(toTaipeiDate).filter(Boolean).sort()
  return (dates || []).map(date => {
    const compareDate = addDays(compare.date_start, diffDays(thisStart, date))
    let count = 0
    for (const d of regDates) {
      if (d <= compareDate) count++
      else break
    }
    return { date, compareDate, count }
  })
}
