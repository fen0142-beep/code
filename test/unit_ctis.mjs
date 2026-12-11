// 職責：CTIS 批次匯入 Excel 匯出的純邏輯（src/lib/ctis/、src/config/ctisRules.js）單元測試（不連線 Supabase）
// 測試資料用 116 年（2027）臘八模板的 36 個欄名。
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import * as XLSX from '@e965/xlsx'
import { normalizeHeader, sameHeader } from '../src/lib/ctis/ctisHeader.js'
import { parseNoteRule } from '../src/lib/ctis/ctisNoteRule.js'
import {
  parseTemplateRows, parseTemplateFile, diffTemplateColumns, mergeTemplateColumns, NOT_CTIS_TEMPLATE_MSG,
} from '../src/lib/ctis/ctisTemplate.js'
import { suggestMapping, suggestAllMappings } from '../src/lib/ctis/ctisSuggest.js'
import { computeTransport, buildCarIndex } from '../src/lib/ctis/ctisTransport.js'
import { computeTimes, mealFlag, splitDateTime, withEventDates } from '../src/lib/ctis/ctisTimes.js'
import { buildCtisRows, splitName, resolveCtisId, overrideAction, YELLOW } from '../src/lib/ctis/ctisBuildRows.js'
import { validateCell, validateCtisRows, RED } from '../src/lib/ctis/ctisValidate.js'
import { writeCtisXlsx, ctisExportFileName, buildCtisAoa } from '../src/lib/ctis/ctisExport.js'
import { candidateColumnsForFields, fieldsFromTemplate, applyCreatedFields } from '../src/lib/ctis/ctisFieldsFromTemplate.js'

let pass = 0, fail = 0
function test(name, fn) {
  try {
    fn()
    pass++
    console.log('✅ ' + name)
  } catch (e) {
    fail++
    console.log('❌ ' + name)
    console.log('   ' + e.message)
  }
}

// ── 測試資料：116 年臘八模板 36 欄 ────────────────────────────
const HEADERS = [
  'No', '學員編號', '姓名', '法名', '身分別1', '建議錄取順序', '範本名稱', '報名表備註', '異動備註', '欲發心組別',
  '護持起日', '護持起時', '護持迄日', '護持迄時', '出發日', '出發時', '抵寺日', '抵寺時', '離寺日', '離寺時',
  '掛單日', '退單日', '掛單需求', '欲同寮者', '搭車', '搭車資訊', '需要停車證', '車牌號碼', '結業領證代表項目', '功德證領證項目',
  '01/15(五)掃塔法會', '01/15(五)繞塔', '01/15(五)結業頒證', '01/15(五)早齋', '01/15(五)午齋', '01/15(五)藥石',
]
const NOTES = {
  學員編號: '必填', 姓名: '必填', 身分別1: '必填；法師/信眾/義工',
  護持起日: '身分別1為義工時必填，日期格式 YYYY-MM-DD', 護持起時: '身分別1為義工時必填，時間格式 HH:MM',
  抵寺日: '日期格式 YYYY-MM-DD', 抵寺時: '時間格式 HH:MM', 離寺日: '日期格式 YYYY-MM-DD', 離寺時: '時間格式 HH:MM',
  搭車: '需填1', 搭車資訊: '搭車為1時必填', 需要停車證: '需填1', 車牌號碼: '需要停車證為1時必填',
  '01/15(五)掃塔法會': '需填1', '01/15(五)繞塔': '需填1', '01/15(五)結業頒證': '需填1',
  '01/15(五)早齋': '需填1', '01/15(五)午齋': '需填1', '01/15(五)藥石': '需填1',
}
const TEMPLATE_ROWS = [
  ['中台禪寺 CTIS 批次報名匯入'],
  ['活動：116年臘八'],
  [],
  HEADERS,
  ['1', 'A12345678', '範例', '', '信眾'],
  [],
  ['備註說明'],
  HEADERS.map(h => NOTES[h] ?? ''),
]
const event = { event_id: 'e1', name: '116年臘八', date_start: '2027-01-15', date_end: '2027-01-15', needs_mountain_approval: true }
const fields = [
  { field_key: 'identity', field_label: '身分別', field_type: 'radio', options: ['學員', '義工', '法師'] },
  { field_key: 'volunteer_group', field_label: '發心組別', field_type: 'radio', options: ['香積', '環保'] },
  { field_key: 'transport_up', field_label: '去程交通方式', field_type: 'radio', options: [] },
  { field_key: 'transport_down', field_label: '回程交通方式', field_type: 'radio', options: [] },
  { field_key: 'stay_overnight', field_label: '是否掛單', field_type: 'boolean' },
  { field_key: 'stay_start', field_label: '掛單開始日期', field_type: 'date' },
  { field_key: 'stay_end', field_label: '掛單結束日期', field_type: 'date' },
  { field_key: 'room_mate', field_label: '欲同寮者', field_type: 'text' },
]
const timeSettings = {
  meals: { breakfast: '06:00', lunch: '11:30', dinner: '17:30' },
  shuttle: { depart_date: '2027-01-15', depart_time: '05:00', arrive_date: '2027-01-15', arrive_time: '07:30', leave_date: '2027-01-15', leave_time: '18:00' },
  default: { arrive_date: '2027-01-15', arrive_time: '08:00', leave_date: '2027-01-15', leave_time: '17:00' },
}

const templateCols = parseTemplateRows(TEMPLATE_ROWS)
const cols = suggestAllMappings(templateCols, { memory: [], fields, event })
const colIdx = h => HEADERS.indexOf(h)

// ── 欄名去日期 ───────────────────────────────────────────────
test('欄名去日期：01/15(五)掃塔法會 → 掃塔法會＋2027-01-15', () => {
  assert.deepEqual(normalizeHeader('01/15(五)掃塔法會', event), { norm: '掃塔法會', date: '2027-01-15' })
  assert.deepEqual(normalizeHeader('學員編號', event), { norm: '學員編號', date: null })
  assert.equal(sameHeader(' 學員 編號 ', '學員編號'), true)
})
test('欄名去日期：跨年 12/31→01/01 年份推對', () => {
  const ev = { date_start: '2026-12-31', date_end: '2027-01-01' }
  assert.equal(normalizeHeader('12/31(四)早齋', ev).date, '2026-12-31')
  assert.equal(normalizeHeader('01/01(五)早齋', ev).date, '2027-01-01')
  assert.equal(normalizeHeader('01/01(五)早齋', ev).norm, '早齋')
})

// ── 模板讀取 ────────────────────────────────────────────────
test('模板：找到 36 欄標題（順序一字不差）、讀到備註說明', () => {
  assert.equal(templateCols.length, 36)
  assert.deepEqual(templateCols.map(c => c.header), HEADERS)
  assert.equal(templateCols[colIdx('身分別1')].note, '必填；法師/信眾/義工')
})
test('模板：從 Excel 檔讀', () => {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(TEMPLATE_ROWS), 'Sheet1')
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  assert.deepEqual(parseTemplateFile(buf).map(c => c.header), HEADERS)
})
test('失敗：不是 CTIS 模板 → 白話錯誤訊息', () => {
  assert.throws(() => parseTemplateRows([['姓名', '電話'], ['王小明', '0912']]), e => e.message === NOT_CTIS_TEMPLATE_MSG)
})
test('邊界：模板重新上傳欄位增減，保留原有對應', () => {
  const old = cols
  const next = parseTemplateRows([[...HEADERS.filter(h => h !== '欲同寮者'), '01/16(六)早齋']])
  const d = diffTemplateColumns(old, next)
  assert.deepEqual(d.added, ['01/16(六)早齋'])
  assert.deepEqual(d.removed, ['欲同寮者'])
  const merged = mergeTemplateColumns(old, next)
  assert.equal(merged.length, 36)
  assert.deepEqual(merged.find(c => c.header === '搭車').mapping, { kind: 'calc', calc: 'ride' })
  assert.equal(merged[35].mapping, undefined)
})

// ── 說明解析 ────────────────────────────────────────────────
test('說明解析：允許清單、必填', () => {
  assert.deepEqual(parseNoteRule('必填；法師/信眾/義工'), { required: true, allowed: ['法師', '信眾', '義工'], format: 'text', requiredIf: null })
})
test('說明解析：日期／時間／需填1', () => {
  assert.equal(parseNoteRule('日期格式 YYYY-MM-DD').format, 'date')
  assert.equal(parseNoteRule('時間格式 HH:MM').format, 'time')
  assert.equal(parseNoteRule('需填1').format, 'one')
  assert.equal(parseNoteRule('').format, 'text')
})
test('說明解析：條件必填（身分別1＝義工、搭車＝1、需要停車證＝1）', () => {
  assert.deepEqual(parseNoteRule('身分別1為義工時必填，日期格式 YYYY-MM-DD').requiredIf, { header: '身分別1', value: '義工' })
  assert.deepEqual(parseNoteRule('搭車=1時必填').requiredIf, { header: '搭車', value: '1' })
  assert.deepEqual(parseNoteRule('需要停車證為1時必填').requiredIf, { header: '需要停車證', value: '1' })
  assert.equal(parseNoteRule('搭車=1時必填').required, false)
})

// ── 建議分類 ────────────────────────────────────────────────
test('建議分類：內建規則', () => {
  const m = h => cols[colIdx(h)].mapping
  assert.deepEqual(m('No'), { kind: 'student', source: 'seq' })
  assert.deepEqual(m('學員編號'), { kind: 'student', source: 'student_id' })
  assert.deepEqual(m('法名'), { kind: 'blank' })
  assert.deepEqual(m('身分別1'), { kind: 'field', fieldKey: 'identity', optionMap: { 學員: '信眾', 義工: '義工', 法師: '法師' } })
  assert.deepEqual(m('欲發心組別'), { kind: 'field', fieldKey: 'volunteer_group' })
  assert.deepEqual(m('抵寺時'), { kind: 'calc', calc: 'arrive_time' })
  assert.deepEqual(m('掛單日'), { kind: 'field', fieldKey: 'stay_start' })
  assert.deepEqual(m('01/15(五)藥石'), { kind: 'calc', calc: 'meal', meal: 'dinner' })
  assert.deepEqual(m('範本名稱'), { kind: 'manual' })
})
test('建議分類：label 相同 → field；需填1 → 有報名就 1', () => {
  assert.deepEqual(cols[colIdx('欲同寮者')].mapping, { kind: 'field', fieldKey: 'room_mate' })
  assert.deepEqual(cols[colIdx('01/15(五)掃塔法會')].mapping, { kind: 'calc', calc: 'attend_all' })
})
test('建議分類：記憶優先於內建規則', () => {
  const memory = [{ norm_header: '搭車', mapping: { kind: 'manual', fixed: '1' } }, { norm_header: '掃塔法會', mapping: { kind: 'blank' } }]
  assert.deepEqual(suggestMapping({ header: '搭車' }, { memory, fields, event }), { mapping: { kind: 'manual', fixed: '1' }, source: 'memory' })
  assert.equal(suggestMapping({ header: '01/20(三)掃塔法會' }, { memory, fields, event }).source, 'memory')
})

// ── 交通 ────────────────────────────────────────────────────
const reg = (id, answers, extra = {}) => ({ registration_id: id, student_id: '105018706', answers, students: { name: '王小明' }, ...extra })
test('搭車：來回都搭精舍車', () => {
  const t = computeTransport(reg('r1', { transport_up: '搭精舍車（大車）', transport_down: '搭精舍車（大車）' }), { event })
  assert.equal(t.ride, '1')
  assert.equal(t.rideInfo, '2027-01-15大車/2027-01-15大車')
})
test('搭車：僅去程（回程其他）', () => {
  const t = computeTransport(reg('r1', { transport_up: '搭學員的車', transport_down: '其他' }), { event })
  assert.equal(t.ride, '1')
  assert.equal(t.rideInfo, '2027-01-15小車/')
})
test('搭車：僅回程（去程沒填）', () => {
  const t = computeTransport(reg('r1', { transport_down: '搭精舍車（大車）' }), { event })
  assert.equal(t.rideInfo, '/2027-01-15大車')
})
test('搭車：都不搭 → 空白；精舍小車算小車', () => {
  assert.equal(computeTransport(reg('r1', { transport_up: '其他', transport_down: '其他' }), { event }).ride, '')
  assert.equal(computeTransport(reg('r1', { transport_up: '搭精舍小車' }), { event }).up.kind, 'small')
})
test('大車／小車以排車結果為準（答案寫大車，排到小車）', () => {
  const cars = [
    { car_type: 'small', direction: 'up', service_date: '2027-01-15', car_members: [{ registration_id: 'r1' }] },
    { car_type: 'large', direction: 'down', service_date: '2027-01-15', car_members: [{ registration_id: 'r1' }] },
  ]
  const t = computeTransport(reg('r1', { transport_up: '搭精舍車（大車）', transport_down: '其他' }), { event, carIndex: buildCarIndex(cars) })
  assert.equal(t.rideInfo, '2027-01-15小車/2027-01-15大車')
})
test('停車證＋車牌；兩方向車牌不同 → 標記', () => {
  const t = computeTransport(reg('r1', { transport_up: '自行開車', plate_up: 'ABC-1234', transport_down: '自行開車', plate_down: 'xyz 999' }), { event })
  assert.equal(t.parking, '1')
  assert.equal(t.plate, 'ABC-1234')
  assert.equal(t.plateConflict, true)
  const same = computeTransport(reg('r1', { transport_down: '自行開車', plate_up: 'abc1234', plate_down: 'ABC-1234' }), { event })
  assert.equal(same.plateConflict, false)
  const onlyDown = computeTransport(reg('r1', { transport_down: '自行開車', plate_down: 'KLM-1' }), { event })
  assert.equal(onlyDown.plate, 'KLM-1')
})
test('邊界：活動沒有交通欄位 → 搭車、停車證都空白', () => {
  const t = computeTransport(reg('r1', {}), { event })
  assert.deepEqual([t.ride, t.rideInfo, t.parking, t.plate], ['', '', '', ''])
})
test('邊界：多日活動取去程第一天、回程最後一天', () => {
  const ev = { date_start: '2027-01-15', date_end: '2027-01-17' }
  const cars = [
    { car_type: 'large', direction: 'up', service_date: '2027-01-16', car_members: [{ registration_id: 'r1' }] },
    { car_type: 'large', direction: 'up', service_date: '2027-01-15', car_members: [{ registration_id: 'r1' }] },
    { car_type: 'large', direction: 'down', service_date: '2027-01-17', car_members: [{ registration_id: 'r1' }] },
    { car_type: 'large', direction: 'down', service_date: '2027-01-15', car_members: [{ registration_id: 'r1' }] },
  ]
  assert.equal(computeTransport(reg('r1', {}), { event: ev, carIndex: buildCarIndex(cars) }).rideInfo, '2027-01-15大車/2027-01-17大車')
  const noCar = computeTransport(reg('r2', { transport_up: '搭精舍車（大車）', transport_down: '搭精舍車（大車）' }), { event: ev })
  assert.equal(noCar.rideInfo, '2027-01-15大車/2027-01-17大車')
})

// ── 時間與用齋 ──────────────────────────────────────────────
test('時間：自己填的優先；搭精舍車用 shuttle；其他人用 default', () => {
  const own = computeTimes(reg('r1', { arrive_time: '2027-01-15T09:30', leave_time: '2027-01-15 16:00' }), { timeSettings, upKind: 'large', downKind: 'large' })
  assert.deepEqual([own.arrive_date, own.arrive_time, own.leave_time], ['2027-01-15', '09:30', '16:00'])
  assert.equal(own.depart_time, '05:00')
  const bus = computeTimes(reg('r1', {}), { timeSettings, upKind: 'large', downKind: null })
  assert.deepEqual([bus.arrive_time, bus.leave_time, bus.depart_date], ['07:30', '17:00', '2027-01-15'])
  const car = computeTimes(reg('r1', {}), { timeSettings, upKind: 'small', downKind: 'small' })
  assert.deepEqual([car.arrive_time, car.leave_time, car.depart_date, car.depart_time], ['08:00', '17:00', '', ''])
  assert.deepEqual(splitDateTime('2027/1/5 9:05'), { date: '2027-01-05', time: '09:05' })
})
test('時間：搭精舍小車也用精舍車時間；搭學員的車、自行開車用其他人預設', () => {
  const small = computeTimes(reg('r1', { transport_up: '搭精舍小車', transport_down: '搭精舍小車' }), { timeSettings, upKind: 'small', downKind: 'small' })
  assert.deepEqual([small.arrive_time, small.leave_time, small.depart_date, small.depart_time], ['07:30', '18:00', '2027-01-15', '05:00'])
  const upOnly = computeTimes(reg('r1', { transport_up: '搭精舍小車', transport_down: '自行開車' }), { timeSettings, upKind: 'small', downKind: 'small' })
  assert.deepEqual([upOnly.arrive_time, upOnly.leave_time], ['07:30', '17:00'])
  const pass = computeTimes(reg('r1', { transport_up: '搭學員的車', transport_down: '搭學員的車' }), { timeSettings, upKind: 'small', downKind: 'small' })
  assert.deepEqual([pass.arrive_time, pass.leave_time, pass.depart_time], ['08:00', '17:00', ''])
  const drive = computeTimes(reg('r1', { transport_up: '自行開車', transport_down: '自行開車' }), { timeSettings, upKind: 'small', downKind: 'small' })
  assert.deepEqual([drive.arrive_time, drive.leave_time], ['08:00', '17:00'])
  const assigned = computeTimes(reg('r1', { transport_up: '搭學員的車' }), { timeSettings, upKind: 'large', downKind: null })
  assert.equal(assigned.arrive_time, '07:30')
})
test('時間設定：空白日期帶活動開始／結束日，已填的不動', () => {
  const ts = withEventDates({ shuttle: { arrive_date: '2027-01-14' } }, { date_start: '2027-01-15', date_end: '2027-01-17' })
  assert.deepEqual([ts.shuttle.depart_date, ts.shuttle.arrive_date, ts.shuttle.leave_date], ['2027-01-15', '2027-01-14', '2027-01-17'])
  assert.deepEqual([ts.default.arrive_date, ts.default.leave_date, ts.meals.lunch], ['2027-01-15', '2027-01-17', '11:30'])
  assert.equal(withEventDates({}, { date_start: '2027-01-15' }).default.leave_date, '2027-01-15')
})
test('護持只給義工', () => {
  const v = computeTimes(reg('r1', {}), { timeSettings, isVolunteer: true })
  assert.deepEqual([v.serve_start_date, v.serve_start_time, v.serve_end_time], ['2027-01-15', '08:00', '17:00'])
  const n = computeTimes(reg('r1', {}), { timeSettings, isVolunteer: false })
  assert.deepEqual([n.serve_start_date, n.serve_end_time], ['', ''])
})
test('用齋邊界：抵寺剛好等於餐時間＝1、離寺早一分鐘＝空', () => {
  const t1 = { arrive_date: '2027-01-15', arrive_time: '11:30', leave_date: '2027-01-15', leave_time: '17:29' }
  assert.equal(mealFlag('2027-01-15', 'lunch', t1, timeSettings), '1')
  assert.equal(mealFlag('2027-01-15', 'dinner', t1, timeSettings), '')
  assert.equal(mealFlag('2027-01-15', 'breakfast', t1, timeSettings), '')
  const t2 = { ...t1, leave_time: '17:30' }
  assert.equal(mealFlag('2027-01-15', 'dinner', t2, timeSettings), '1')
})

// ── 拆姓名、學編來源 ────────────────────────────────────────
test('拆姓名含複姓', () => {
  assert.deepEqual(splitName('王小明'), { surname: '王', given: '小明' })
  assert.deepEqual(splitName('歐陽 娜娜'), { surname: '歐陽', given: '娜娜' })
  assert.deepEqual(splitName('張簡美'), { surname: '張簡', given: '美' })
})
const hostStudents = [{ student_id: '115000001', name: '李親友', origin_host_student_id: '105018706' }]
test('學編三種來源：一般學員／A 開頭學員 CTIS 學編／親友（手改或系統認出）', () => {
  assert.deepEqual(resolveCtisId({ student_id: '105018706' }), { id: '105018706', source: 'student' })
  assert.deepEqual(resolveCtisId({ student_id: 'A00012', students: { ctis_student_id: '114123456' } }), { id: '114123456', source: 'ctis' })
  const guest = { student_id: null, host_student_id: '105018706', answers: { guest_name: '李親友' } }
  assert.deepEqual(resolveCtisId(guest, { overrides: { 學員編號: '116999999' }, hostStudents }), { id: '116999999', source: 'override' })
  assert.deepEqual(resolveCtisId(guest, { hostStudents }), { id: '115000001', source: 'recognized' })
})
test('邊界：A 開頭沒有 CTIS 學編 → 需手動報名', () => {
  assert.deepEqual(resolveCtisId({ student_id: 'A00012', students: { ctis_student_id: null } }), { id: '', source: null })
})
test('邊界：親友姓名相同但代報者不同 → 不自動認', () => {
  const guest = { student_id: null, host_student_id: '109999999', answers: { guest_name: '李親友' } }
  assert.deepEqual(resolveCtisId(guest, { hostStudents }), { id: '', source: null })
})

// ── 組整張表 ────────────────────────────────────────────────
const regs = [
  { registration_id: 'r1', student_id: '105018706', answers: { identity: '義工', volunteer_group: '環保', transport_up: '自行開車', plate_up: 'ABC-1234', transport_down: '自行開車', plate_down: 'XYZ-9', stay_overnight: true, stay_start: '2027/1/14', stay_end: '2027-01-15', room_mate: '陳大文' }, students: { name: '王小明' }, approval_status: 'approved', updated_at: '2026-12-01T00:00:00Z' },
  { registration_id: 'r2', student_id: 'A00012', answers: { identity: '學員' }, students: { name: '歐陽娜娜', ctis_student_id: null }, approval_status: 'registered' },
  { registration_id: 'r3', student_id: null, host_student_id: '105018706', answers: { identity: '學員', guest_name: '李親友', host_name: '王小明', transport_up: '搭精舍車（大車）', transport_down: '搭精舍車（大車）' }, approval_status: 'registered' },
  { registration_id: 'r4', student_id: '106000001', answers: { identity: '學員' }, students: { name: '張三' }, approval_status: 'rejected' },
]
const overrides = [
  { registration_id: 'r1', norm_header: '範本名稱', value: '臘八', updated_at: '2026-12-02T00:00:00Z' },
  { registration_id: 'r1', norm_header: '異動備註', value: '改過', updated_at: '2026-11-01T00:00:00Z' },
]
const built = buildCtisRows({ event, columns: cols, registrations: regs, fields, overrides, hostStudents, timeSettings })
const cell = (row, h) => row.cells[colIdx(h)]

test('組表：排除未核准；可匯出／需手動報名分群；序號只算可匯出', () => {
  assert.equal(built.rows.length, 3)
  assert.deepEqual(built.exportable.map(r => r.regId), ['r1', 'r3'])
  assert.deepEqual(built.manual.map(r => r.regId), ['r2'])
  assert.equal(cell(built.exportable[1], 'No').value, '2')
  const withRejected = buildCtisRows({ event, columns: cols, registrations: regs, fields, hostStudents, timeSettings, includeRejected: true })
  assert.equal(withRejected.rows.length, 4)
})
test('組表：一般學員各欄值（身分別對照、掛單日、停車證、用齋、需填1）', () => {
  const r1 = built.exportable[0]
  assert.equal(cell(r1, '學員編號').value, '105018706')
  assert.equal(cell(r1, '身分別1').value, '義工')
  assert.equal(cell(r1, '欲發心組別').value, '環保')
  assert.equal(cell(r1, '掛單日').value, '2027-01-14')
  assert.equal(cell(r1, '護持起時').value, '08:00')
  assert.equal(cell(r1, '需要停車證').value, '1')
  assert.equal(cell(r1, '車牌號碼').value, 'ABC-1234')
  assert.deepEqual(cell(r1, '車牌號碼').flags, [YELLOW.PLATE_CONFLICT])
  assert.equal(cell(r1, '01/15(五)午齋').value, '1')
  assert.equal(cell(r1, '01/15(五)早齋').value, '')
  assert.equal(cell(r1, '01/15(五)掃塔法會').value, '1')
  assert.equal(cell(r1, '法名').value, '')
})
test('組表：親友學編系統認出（標黃）、身分別「學員」→ 信眾、沒掛單不填掛單日、不是義工不填護持', () => {
  const r3 = built.exportable[1]
  assert.equal(cell(r3, '學員編號').value, '115000001')
  assert.deepEqual(cell(r3, '學員編號').flags, [YELLOW.RECOGNIZED])
  assert.equal(cell(r3, '身分別1').value, '信眾')
  assert.equal(cell(r3, '掛單日').value, '')
  assert.equal(cell(r3, '護持起日').value, '')
  assert.equal(cell(r3, '抵寺時').value, '07:30')
  assert.equal(cell(r3, '01/15(五)藥石').value, '1')
})
test('邊界：手改格保留（報名改過後加記號）', () => {
  const r1 = built.exportable[0]
  assert.deepEqual([cell(r1, '範本名稱').value, cell(r1, '範本名稱').source, cell(r1, '範本名稱').stale], ['臘八', 'override', false])
  assert.deepEqual([cell(r1, '異動備註').value, cell(r1, '異動備註').stale], ['改過', true])
  assert.equal(overrideAction('1', '1'), 'clear')
  assert.equal(overrideAction('1', ''), 'save')
})

// ── 檢查紅／黃 ──────────────────────────────────────────────
test('失敗：必填空、格式錯、不在允許清單、條件必填空 → 紅', () => {
  assert.equal(validateCell('', { required: true }), RED.REQUIRED)
  assert.equal(validateCell('2027/01/15', { format: 'date' }), RED.DATE)
  assert.equal(validateCell('2027-02-30', { format: 'date' }), RED.DATE)
  assert.equal(validateCell('9:30', { format: 'time' }), RED.TIME)
  assert.equal(validateCell('2', { format: 'one' }), RED.ONE)
  assert.equal(validateCell('學員', { allowed: ['法師', '信眾', '義工'] }), RED.ALLOWED)
  assert.equal(validateCell('', { requiredIf: { header: '搭車', value: '1' } }, h => (h === '搭車' ? '1' : '')), RED.REQUIRED_IF)
  assert.equal(validateCell('', { requiredIf: { header: '搭車', value: '1' } }, () => ''), null)
  assert.equal(validateCell('09:30', { format: 'time' }), null)
})
test('整張表檢查：紅、黃都標出來', () => {
  const { rows, summary } = validateCtisRows(built.columns, built.exportable)
  const r1 = rows[0]
  assert.equal(r1.cells[colIdx('車牌號碼')].level, 'yellow')
  assert.equal(rows[1].cells[colIdx('學員編號')].level, 'yellow')
  // r1 是義工，護持迄日說明沒設條件 → 不紅；r3 搭車＝1，搭車資訊有值 → 不紅
  assert.equal(rows[1].cells[colIdx('搭車資訊')].level, null)
  // 把 r3 的搭車資訊清掉 → 條件必填紅
  const broken = { ...built.exportable[1], cells: built.exportable[1].cells.map((c, i) => (i === colIdx('搭車資訊') ? { ...c, value: '' } : c)) }
  const v2 = validateCtisRows(built.columns, [broken])
  assert.equal(v2.rows[0].cells[colIdx('搭車資訊')].level, 'red')
  assert.equal(summary.total, 2)
  assert.ok(summary.yellowCells >= 2)
})

// ── 匯出 xlsx ──────────────────────────────────────────────
test('xlsx：第 1 列模板原標題、每格都是文字（09:30、1、105018706、=1+1 不變）', () => {
  const rows = [{ cells: HEADERS.map((_, i) => ({ value: i === 0 ? '1' : i === 1 ? '105018706' : i === 17 ? '09:30' : i === 7 ? '=1+1' : '' })) }]
  const buf = writeCtisXlsx(templateCols, rows)
  const wb = XLSX.read(buf, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' })
  assert.deepEqual(aoa[0], HEADERS)
  for (const addr of ['A2', 'B2', 'R2', 'H2']) {
    assert.equal(ws[addr].t, 's', addr + ' 不是文字')
    assert.equal(ws[addr].f, undefined)
  }
  assert.deepEqual([ws.A2.v, ws.B2.v, ws.R2.v, ws.H2.v], ['1', '105018706', '09:30', '=1+1'])
  assert.equal(buildCtisAoa(templateCols, []).length, 1)
})
test('xlsx 檔名：民國年_活動名稱_CTIS匯入_MMDD', () => {
  assert.equal(ctisExportFileName(event, new Date(2026, 11, 8)), '116_116年臘八_CTIS匯入_1208.xlsx')
})

// ── 依模板建立報名欄位 ──────────────────────────────────────
test('依模板建立欄位：只挑師父填、型別依說明、mapping 改指向新欄位', () => {
  const cands = candidateColumnsForFields(cols, fields)
  assert.ok(cands.some(c => c.header === '範本名稱'))
  assert.ok(!cands.some(c => c.header === '搭車'))
  const picked = [
    { header: '掛單需求', rule: parseNoteRule('男眾/女眾'), mapping: { kind: 'manual' } },
    { header: '01/16(六)繞塔', rule: parseNoteRule('需填1'), mapping: { kind: 'manual' } },
    { header: '欲同寮者', rule: parseNoteRule(''), mapping: { kind: 'manual' } },
  ]
  const created = fieldsFromTemplate(picked, fields)
  assert.deepEqual(created.map(f => [f.field_key, f.field_type]), [['掛單需求', 'radio'], ['繞塔', 'boolean'], ['欲同寮者', 'text']])
  assert.deepEqual(created[0].options, ['男眾', '女眾'])
  const applied = applyCreatedFields(picked, created)
  assert.deepEqual(applied[1].mapping, { kind: 'field', fieldKey: '繞塔' })
})

console.log(`\nCTIS 匯出：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
