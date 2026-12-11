// 職責單一：排車頁「排車後報名異動提醒」的計算（純函式，不碰資料庫、不碰畫面）
//
// 規則：
// 1. 存檔時間＝該車 car_assignments.created_at（每次存檔都是刪掉該 bucket 的車再重建）
// 2. 對象＝目前檢視中的 bucket（方向＋日期＋時段，或「其他日期」分頁）裡，資料庫 car_members 有的人
// 3. 異動＝這個人 change_type='modified'、changed_at 晚於他那台車的存檔時間、car_acked_at 為空的紀錄
// 4. 比對＝最早一筆符合條件紀錄的 old_answers 對比目前 answers（淨變化），只看排車相關欄位
//    （另外略過「另一個方向」專屬的欄位，例如看去程時不提回程交通方式）
// 5. 顯示用欄位名稱取 event_fields.field_label，找不到就用鍵名
// 6. 排車後取消＝change_type='cancelled'、changed_at 晚於這個 bucket 的存檔時間、car_acked_at 為空，
//    且依 old_answers 判斷他原本在這個 bucket 需要搭大車或小車的人
// 時間比較一律轉成時間戳（毫秒），不用字串比。

import { isLargeCar, isSmallCar } from './carrangeHelpers'
import { isInSlot } from './attendDateHelpers'
import { resolveFinalBucket } from './otherDateHelpers'

const ts = v => {
  const n = Date.parse(v)
  return Number.isNaN(n) ? null : n
}

const isRelevant = (key, relevantKeys) =>
  (relevantKeys ?? []).some(k => (k instanceof RegExp ? k.test(key) : k === key))

// 鍵名本身帶方向（transport_up、slot_down_2026-08-10…）→ 回傳 'up'／'down'，否則 null
const keyDirection = key => {
  const m = key.match(/(?:^|_)(up|down)(?:_|$)/)
  return m ? m[1] : null
}

// 比較用的正規化：陣列排序後比（attend_dates 順序不同不算改）；空字串／null／undefined 視為相同
const norm = v => {
  if (v === undefined || v === null || v === '') return null
  if (Array.isArray(v)) return JSON.stringify([...v].map(String).sort())
  return JSON.stringify(v)
}

// 顯示用文字
export function formatAnswerValue(v) {
  if (v === undefined || v === null || v === '') return '（空白）'
  if (Array.isArray(v)) return v.length ? v.join('、') : '（空白）'
  if (v === true) return '是'
  if (v === false) return '否'
  return String(v)
}

// 這台車是否屬於目前檢視的 bucket
function carInView(car, view) {
  if (car.direction !== view.direction) return false
  return (car.service_date ?? null) === (view.dateKey ?? null) && (car.time_slot ?? null) === (view.timeSlot ?? null)
}

/**
 * @param {object} p
 * @param {Array} p.cars           getCarArrangement() 原始結果（含 created_at、car_members）
 * @param {Array} p.otherDateCars  getOtherDateCars() 原始結果（含 created_at、direction、car_members）
 * @param {Array} p.regs           目前的報名資料（registration_id、student_id、answers）
 * @param {Array} p.changes        getEventChanges() 結果（含 car_acked_at）
 * @param {Array} p.fields         getEventFields() 結果（field_key、field_label）
 * @param {Array} p.relevantKeys   排車相關鍵（字串或 RegExp），見 src/config/carRelevantKeys.js
 * @param {{direction:'up'|'down', dateKey:string|null, timeSlot:string|null, isOtherDate:boolean}} p.view 目前檢視的 bucket
 * @param {object} [p.event]       活動（判斷取消者原本是否屬於「其他日期」分頁用）
 * @returns {{ byReg: Object<string,{changedAt:string, diffs:Array<{key,label,from,to}>, changeIds:string[]}>,
 *            cancelled: Array<{registrationId, name, kind:'large'|'small', changedAt, changeIds:string[]}> }}
 */
export function computeCarChangeAlerts({ cars, otherDateCars, regs, changes, fields, relevantKeys, view, event }) {
  const result = { byReg: {}, cancelled: [] }
  if (!view?.direction) return result
  const dir = view.direction

  // ── 目前 bucket 的車輛（其他日期車不混進正常日期 bucket）──
  const otherIds = new Set((otherDateCars ?? []).map(c => c.car_id))
  const viewCars = view.isOtherDate
    ? (otherDateCars ?? []).filter(c => c.direction === dir)
    : (cars ?? []).filter(c => !otherIds.has(c.car_id) && carInView(c, view))

  // 每個人的存檔時間（同一人出現在多台車時取最早的，寧可多提醒）＋ bucket 存檔時間
  const savedAtByReg = {}
  let bucketSavedAt = null
  for (const c of viewCars) {
    const t = ts(c.created_at)
    if (t == null) continue
    if (bucketSavedAt == null || t < bucketSavedAt) bucketSavedAt = t
    for (const m of (c.car_members ?? [])) {
      const prev = savedAtByReg[m.registration_id]
      if (prev == null || t < prev) savedAtByReg[m.registration_id] = t
    }
  }
  if (bucketSavedAt == null) return result

  const labelOf = Object.fromEntries((fields ?? []).map(f => [f.field_key, f.field_label]))
  const regById = Object.fromEntries((regs ?? []).map(r => [r.registration_id, r]))
  const pending = (changes ?? [])
    .filter(c => !c.car_acked_at && ts(c.changed_at) != null)
    .sort((a, b) => ts(a.changed_at) - ts(b.changed_at))

  // ── 3～5：排車後修改 ──
  const modifiedByReg = {}
  for (const c of pending) {
    if (c.change_type !== 'modified') continue
    const savedAt = savedAtByReg[c.registration_id]
    if (savedAt == null || ts(c.changed_at) <= savedAt) continue
    ;(modifiedByReg[c.registration_id] ||= []).push(c)
  }
  for (const [regId, list] of Object.entries(modifiedByReg)) {
    const reg = regById[regId]
    if (!reg) continue
    const before = list[0].old_answers ?? {}
    const now = reg.answers ?? {}
    const keys = [...new Set([...Object.keys(before), ...Object.keys(now)])]
      .filter(k => isRelevant(k, relevantKeys))
      .filter(k => { const d = keyDirection(k); return d == null || d === dir })
      .sort()
    const diffs = keys
      .filter(k => norm(before[k]) !== norm(now[k]))
      .map(k => ({ key: k, label: labelOf[k] || k, from: before[k] ?? null, to: now[k] ?? null }))
    if (diffs.length === 0) continue
    result.byReg[regId] = {
      changedAt: list[list.length - 1].changed_at,
      diffs,
      changeIds: list.map(c => c.id),
    }
  }

  // ── 6：排車後取消 ──
  const cancelledByReg = {}
  for (const c of pending) {
    if (c.change_type !== 'cancelled') continue
    if (ts(c.changed_at) <= bucketSavedAt) continue
    if (c.registration_id && regById[c.registration_id]) continue // 報名還在（理論上不會）
    const old = c.old_answers ?? {}
    // 訪客沒有 student_id；取消紀錄只存姓名，用 guest_name 判斷是否為訪客
    const pseudoReg = { registration_id: c.registration_id, student_id: old.guest_name ? null : 'student', answers: old }
    const kind = isSmallCar(old, dir) ? 'small' : isLargeCar(pseudoReg, dir) ? 'large' : null
    if (!kind) continue
    const bucket = event ? resolveFinalBucket(pseudoReg, dir, event, {}).bucket : null
    const inThisBucket = view.isOtherDate
      ? bucket === 'other'
      : bucket !== 'other' && isInSlot(old, view.dateKey ?? null, dir, view.timeSlot ?? null)
    if (!inThisBucket) continue
    const key = c.registration_id ?? c.id
    if (cancelledByReg[key]) { cancelledByReg[key].changeIds.push(c.id); continue }
    cancelledByReg[key] = { registrationId: c.registration_id ?? null, name: c.student_name || '（未知）', kind, changedAt: c.changed_at, changeIds: [c.id] }
  }
  result.cancelled = Object.values(cancelledByReg)
  return result
}

// 個人標籤文字：「去程交通方式 搭精舍車→自行開車；… 等 N 項」（最多列 3 項）
export function describeDiffs(diffs) {
  const shown = diffs.slice(0, 3).map(d => `${d.label} ${formatAnswerValue(d.from)}→${formatAnswerValue(d.to)}`)
  return shown.join('；') + (diffs.length > 3 ? ` 等 ${diffs.length} 項` : '')
}
