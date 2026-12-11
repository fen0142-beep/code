// 職責：組出 CTIS 匯出的整張表——每人每欄的值、來源（系統／手改／空）、學編從哪來；
// 分出「可匯出」與「需手動報名」兩群。只組資料，不檢查對錯（檢查在 ctisValidate.js）。
//
// 學編從哪來（技術規格 §3.5）：
// 1. 一般學員：學員編號（不是 A 開頭）。
// 2. A 開頭學員：students.ctis_student_id；沒有 → 需手動報名。
// 3. 親友：手改格有學編就用；沒有就找 origin_host_student_id＝這筆的代報者、且姓名相同的學員（標黃「系統認出」）；
//    都沒有 → 需手動報名。
// 匯出對象：本活動全部報名；山上審核活動排除「未核准」（include_rejected 打勾才含）。

import { normalizeHeader, headerKey } from './ctisHeader'
import { computeTransport, buildCarIndex } from './ctisTransport'
import { computeTimes, mealFlag, normDate, hasDateWithoutTime, MISSING_TIME_MSG } from './ctisTimes'
import {
  CTIS_ID_HEADER, COMPOUND_SURNAMES, LODGING_FIELD_KEYS, STAY_FIELD_KEYS, VOLUNTEER_VALUE,
} from '../../config/ctisRules'

export const YELLOW = {
  SPLIT_NAME: '姓名由系統拆開，請確認',
  PLATE_CONFLICT: '去程、回程車牌不同，請確認',
  RECOGNIZED: '學編由系統用姓名＋代報者認出，請確認',
  NO_TIME: MISSING_TIME_MSG,
}

/**
 * 手改格的鍵：整個欄名去空白（含日期前綴）。多日活動有好幾欄「早齋」，用去日期的欄名會互相蓋掉，
 * 所以每一欄各自存；沒有日期前綴的欄（例：學員編號）跟 normalizeHeader 的 norm 相同，舊資料照樣讀得到。
 */
export const overrideKey = col => headerKey(col?.header)

const isAStudentId = id => /^A/i.test(String(id || ''))
const trimName = s => String(s ?? '').replace(/[\s　]+/g, '')

/** 拆姓名（含複姓） */
export function splitName(name) {
  const n = trimName(name)
  if (!n) return { surname: '', given: '' }
  const compound = COMPOUND_SURNAMES.find(s => n.startsWith(s) && n.length > s.length)
  const cut = compound ? compound.length : 1
  return { surname: n.slice(0, cut), given: n.slice(cut) }
}

export const regName = r => r?.students?.name || r?.answers?.guest_name || ''

/** 要匯出的報名（山上審核活動排除未核准，除非 includeRejected） */
export function filterExportRegistrations(registrations, event, includeRejected = false) {
  return (registrations || []).filter(r =>
    !(event?.needs_mountain_approval && !includeRejected && r.approval_status === 'rejected'))
}

/**
 * 學編從哪來
 * @returns {{ id:string, source:'student'|'ctis'|'override'|'recognized'|null }}
 */
export function resolveCtisId(reg, { overrides = {}, hostStudents = [] } = {}) {
  if (reg?.student_id) {
    if (!isAStudentId(reg.student_id)) return { id: reg.student_id, source: 'student' }
    const ctis = String(reg.students?.ctis_student_id || '').trim()
    return ctis ? { id: ctis, source: 'ctis' } : { id: '', source: null }
  }
  const ov = String(overrides[CTIS_ID_HEADER] ?? '').trim()
  if (ov) return { id: ov, source: 'override' }
  const name = trimName(reg?.answers?.guest_name)
  const host = reg?.host_student_id
  if (name && host) {
    const hit = (hostStudents || []).find(s => s.origin_host_student_id === host && trimName(s.name) === name)
    if (hit) return { id: hit.student_id, source: 'recognized' }
  }
  return { id: '', source: null }
}

function sessionAnswers(reg, sessionId) {
  const list = Array.isArray(reg?.answers?.sessions) ? reg.answers.sessions : []
  return list.find(s => s?.session_id === sessionId) || null
}

function formatValue(v, field) {
  if (v === undefined || v === null || v === '') return ''
  if (typeof v === 'boolean') return v ? '1' : ''
  if (Array.isArray(v)) return v.map(x => String(x)).filter(Boolean).join('、')
  if (field?.field_type === 'date') return normDate(v) || String(v)
  return String(v)
}

function fieldValue(reg, mapping, fieldsByKey) {
  const field = fieldsByKey.get(mapping.fieldKey)
  const source = mapping.sessionId ? sessionAnswers(reg, mapping.sessionId) : reg?.answers
  if (!source) return ''
  if (STAY_FIELD_KEYS.includes(mapping.fieldKey)) {
    const ans = reg?.answers || {}
    if (!LODGING_FIELD_KEYS.some(k => ans[k] === true || ans[k] === '是')) return ''
  }
  const raw = source[mapping.fieldKey]
  if (mapping.oneIfAnswered) {
    const has = Array.isArray(raw) ? raw.length > 0 : raw !== undefined && raw !== null && raw !== '' && raw !== false
    return has ? '1' : ''
  }
  if (mapping.optionMap && raw !== undefined && raw !== null && raw !== '') {
    const mapOne = x => (mapping.optionMap[x] !== undefined ? mapping.optionMap[x] : x)
    return formatValue(Array.isArray(raw) ? raw.map(mapOne) : mapOne(raw), field)
  }
  return formatValue(raw, field)
}

/** 是否為義工：看「身分別」對應後的值；沒對應就看 answers.identity 是否含「義工」 */
export function isVolunteerReg(reg, columns, fieldsByKey = new Map()) {
  const col = (columns || []).find(c => c.mapping?.kind === 'field' && c.mapping.optionMap && /身分別/.test(c.header))
  if (col) return fieldValue(reg, col.mapping, fieldsByKey) === VOLUNTEER_VALUE
  return String(reg?.answers?.identity ?? '').includes(VOLUNTEER_VALUE)
}

function calcValue(mapping, ctx) {
  const { transport, times, colDate, event, timeSettings } = ctx
  switch (mapping.calc) {
    case 'ride': return transport.ride
    case 'ride_info': return transport.rideInfo
    case 'parking': return transport.parking
    case 'plate': return transport.plate
    case 'attend_all': return '1'
    case 'meal': return mealFlag(colDate || event?.date_start, mapping.meal, times, timeSettings)
    default: return times[mapping.calc] ?? ''
  }
}

/**
 * 組出整張表
 * @param {{
 *   event:object, columns:Array<{header,note,rule,mapping}>, registrations:Array, fields?:Array,
 *   cars?:Array, overrides?:Array<{registration_id,norm_header,value,updated_at}>,
 *   hostStudents?:Array<{student_id,name,origin_host_student_id}>, timeSettings?:object, includeRejected?:boolean
 * }} input
 * @returns {{ columns:Array, rows:Array, exportable:Array, manual:Array }}
 */
export function buildCtisRows(input) {
  const {
    event = {}, columns = [], registrations = [], fields = [], cars = [], overrides = [],
    hostStudents = [], timeSettings, includeRejected = false,
  } = input || {}

  const cols = columns.map(c => ({ ...c, ...normalizeHeader(c.header, event) }))
  const fieldsByKey = new Map((fields || []).map(f => [f.field_key, f]))
  const carIndex = buildCarIndex(cars)
  const ovByReg = new Map()
  for (const o of overrides || []) {
    if (!ovByReg.has(o.registration_id)) ovByReg.set(o.registration_id, {})
    ovByReg.get(o.registration_id)[o.norm_header] = o
  }

  const rows = filterExportRegistrations(registrations, event, includeRejected).map(reg => {
    const ovRows = ovByReg.get(reg.registration_id) || {}
    const ovValues = Object.fromEntries(Object.entries(ovRows).map(([k, o]) => [k, o.value]))
    const name = regName(reg)
    const ctis = resolveCtisId(reg, { overrides: ovValues, hostStudents })
    const transport = computeTransport(reg, { carIndex, event })
    const isVolunteer = isVolunteerReg(reg, cols, fieldsByKey)
    const times = computeTimes(reg, { timeSettings, upKind: transport.up.kind, downKind: transport.down.kind, isVolunteer })
    const nameParts = splitName(name)

    const cells = cols.map(col => {
      const m = col.mapping || { kind: 'manual' }
      const flags = []
      let systemValue = ''
      if (m.kind === 'student') {
        if (m.source === 'student_id') {
          systemValue = ctis.source === 'override' ? '' : ctis.id
          if (ctis.source === 'recognized') flags.push(YELLOW.RECOGNIZED)
        } else if (m.source === 'name') systemValue = trimName(name)
        else if (m.source === 'surname') { systemValue = nameParts.surname; flags.push(YELLOW.SPLIT_NAME) }
        else if (m.source === 'given_name') { systemValue = nameParts.given; flags.push(YELLOW.SPLIT_NAME) }
        else systemValue = '' // seq 等分群後再填；dharma_name 系統沒有
      } else if (m.kind === 'field') systemValue = fieldValue(reg, m, fieldsByKey)
      else if (m.kind === 'calc') {
        systemValue = calcValue(m, { transport, times, colDate: col.date, event, timeSettings })
        if (m.calc === 'plate' && transport.plateConflict) flags.push(YELLOW.PLATE_CONFLICT)
        if (hasDateWithoutTime(m.calc, times)) flags.push(YELLOW.NO_TIME)
      } else if (m.kind === 'manual') systemValue = m.fixed ?? ''

      const ov = ovRows[overrideKey(col)]
      if (ov) {
        const stale = !!(ov.updated_at && reg.updated_at && new Date(reg.updated_at) > new Date(ov.updated_at))
        return { value: ov.value ?? '', systemValue, source: 'override', flags: [], stale }
      }
      return { value: systemValue, systemValue, source: systemValue === '' ? 'empty' : 'system', flags, stale: false }
    })

    return {
      registration: reg,
      regId: reg.registration_id,
      name: trimName(name),
      isGuest: !reg.student_id,
      phone: reg.students?.phone || reg.answers?.guest_phone || '',
      hostStudentId: reg.host_student_id || null,
      hostName: reg.answers?.host_name || '',
      ctisId: ctis.id,
      ctisSource: ctis.source,
      needsManual: !ctis.id,
      cells,
    }
  })

  const exportable = rows.filter(r => !r.needsManual)
  const manual = rows.filter(r => r.needsManual)
  exportable.forEach((r, i) => {
    cols.forEach((col, ci) => {
      if (col.mapping?.kind === 'student' && col.mapping.source === 'seq' && r.cells[ci].source !== 'override') {
        r.cells[ci] = { ...r.cells[ci], value: String(i + 1), systemValue: String(i + 1), source: 'system' }
      }
    })
  })
  return { columns: cols, rows, exportable, manual }
}

/** 手改格只存「跟系統值不同」的：回傳要存還是要清 */
export function overrideAction(systemValue, newValue) {
  return String(newValue ?? '') === String(systemValue ?? '') ? 'clear' : 'save'
}
