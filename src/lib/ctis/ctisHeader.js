// 職責：CTIS 模板欄名處理——去掉日期前綴（例：01/15(五)掃塔法會 → 掃塔法會＋2027-01-15）、欄名比對。
// 年份依活動日期推：在活動開始年的前一年／當年／後一年中，挑離活動期間最近的（跨年 12/31→01/01 也對）。

const DATE_PREFIX_RE = /^\s*(\d{1,2})\s*[\/／]\s*(\d{1,2})\s*(?:[(（]\s*[一二三四五六日天]\s*[)）])?\s*/

const pad2 = n => String(n).padStart(2, '0')
const DAY_MS = 86400000
const toUtc = s => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''))
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null
}

/** 欄名去頭尾空白（含全形空白）與換行 */
export function cleanHeader(header) {
  return String(header ?? '').replace(/[\s　]+/g, ' ').trim()
}

/** 欄名比對用的鍵：去掉所有空白 */
export function headerKey(header) {
  return String(header ?? '').replace(/[\s　]+/g, '')
}

/** 兩個欄名是否相同（忽略空白） */
export function sameHeader(a, b) {
  return headerKey(a) === headerKey(b)
}

/** 推年份：挑離活動期間 [start, end] 最近的那一年 */
function inferYear(month, day, { dateStart, dateEnd } = {}) {
  const startMs = toUtc(dateStart)
  const endMs = toUtc(dateEnd) ?? startMs
  const baseYear = startMs != null ? new Date(startMs).getUTCFullYear() : new Date().getFullYear()
  if (startMs == null) return baseYear
  let best = baseYear, bestDist = Infinity
  for (const y of [baseYear - 1, baseYear, baseYear + 1]) {
    const ms = Date.UTC(y, month - 1, day)
    const dist = ms < startMs ? startMs - ms : ms > endMs ? ms - endMs : 0
    if (dist < bestDist) { best = y; bestDist = dist }
  }
  return best
}

/**
 * 去掉日期前綴
 * @param {string} header 例：'01/15(五)掃塔法會'
 * @param {{dateStart?:string, dateEnd?:string}} event 活動日期（推年份用）
 * @returns {{ norm:string, date:string|null }} 例：{ norm:'掃塔法會', date:'2027-01-15' }
 */
export function normalizeHeader(header, event = {}) {
  const h = cleanHeader(header)
  const m = DATE_PREFIX_RE.exec(h)
  if (!m) return { norm: headerKey(h), date: null }
  const month = +m[1], day = +m[2]
  if (month < 1 || month > 12 || day < 1 || day > 31) return { norm: headerKey(h), date: null }
  const year = inferYear(month, day, { dateStart: event.dateStart ?? event.date_start, dateEnd: event.dateEnd ?? event.date_end })
  return { norm: headerKey(h.slice(m[0].length)), date: `${year}-${pad2(month)}-${pad2(day)}` }
}

/** 日期字串加減天數（YYYY-MM-DD） */
export function addDays(date, n) {
  const ms = toUtc(date)
  if (ms == null) return null
  const d = new Date(ms + n * DAY_MS)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}
