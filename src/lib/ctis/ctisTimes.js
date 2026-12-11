// 職責：CTIS 時間欄位計算——抵寺／離寺／出發／護持日時、用齋。
// 規則（技術規格 §3.4）：
// - 抵寺／離寺：有填 arrive_time／leave_time（datetime）的人用自己的；搭精舍車（含精舍小車；去程／回程分開看）用 shuttle；
//   其他人（搭學員的車、自行開車、沒填）用 default。
//   「搭精舍車」＝該方向排在大車，或該方向的交通答案含 TRANSPORT_KEYWORDS.shuttleSmall（精舍小車）。
// - 出發：去程搭精舍車用 shuttle.depart；其他人空白。
// - 護持起／迄：身分別為義工才填，等於抵寺／離寺。
// - 用齋：該欄日期＋餐時間介於抵寺與離寺之間（含等於）→ '1'。
// - 日期一律 YYYY-MM-DD（西元）、時間 HH:mm。

import { DEFAULT_MEAL_TIMES, TRANSPORT_KEYWORDS, defaultTimeSettings } from '../../config/ctisRules'
import { fieldKeysFor } from '../carrangeHelpers'

const pad2 = n => String(n).padStart(2, '0')

/** 日期字串統一成 YYYY-MM-DD（接受 2027/1/5、2027-01-05、2027-01-05T09:30） */
export function normDate(s) {
  const m = /^\s*(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})/.exec(String(s ?? ''))
  return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : ''
}

/** 時間字串統一成 HH:mm（接受 9:30、09:30:00） */
export function normTime(s) {
  const m = /^\s*(\d{1,2})\s*[:：]\s*(\d{2})/.exec(String(s ?? ''))
  if (!m || +m[1] > 23 || +m[2] > 59) return ''
  return `${pad2(m[1])}:${m[2]}`
}

/** 拆 datetime 答案：'2027-01-15T09:30' / '2027-01-15 09:30' → { date, time } */
export function splitDateTime(s) {
  const str = String(s ?? '').trim()
  if (!str) return { date: '', time: '' }
  const date = normDate(str)
  const rest = str.replace(/^\s*\d{4}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*\d{1,2}\s*[T ]?\s*/, '')
  return { date, time: date ? normTime(rest) : normTime(str) }
}

/** 補齊 time_settings 缺的部分（舊設定或空物件也能用） */
export function withDefaultTimeSettings(ts) {
  const d = defaultTimeSettings()
  const s = ts || {}
  return {
    meals: { ...d.meals, ...(s.meals || {}) },
    shuttle: { ...d.shuttle, ...(s.shuttle || {}) },
    default: { ...d.default, ...(s.default || {}) },
  }
}

/** 補齊 time_settings，並把空白的日期帶入活動開始日（出發／抵寺）、結束日（離寺）；已填的不動 */
export function withEventDates(ts, event) {
  const s = withDefaultTimeSettings(ts)
  const start = normDate(event?.date_start) || ''
  const end = normDate(event?.date_end) || start
  const fill = (v, d) => (v ? v : d)
  return {
    meals: s.meals,
    shuttle: {
      ...s.shuttle,
      depart_date: fill(s.shuttle.depart_date, start),
      arrive_date: fill(s.shuttle.arrive_date, start),
      leave_date: fill(s.shuttle.leave_date, end),
    },
    default: {
      ...s.default,
      arrive_date: fill(s.default.arrive_date, start),
      leave_date: fill(s.default.leave_date, end),
    },
  }
}

// 有日期沒有時間的提醒（預覽的黃格、② 活動時間設定頁上方共用）
export const MISSING_TIME_MSG = '有日期沒有時間，請到② 活動時間設定填精舍車或其他人的預設時間'

const TIME_SETTING_LABELS = [
  ['shuttle', 'depart', '精舍車出發'], ['shuttle', 'arrive', '精舍車抵寺'], ['shuttle', 'leave', '精舍車離寺'],
  ['default', 'arrive', '其他人抵寺'], ['default', 'leave', '其他人離寺'],
]

/** ② 活動時間設定：精舍車、其他人預設時間有哪些空白（日期或時間），回傳白話項目，例：['精舍車出發時間'] */
export function missingTimeSettings(ts) {
  const s = withDefaultTimeSettings(ts)
  const out = []
  for (const [group, prefix, label] of TIME_SETTING_LABELS) {
    if (!String(s[group][`${prefix}_date`] ?? '').trim()) out.push(`${label}日期`)
    if (!String(s[group][`${prefix}_time`] ?? '').trim()) out.push(`${label}時間`)
  }
  return out
}

/** 時間欄（出發／抵寺／離寺／護持起迄）：對應的日期有值、時間卻空白 → true */
export function hasDateWithoutTime(calc, times) {
  const m = /^(depart|arrive|leave|serve_start|serve_end)_time$/.exec(String(calc || ''))
  if (!m) return false
  return !!times?.[`${m[1]}_date`] && !times?.[calc]
}

const stamp = (date, time) => (date && time ? `${date} ${time}` : '')

/** 這個方向是否搭精舍車（含精舍小車）：排在大車，或答案含「精舍小車」 */
export function ridesShuttle(reg, dir, kind) {
  if (kind === 'large') return true
  const t = String(reg?.answers?.[fieldKeysFor(dir).transport] ?? '')
  return !!t && TRANSPORT_KEYWORDS.shuttleSmall.some(k => t.includes(k))
}

/**
 * 計算一個人的時間欄位
 * @param {object} reg 報名（讀 answers.arrive_time／leave_time）
 * @param {{ timeSettings?:object, upKind?:'large'|'small'|null, downKind?:'large'|'small'|null, isVolunteer?:boolean }} ctx
 */
export function computeTimes(reg, { timeSettings, upKind = null, downKind = null, isVolunteer = false } = {}) {
  const ts = withDefaultTimeSettings(timeSettings)
  const ans = reg?.answers || {}
  const own = { arrive: splitDateTime(ans.arrive_time), leave: splitDateTime(ans.leave_time) }
  const upShuttle = ridesShuttle(reg, 'up', upKind)
  const downShuttle = ridesShuttle(reg, 'down', downKind)

  let arrive
  if (own.arrive.date || own.arrive.time) arrive = own.arrive
  else if (upShuttle) arrive = { date: normDate(ts.shuttle.arrive_date), time: normTime(ts.shuttle.arrive_time) }
  else arrive = { date: normDate(ts.default.arrive_date), time: normTime(ts.default.arrive_time) }

  let leave
  if (own.leave.date || own.leave.time) leave = own.leave
  else if (downShuttle) leave = { date: normDate(ts.shuttle.leave_date), time: normTime(ts.shuttle.leave_time) }
  else leave = { date: normDate(ts.default.leave_date), time: normTime(ts.default.leave_time) }

  const depart = upShuttle
    ? { date: normDate(ts.shuttle.depart_date), time: normTime(ts.shuttle.depart_time) }
    : { date: '', time: '' }

  const serve = isVolunteer ? { start: arrive, end: leave } : { start: { date: '', time: '' }, end: { date: '', time: '' } }

  return {
    arrive_date: arrive.date, arrive_time: arrive.time,
    leave_date: leave.date, leave_time: leave.time,
    depart_date: depart.date, depart_time: depart.time,
    serve_start_date: serve.start.date, serve_start_time: serve.start.time,
    serve_end_date: serve.end.date, serve_end_time: serve.end.time,
  }
}

/**
 * 用齋：這一餐在不在抵寺～離寺之間（含等於）
 * @param {string} date 該欄日期（YYYY-MM-DD）
 * @param {'breakfast'|'lunch'|'dinner'} meal
 * @param {object} times computeTimes 的結果
 * @param {object} timeSettings
 * @returns {'1'|''}
 */
export function mealFlag(date, meal, times, timeSettings) {
  const ts = withDefaultTimeSettings(timeSettings)
  const mealTime = normTime(ts.meals[meal] || DEFAULT_MEAL_TIMES[meal])
  const at = stamp(normDate(date), mealTime)
  const from = stamp(times?.arrive_date, times?.arrive_time)
  const to = stamp(times?.leave_date, times?.leave_time)
  if (!at || !from || !to) return ''
  return from <= at && at <= to ? '1' : ''
}
