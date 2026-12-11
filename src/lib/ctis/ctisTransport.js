// 職責：CTIS 交通欄位計算——搭車、搭車資訊、需要停車證、車牌號碼。
// 每個方向：先看排車結果（car_members；大車＝car_type 'large'、小車＝'small'），
// 沒排車再看報名答案，沿用 carrangeHelpers 的 isLargeCar／isSmallCar／isOtherTransport。

import {
  isLargeCar, isSmallCar, isSmallDriver, isOtherTransport, fieldKeysFor,
} from '../carrangeHelpers'
import { TRANSPORT_KEYWORDS, TRANSPORT_LABELS } from '../../config/ctisRules'

const normPlate = s => String(s || '').trim().toUpperCase().replace(/[\s\-－—]/g, '')

/**
 * 排車結果索引：registration_id → { up: [{car_type, service_date}], down: [...] }
 * @param {Array<{car_type, direction, service_date, car_members:[{registration_id}]}>} cars
 */
export function buildCarIndex(cars) {
  const idx = new Map()
  for (const car of cars || []) {
    const dir = car.direction === 'down' ? 'down' : car.direction === 'up' ? 'up' : null
    if (!dir) continue
    for (const m of car.car_members || []) {
      if (!m?.registration_id) continue
      if (!idx.has(m.registration_id)) idx.set(m.registration_id, { up: [], down: [] })
      idx.get(m.registration_id)[dir].push({ car_type: car.car_type, service_date: car.service_date || null })
    }
  }
  return idx
}

/** 只看報名答案：'large'|'small'|null */
export function kindFromAnswers(reg, dir) {
  const t = reg?.answers?.[fieldKeysFor(dir).transport]
  if (!t) return null
  if (TRANSPORT_KEYWORDS.shuttleSmall.some(k => String(t).includes(k))) return 'small'
  if (isSmallCar(reg.answers, dir)) return 'small'
  if (isLargeCar(reg, dir)) return 'large'
  if (isOtherTransport(reg, dir)) return null
  return null
}

function attendDates(reg) {
  return (Array.isArray(reg?.answers?.attend_dates) ? reg.answers.attend_dates : []).filter(Boolean).slice().sort()
}

/**
 * 某方向的交通種類與日期
 * @returns {{ kind:'large'|'small'|null, date:string|null, fromCar:boolean }}
 */
export function directionInfo(reg, dir, { carIndex, event } = {}) {
  const assigned = carIndex?.get(reg?.registration_id)?.[dir] || []
  const fallbackDate = () => {
    const dates = attendDates(reg)
    if (dates.length) return dir === 'up' ? dates[0] : dates[dates.length - 1]
    return (dir === 'up' ? event?.date_start : (event?.date_end || event?.date_start)) || null
  }
  if (assigned.length > 0) {
    const kind = assigned.some(a => a.car_type === 'large') ? 'large' : 'small'
    const dates = assigned.map(a => a.service_date).filter(Boolean).sort()
    const date = dates.length ? (dir === 'up' ? dates[0] : dates[dates.length - 1]) : fallbackDate()
    return { kind, date, fromCar: true }
  }
  const kind = kindFromAnswers(reg, dir)
  return { kind, date: kind ? fallbackDate() : null, fromCar: false }
}

/**
 * 交通四欄
 * @returns {{ ride:string, rideInfo:string, parking:string, plate:string, plateConflict:boolean, up:object, down:object }}
 */
export function computeTransport(reg, ctx = {}) {
  const up = directionInfo(reg, 'up', ctx)
  const down = directionInfo(reg, 'down', ctx)
  const half = d => (d.kind ? `${d.date || ''}${TRANSPORT_LABELS[d.kind]}` : '')
  const ride = up.kind || down.kind ? '1' : ''
  const rideInfo = ride ? `${half(up)}/${half(down)}` : ''

  const ans = reg?.answers || {}
  const parking = isSmallDriver(ans, 'up') || isSmallDriver(ans, 'down') ? '1' : ''
  const plateUp = String(ans[fieldKeysFor('up').plate] || '').trim()
  const plateDown = String(ans[fieldKeysFor('down').plate] || '').trim()
  const plate = plateUp || plateDown
  const plateConflict = !!(plateUp && plateDown && normPlate(plateUp) !== normPlate(plateDown))
  return { ride, rideInfo, parking, plate, plateConflict, up, down }
}
