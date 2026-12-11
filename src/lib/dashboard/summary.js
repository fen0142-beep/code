// 職責：綜合看板上方數字卡的計算（純函式，不連線 Supabase）。
// 輸入格式＝資料庫 dashboard_event_data() 的 rows／net_cancels／event（見 sql/rpc_dashboard.sql）。
import { PROJECTION_MIN_DAYS, TIMELINE_LEAD_DAYS } from '../../config/dashboard.js'
import { toTaipeiDate, addDays, diffDays } from './dates.js'

/**
 * 多場次活動只看某一場：rows 只留 session_ids 含該場者；
 * net_cancels 只留「該場被取消」或「整筆取消且原本有報該場」者，並把 session_ids 改成 []，
 * 代表「在這個畫面裡算一位取消」。sessionId 為空 → 原樣回傳。
 */
export function filterBySession(data, sessionId) {
  if (!data || !sessionId) return data
  const rows = (data.rows || []).filter(r => (r.session_ids || []).includes(sessionId))
  const netCancels = (data.net_cancels || [])
    .filter(c => {
      const ids = c.session_ids || []
      if (ids.length > 0) return ids.includes(sessionId)
      return (c.cancelled_session_ids || []).includes(sessionId)
    })
    .map(c => ({ ...c, session_ids: [] }))
  return { ...data, rows, net_cancels: netCancels, sessionId }
}

/** 「整筆取消」的淨取消（全部場次畫面只算這種；單場畫面已由 filterBySession 轉換） */
export function wholeCancels(netCancels) {
  return (netCancels || []).filter(c => !(c.session_ids && c.session_ids.length))
}

/** 報名者組成四類：在籍學員、親友代報、非在籍學員、訪客 */
export function composition(rows) {
  const out = { member: 0, viaHost: 0, nonMember: 0, guest: 0, total: 0 }
  for (const r of rows || []) {
    out.total++
    if (r.via_host) out.viaHost++
    else if (r.is_guest) out.guest++
    else if (r.is_member) out.member++
    else out.nonMember++
  }
  return out
}

/**
 * 義工統計。應有義工＝信眾 ÷ 配比，無條件進位。
 * reason：'no_identity'（活動沒有身分別欄位）／'no_ratio'（沒設配比）／null
 */
export function volunteerStats(rows, ratio, hasIdentityField) {
  const list = rows || []
  if (!hasIdentityField) {
    return { volunteers: null, believers: null, required: null, shortage: null, ratio: ratio || null, reason: 'no_identity' }
  }
  const volunteers = list.filter(r => r.is_volunteer).length
  const believers = list.length - volunteers
  if (!ratio || ratio <= 0) {
    return { volunteers, believers, required: null, shortage: null, ratio: null, reason: 'no_ratio' }
  }
  const required = Math.ceil(believers / ratio)
  return { volunteers, believers, required, shortage: Math.max(0, required - volunteers), ratio, reason: null }
}

/** 近 7 天（含今天）與前 7 天的新增報名數 */
export function weeklyNew(rows, today) {
  const t = toTaipeiDate(today)
  const thisFrom = addDays(t, -6)
  const prevFrom = addDays(t, -13)
  const prevTo = addDays(t, -7)
  let thisWeek = 0, lastWeek = 0
  for (const r of rows || []) {
    const d = toTaipeiDate(r.registered_at)
    if (!d) continue
    if (d >= thisFrom && d <= t) thisWeek++
    else if (d >= prevFrom && d <= prevTo) lastWeek++
  }
  return { thisWeek, lastWeek, diff: thisWeek - lastWeek }
}

/**
 * 報名截止資訊：截止日＝auto_lock_at（台北日期），沒有就用活動開始前一天。
 * 已鎖定（locked；自動鎖定後 auto_lock_at 會被清空）或今天已過截止日 → closed。
 */
export function deadlineInfo(event, today) {
  const t = toTaipeiDate(today)
  const deadline = event?.auto_lock_at
    ? toTaipeiDate(event.auto_lock_at)
    : (event?.date_start ? addDays(event.date_start, -1) : null)
  if (!deadline) return { deadline: null, daysLeft: null, closed: !!event?.locked }
  const daysLeft = diffDays(t, deadline)
  return { deadline, daysLeft: Math.max(0, daysLeft), closed: !!event?.locked || daysLeft < 0 }
}

/** 開放報名的第一天：最早報名日與活動建立日，取較早者 */
export function openStartDate(rows, event) {
  let start = toTaipeiDate(event?.created_at)
  for (const r of rows || []) {
    const d = toTaipeiDate(r.registered_at)
    if (d && (!start || d < start)) start = d
  }
  return start
}

/**
 * 趨勢圖／每日新增的起點：rows.registered_at 與 net_cancels.created_at 中最早的台北日期，
 * 再往前推 leadDays 天。完全沒有紀錄回 null（畫面顯示「目前還沒有報名」）。
 * 注意：預估（projection）的「開放滿 7 天」仍用 openStartDate，不用這個。
 */
export function chartStartDate(rows, netCancels, leadDays = TIMELINE_LEAD_DAYS) {
  let first = null
  const consider = v => {
    const d = toTaipeiDate(v)
    if (d && (!first || d < first)) first = d
  }
  for (const r of rows || []) consider(r.registered_at)
  for (const c of netCancels || []) consider(c.created_at)
  return first ? addDays(first, -leadDays) : null
}

/**
 * 趨勢圖／每日新增的終點：今天與活動結束日（date_end，沒有則 date_start）取較早者，
 * 已結束的活動不在右邊拖一長段平線。終點早於起點時（例：活動結束後才補登）改用今天。
 */
export function chartEndDate(event, today, start = null) {
  const t = toTaipeiDate(today)
  const eventEnd = event?.date_end || event?.date_start || null
  const end = eventEnd && eventEnd < t ? eventEnd : t
  return start && end < start ? t : end
}

/**
 * 照目前速度預估到截止時的人數：近 7 天平均每日新增 × 剩餘天數 ＋ 目前人數，四捨五入。
 * 開放未滿 7 天、已截止、沒有截止日 → null。
 */
export function projection(rows, event, today, minDays = PROJECTION_MIN_DAYS) {
  const t = toTaipeiDate(today)
  const { deadline, daysLeft, closed } = deadlineInfo(event, t)
  if (!deadline || closed) return null
  const start = openStartDate(rows, event)
  if (!start || diffDays(start, t) < minDays) return null
  const from = addDays(t, -(minDays - 1))
  const recent = (rows || []).filter(r => {
    const d = toTaipeiDate(r.registered_at)
    return d && d >= from && d <= t
  }).length
  const avgPerDay = recent / minDays
  const current = (rows || []).length
  return { projected: Math.round(current + avgPerDay * daysLeft), avgPerDay, daysLeft, deadline, current }
}

/** 淨取消人數：總數與近 7 天（依最後一次取消日） */
export function cancelStats(netCancels, today) {
  const t = toTaipeiDate(today)
  const from = addDays(t, -6)
  const list = wholeCancels(netCancels)
  const last7 = list.filter(c => {
    const d = toTaipeiDate(c.cancelled_at)
    return d && d >= from && d <= t
  }).length
  return { total: list.length, last7 }
}
