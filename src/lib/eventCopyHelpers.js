// 職責：「複製成新年度活動」的純函式（不連線 Supabase，可單元測試）。
import { refreshColumnRules } from './ctis/ctisNoteRule'

// events 複製時要拿掉、讓資料庫自己產生的欄位
export const EVENT_COPY_DROP_KEYS = ['event_id', 'created_at', 'updated_at']

// events 複製時要重設的欄位（新活動一律從草稿開始、未鎖定、未封存）
export const EVENT_COPY_RESET = {
  status: 'draft',
  locked: false,
  auto_lock_at: null,
  archived_at: null,
  archived_prev_status: null,
  purged_at: null,
  last_exported_at: null,
}

// 子資料表複製時要拿掉的欄位（新 id、新 event_id、時間戳記讓資料庫產生）
export const CHILD_COPY_DROP_KEYS = ['field_id', 'session_id', 'event_id', 'created_at', 'updated_at']

/**
 * 用「排除清單」複製來源活動整列：除了排除／重設的欄位，其餘全部帶過去
 * （以後 events 新增的欄位也會自動複製）。
 */
export function buildCopiedEventRow(source, overrides = {}) {
  const row = { ...(source || {}) }
  for (const k of EVENT_COPY_DROP_KEYS) delete row[k]
  return {
    ...row,
    ...EVENT_COPY_RESET,
    name: overrides.name,
    date_start: overrides.date_start || null,
    date_end: overrides.date_end || null,
    // 綜合看板：新活動的「去年對照活動」預設為來源活動（可再改）
    compare_event_id: source?.event_id || null,
  }
}

/** 拿掉指定欄位，換上新的 event_id */
export function stripChildRow(row, newEventId, dropKeys = CHILD_COPY_DROP_KEYS) {
  const out = { ...(row || {}) }
  for (const k of dropKeys) delete out[k]
  out.event_id = newEventId
  return out
}

/** 'YYYY-MM-DD' 平移 days 天（可負數）；空值原樣回傳 */
export function shiftDate(date, days) {
  if (!date) return date
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + (days || 0)))
  return t.toISOString().slice(0, 10)
}

/** 兩個日期相差幾天（b − a）；任一空值回傳 0 */
export function daysBetween(a, b) {
  if (!a || !b) return 0
  const toUtc = s => {
    const [y, m, d] = String(s).slice(0, 10).split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((toUtc(b) - toUtc(a)) / 86400000)
}

/**
 * 名稱裡的年份各自加 1：西元 4 碼（19xx／20xx）、民國 3 碼＋「年」。沒有年份就原樣。
 * 例：「2026 祖忌法會」→「2027 祖忌法會」、「115年梁皇」→「116年梁皇」
 */
export function suggestNextYearName(name) {
  if (!name) return name || ''
  return String(name)
    // 不用 lookbehind（舊版 iPad Safari 不支援），改用「前一個字元不是數字」的捕捉群組
    .replace(/(^|\D)((?:19|20)\d{2})(?!\d)/g, (m, pre, y) => pre + String(Number(y) + 1))
    .replace(/(^|\D)(\d{3})(?=\s*年)/g, (m, pre, y) => pre + String(Number(y) + 1))
}

/** 單一日期加 1 年（2/29 → 隔年 2/28）；空值原樣回傳 */
export function addOneYear(date) {
  if (!date) return date || ''
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number)
  const ny = y + 1
  const nd = (m === 2 && d === 29) ? 28 : d
  return `${ny}-${String(m).padStart(2, '0')}-${String(nd).padStart(2, '0')}`
}

/** 開始／結束日期各加 1 年 */
export function suggestNextYearDates(start, end) {
  return { date_start: addOneYear(start), date_end: addOneYear(end) }
}

/** 遞迴把 JSON 裡等於舊場次 id 的字串（含物件的 key）換成新 id */
function deepRemap(value, idMap) {
  if (typeof value === 'string') return idMap[value] || value
  if (Array.isArray(value)) return value.map(v => deepRemap(v, idMap))
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) out[idMap[k] || k] = deepRemap(v, idMap)
    return out
  }
  return value
}

/**
 * 場次共用子欄位裡引用場次 id 的設定換成新 id。
 * - show_if_session_ids：換得到的換掉，換不到的移除並列在 dropped。
 * - 其他 JSON 欄位（options、option_meta、show_if_period）：等於舊場次 id 的字串／key 一律換成新 id。
 * @param {object} field  event_session_fields 的一列
 * @param {Record<string,string>} idMap  舊 session_id → 新 session_id
 * @returns {{ field: object, dropped: string[] }}
 */
export function remapSessionRefs(field, idMap) {
  const dropped = []
  const out = { ...(field || {}) }
  if (Array.isArray(out.show_if_session_ids)) {
    const kept = []
    for (const sid of out.show_if_session_ids) {
      if (idMap[sid]) kept.push(idMap[sid])
      else dropped.push(sid)
    }
    out.show_if_session_ids = kept
  }
  for (const k of ['options', 'option_meta', 'show_if_period']) {
    if (out[k] !== undefined && out[k] !== null) out[k] = deepRemap(out[k], idMap)
  }
  return { field: out, dropped }
}

/**
 * CTIS 匯出設定 → 新活動的 event_ctis_settings 列
 * columns、template_name、include_rejected 照抄（columns 的檢查規則用說明文字重新算）；time_settings 裡的日期（*_date）平移同樣天數，時間與各餐不動；
 * 不含手改格（ctis_cell_overrides 跟著報名，不複製）。來源沒有設定 → null
 */
export function buildCopiedCtisSettings(settings, newEventId, days) {
  if (!settings) return null
  const ts = settings.time_settings || {}
  const shiftGroup = g => {
    if (!g || typeof g !== 'object') return g
    const out = { ...g }
    for (const k of Object.keys(out)) {
      if (/_date$/.test(k) && out[k]) out[k] = shiftDate(out[k], days)
    }
    return out
  }
  const time_settings = { ...ts }
  if (ts.shuttle) time_settings.shuttle = shiftGroup(ts.shuttle)
  if (ts.default) time_settings.default = shiftGroup(ts.default)
  return {
    event_id: newEventId,
    template_name: settings.template_name ?? null,
    columns: refreshColumnRules(settings.columns ?? []),
    time_settings,
    include_rejected: !!settings.include_rejected,
  }
}
