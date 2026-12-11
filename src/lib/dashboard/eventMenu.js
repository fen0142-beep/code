// 職責：後台推動看板「活動下拉選單」的分組與篩選（純函式，不碰畫面、不碰資料庫）。
// 規則（介面優化第 6 批）：依民國年分組、新的年份在上；平常只列今年、明年（及以後）與日期未定，
// 今年以前與已封存的收在「顯示更早的活動」；定期活動不列。年份一律用台灣時區判斷。
// 單元測試：test/unit_dashboard_event_menu.mjs
import { toTaipeiDate } from './dates.js'

export const ARCHIVED_LABEL = '已封存'
export const UNDATED_LABEL = '日期未定'

/** 西元年 → 民國年；日期不明回 null */
function rocYearOf(value) {
  const d = toTaipeiDate(value)
  return d ? Number(d.slice(0, 4)) - 1911 : null
}

/** 這場活動平常是否收起來（今年以前或已封存） */
function isOlder(e, thisRocYear) {
  if (e.archived_at) return true
  const y = rocYearOf(e.date_start)
  return y !== null && y < thisRocYear
}

/**
 * 組出選單。
 * events：getAllEvents 的結果（日期新到舊）；組內維持傳入的順序。
 * today：今天（Date 或 'YYYY-MM-DD'），用台灣時區決定「今年」。
 * showOlder：是否展開更早的活動。
 * keepEventId：目前選中的活動；收起時若它屬於收起的那種，仍留在選單裡（不算進 hiddenCount），避免選單對不到。
 * 回傳 { groups: [{ label, events }], hiddenCount }
 */
export function buildEventMenu(events, { today, showOlder = false, keepEventId = '' } = {}) {
  const thisYear = rocYearOf(today)
  const list = (events || []).filter(e => !e.is_recurring)
  let hiddenCount = 0
  const shown = list.filter(e => {
    if (showOlder || !isOlder(e, thisYear)) return true
    if (keepEventId && e.event_id === keepEventId) return true
    hiddenCount++
    return false
  })

  const byYear = new Map()
  const undated = []
  const archived = []
  for (const e of shown) {
    if (e.archived_at) { archived.push(e); continue }
    const y = rocYearOf(e.date_start)
    if (y === null) { undated.push(e); continue }
    if (!byYear.has(y)) byYear.set(y, [])
    byYear.get(y).push(e)
  }
  const groups = [...byYear.keys()].sort((a, b) => b - a).map(y => ({ label: `${y} 年`, events: byYear.get(y) }))
  if (undated.length) groups.push({ label: UNDATED_LABEL, events: undated })
  if (archived.length) groups.push({ label: ARCHIVED_LABEL, events: archived })
  return { groups, hiddenCount }
}

/** 網址帶的活動是不是平常收起來的那種（是就要自動展開） */
export function needsShowOlder(events, eventId, today) {
  if (!eventId) return false
  const e = (events || []).find(x => x.event_id === eventId && !x.is_recurring)
  return !!e && isOlder(e, rocYearOf(today))
}

/** 網址沒帶活動時的預設：平常顯示的活動裡第一個進行中、未封存的，沒有就第一個；平常顯示是空的才從全部挑 */
export function defaultEventId(events, today) {
  const flat = ms => ms.groups.flatMap(g => g.events)
  let pool = flat(buildEventMenu(events, { today, showOlder: false }))
  if (!pool.length) pool = flat(buildEventMenu(events, { today, showOlder: true }))
  if (!pool.length) return ''
  return (pool.find(e => e.status === 'active' && !e.archived_at) || pool[0]).event_id
}
