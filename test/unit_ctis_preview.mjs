// 職責：CTIS 匯出第 3 批（預覽與匯出、需手動報名、欄位對應畫面調整）純邏輯單元測試（不連線 Supabase）
// 對象：src/lib/ctis/ctisPreview.js、ctisSuggest.js（sameMapping／withEditedFlag／dropInvalidOneIfAnswered）、
//       ctisBuildRows.js（overrideKey）、src/config/ctisRules.js（各餐預設時間）、src/lib/templateFromEvent.js（toTemplateCtisColumns）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import {
  toHalfWidth, normalizeCtisIdInput, namesDiffer, cellReasonTexts, previewSummary, filterProblemRows,
  manualReason, hostLabel, manualListText, guestCtisIdConflict, regIdsToMarkCtisRegistered,
} from '../src/lib/ctis/ctisPreview.js'
import {
  suggestMapping, sameMapping, withEditedFlag, allowsOneIfAnswered, dropInvalidOneIfAnswered,
} from '../src/lib/ctis/ctisSuggest.js'
import { buildCtisRows, overrideKey, overrideAction, YELLOW } from '../src/lib/ctis/ctisBuildRows.js'
import { validateCtisRows, validateCell, isValidRideInfo, RED } from '../src/lib/ctis/ctisValidate.js'
import { parseNoteRule, refreshColumnRules } from '../src/lib/ctis/ctisNoteRule.js'
import { withDefaultTimeSettings, missingTimeSettings, hasDateWithoutTime, MISSING_TIME_MSG } from '../src/lib/ctis/ctisTimes.js'
import { DEFAULT_MEAL_TIMES, defaultTimeSettings } from '../src/config/ctisRules.js'
import { toTemplateCtisColumns } from '../src/lib/templateFromEvent.js'
import { buildCopiedCtisSettings } from '../src/lib/eventCopyHelpers.js'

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

const event = { event_id: 'e1', name: '116年臘八', date_start: '2027-01-15', date_end: '2027-01-16', needs_mountain_approval: true }
const fields = [{ field_key: 'identity', field_label: '身分別', field_type: 'radio', options: ['學員', '義工', '法師'] }]

// ── 早齋預設時間 ─────────────────────────────────────────────
test('早齋預設 06:00，午齋 11:30、藥石 17:30 不變', () => {
  assert.deepEqual(DEFAULT_MEAL_TIMES, { breakfast: '06:00', lunch: '11:30', dinner: '17:30' })
  assert.equal(defaultTimeSettings().meals.breakfast, '06:00')
  assert.equal(withDefaultTimeSettings({}).meals.breakfast, '06:00')
  assert.equal(withDefaultTimeSettings({ meals: { breakfast: '06:30' } }).meals.breakfast, '06:30', '已存的時間不被蓋掉')
})

// ── 學編輸入 ─────────────────────────────────────────────────
test('學編輸入：全形轉半形、去頭尾空白、轉大寫', () => {
  assert.equal(toHalfWidth('Ａ１２３'), 'A123')
  assert.deepEqual(normalizeCtisIdInput('  ａ１２３４５６７８　'), { value: 'A12345678', error: null })
  assert.deepEqual(normalizeCtisIdInput('a12345678'), { value: 'A12345678', error: null })
})
test('學編輸入：含中文、中間有空白、空白 → 擋下', () => {
  assert.match(normalizeCtisIdInput('A123王').error, /中文/)
  assert.match(normalizeCtisIdInput('A123 456').error, /空白/)
  assert.match(normalizeCtisIdInput('A123　456').error, /空白/)
  assert.match(normalizeCtisIdInput('   ').error, /請填入/)
  assert.match(normalizeCtisIdInput('A12#45').error, /英文字母和數字/)
})
test('姓名比對忽略空白', () => {
  assert.equal(namesDiffer('王 小明', '王小明'), false)
  assert.equal(namesDiffer('王小明', '王曉明'), true)
})

// ── 紅黃原因白話 ─────────────────────────────────────────────
test('紅格原因：條件必填寫成「身分別是義工，護持起日必填」', () => {
  const col = { header: '護持起日', rule: parseNoteRule('身分別1為義工時必填，日期格式 YYYY-MM-DD') }
  assert.deepEqual(cellReasonTexts({ reasons: [RED.REQUIRED_IF] }, col), ['身分別是義工，護持起日必填'])
  assert.deepEqual(cellReasonTexts({ reasons: [RED.DATE] }, col), ['護持起日要填日期，格式像 2027-01-15'])
})
test('紅格原因：允許清單列出選項；黃格原因照原文', () => {
  const col = { header: '身分別1', rule: parseNoteRule('必填；法師/信眾/義工') }
  assert.deepEqual(cellReasonTexts({ reasons: [RED.ALLOWED] }, col), ['身分別1只能填：法師、信眾、義工'])
  assert.deepEqual(cellReasonTexts({ reasons: ['姓名由系統拆開，請確認'] }, col), ['姓名由系統拆開，請確認'])
  assert.deepEqual(cellReasonTexts({ reasons: [] }, col), [])
})

// ── 預覽組表＋統計＋手改格 ───────────────────────────────────
const columns = [
  { header: 'No', rule: parseNoteRule(''), mapping: { kind: 'student', source: 'seq' } },
  { header: '學員編號', rule: parseNoteRule('必填'), mapping: { kind: 'student', source: 'student_id' } },
  { header: '姓名', rule: parseNoteRule('必填'), mapping: { kind: 'student', source: 'name' } },
  { header: '身分別1', rule: parseNoteRule('必填；法師/信眾/義工'), mapping: { kind: 'field', fieldKey: 'identity', optionMap: { 學員: '信眾', 義工: '義工', 法師: '法師' } } },
  { header: '01/15(五)早齋', rule: parseNoteRule('需填1'), mapping: { kind: 'manual' } },
  { header: '01/16(六)早齋', rule: parseNoteRule('需填1'), mapping: { kind: 'manual' } },
]
const regs = [
  { registration_id: 'r1', student_id: '105018706', answers: { identity: '學員' }, students: { name: '王小明', phone: '0911' }, approval_status: 'registered' },
  { registration_id: 'r2', student_id: null, host_student_id: '105018706', answers: { guest_name: '王大華', guest_phone: '0922', identity: '學員' }, approval_status: 'registered' },
  { registration_id: 'r3', student_id: 'A0001', answers: { identity: '其他' }, students: { name: '李四', ctis_student_id: null }, approval_status: 'approved' },
  { registration_id: 'r4', student_id: '105000001', answers: { identity: '義工' }, students: { name: '陳五', ctis_student_id: null }, approval_status: null },
  { registration_id: 'r5', student_id: '105000002', answers: { identity: '學員' }, students: { name: '林六' }, approval_status: 'ctis_registered' },
]
const overrides = [
  { registration_id: 'r1', norm_header: overrideKey(columns[4]), value: '1', updated_at: '2026-12-08T00:00:00Z' },
]
const built = buildCtisRows({ event, columns, registrations: regs, fields, overrides })
const { rows: vRows } = validateCtisRows(built.columns, built.exportable)

test('手改格的鍵：含日期前綴，多日活動兩欄「早齋」各自存、不互相蓋掉', () => {
  assert.equal(overrideKey({ header: '01/15(五)早齋' }), '01/15(五)早齋')
  assert.equal(overrideKey({ header: ' 學員 編號 ' }), '學員編號')
  const r1 = built.exportable.find(r => r.regId === 'r1')
  assert.equal(r1.cells[4].value, '1')
  assert.equal(r1.cells[4].source, 'override')
  assert.equal(r1.cells[5].value, '')
  assert.notEqual(r1.cells[5].source, 'override')
})
test('手改值跟系統值一樣就清除', () => {
  assert.equal(overrideAction('1', '1'), 'clear')
  assert.equal(overrideAction('', '1'), 'save')
})
test('統計列：可匯出、紅格、黃格、需手動報名', () => {
  const s = previewSummary(vRows, built.manual)
  assert.equal(s.exportable, 3) // r1、r4、r5
  assert.equal(s.manual, 2)     // 親友 r2、A 開頭 r3
  assert.equal(s.yellow, 0)
  assert.equal(s.red, 0)
  const bad = previewSummary([{ cells: [{ level: 'red' }, { level: 'yellow' }, { level: null }] }], [])
  assert.deepEqual(bad, { exportable: 1, red: 1, yellow: 1, manual: 0 })
})
test('只看有問題的列', () => {
  const rows = [{ regId: 'a', level: null }, { regId: 'b', level: 'red' }, { regId: 'c', level: 'yellow' }]
  assert.deepEqual(filterProblemRows(rows, true).map(r => r.regId), ['b', 'c'])
  assert.equal(filterProblemRows(rows, false).length, 3)
})

// ── 需手動報名 ───────────────────────────────────────────────
test('需手動報名：原因、代報者（從本活動報名找姓名）、複製清單一人一行', () => {
  const guest = built.manual.find(r => r.regId === 'r2')
  const aStu = built.manual.find(r => r.regId === 'r3')
  assert.equal(manualReason(guest), '親友，還沒有 CTIS 學編')
  assert.match(manualReason(aStu), /A 開頭學員/)
  assert.equal(hostLabel(guest, regs), '王小明')
  assert.equal(hostLabel(aStu, regs), '')
  assert.equal(hostLabel({ ...guest, hostName: '王小明（代報）' }, regs), '王小明（代報）')
  assert.equal(hostLabel({ ...guest, hostStudentId: '999' }, regs), '999')
  const text = manualListText([guest, aStu], regs)
  assert.deepEqual(text.split('\n'), [
    '王大華　0922　代報：王小明　親友，還沒有 CTIS 學編',
    '李四　（沒有電話）　A 開頭學員（非在籍），還沒有 CTIS 學編',
  ])
})
test('親友填學編：同一學編在本活動已有自己的報名 → 擋下', () => {
  assert.equal(guestCtisIdConflict('105018706', regs, 'r2')?.registration_id, 'r1')
  const withCtis = [...regs, { registration_id: 'r6', student_id: 'A0002', students: { ctis_student_id: 'A77777777' } }]
  assert.equal(guestCtisIdConflict('a77777777', withCtis, 'r2')?.registration_id, 'r6')
  assert.equal(guestCtisIdConflict('A99999999', regs, 'r2'), null)
  assert.equal(guestCtisIdConflict('', regs, 'r2'), null)
})

// ── 匯出後標 CTIS已報名 ─────────────────────────────────────
test('匯出後只標狀態還是「已報名」（或沒填）的人；已核准、未核准、已是 CTIS已報名 不動', () => {
  const rows = [
    { regId: 'a', registration: { approval_status: 'registered' } },
    { regId: 'b', registration: { approval_status: null } },
    { regId: 'c', registration: { approval_status: 'approved' } },
    { regId: 'd', registration: { approval_status: 'rejected' } },
    { regId: 'e', registration: { approval_status: 'ctis_registered' } },
  ]
  assert.deepEqual(regIdsToMarkCtisRegistered(rows), ['a', 'b'])
  assert.deepEqual(regIdsToMarkCtisRegistered(vRows), ['r1', 'r4'])
})

// ── 欄位對應：已手動調整小標、有回答就填 1 ──────────────────
test('sameMapping：不管屬性順序、undefined 當作沒有', () => {
  assert.equal(sameMapping({ kind: 'calc', calc: 'meal', meal: 'lunch' }, { meal: 'lunch', calc: 'meal', kind: 'calc' }), true)
  assert.equal(sameMapping({ kind: 'manual', fixed: undefined }, { kind: 'manual' }), true)
  assert.equal(sameMapping({ kind: 'field', fieldKey: 'a', optionMap: { x: '1' } }, { kind: 'field', fieldKey: 'a', optionMap: { x: '2' } }), false)
})
test('withEditedFlag：改得跟建議不同 → 已手動調整；改回跟建議一樣 → 恢復原本來源', () => {
  const ctx = { memory: [], fields, event }
  const col = { header: '01/15(五)午齋', rule: parseNoteRule('需填1'), mapping: { kind: 'calc', calc: 'meal', meal: 'lunch' }, suggestSource: 'rule' }
  const edited = withEditedFlag(col, { kind: 'manual' }, ctx)
  assert.equal(edited.edited, true)
  assert.deepEqual(edited.mapping, { kind: 'manual' })
  const back = withEditedFlag(edited, { meal: 'lunch', kind: 'calc', calc: 'meal' }, ctx)
  assert.equal(back.edited, false)
  assert.equal(back.suggestSource, 'rule')
  const memCtx = { memory: [{ norm_header: '欲同寮者', mapping: { kind: 'blank' } }], fields, event }
  assert.equal(suggestMapping({ header: '欲同寮者' }, memCtx).source, 'memory')
  const memBack = withEditedFlag({ header: '欲同寮者', mapping: { kind: 'manual' }, edited: true }, { kind: 'blank' }, memCtx)
  assert.deepEqual([memBack.edited, memBack.suggestSource], [false, 'memory'])
})
test('「有回答就填 1」只給「需填1」的欄；其他欄舊設定勾著就自動取消', () => {
  const one = { header: '繞塔', rule: parseNoteRule('需填1'), mapping: { kind: 'field', fieldKey: 'x', oneIfAnswered: true } }
  const text = { header: '欲同寮者', rule: parseNoteRule(''), mapping: { kind: 'field', fieldKey: 'y', oneIfAnswered: true } }
  assert.equal(allowsOneIfAnswered(one), true)
  assert.equal(allowsOneIfAnswered(text), false)
  const out = dropInvalidOneIfAnswered([one, text, { header: '姓名', mapping: { kind: 'student', source: 'name' } }])
  assert.equal(out[0], one, '需填1 的欄不動')
  assert.deepEqual(out[1].mapping, { kind: 'field', fieldKey: 'y' })
  assert.deepEqual(out[2].mapping, { kind: 'student', source: 'name' })
  assert.equal(text.mapping.oneIfAnswered, true, '不改到原本的物件')
})

// ── 範本 ─────────────────────────────────────────────────────
test('另存範本：有 CTIS 設定才存 columns（不存時間設定）', () => {
  const settings = { columns, time_settings: { meals: {} }, include_rejected: true }
  const out = toTemplateCtisColumns(settings)
  assert.equal(out.length, columns.length)
  assert.deepEqual(out[1], columns[1])
  assert.equal(toTemplateCtisColumns({ columns: [] }), undefined)
  assert.equal(toTemplateCtisColumns(null), undefined)
})

// ── 搭車資訊專用格式（116 年臘八模板第 8 列原文）────────────────
const RIDE_INFO_NOTE = '可接受格式: 去程/回程、僅去:去/、僅回:/回'
test('搭車資訊說明 → 專用格式 ride_info，不當成「去程／回程」選項', () => {
  const r = parseNoteRule(RIDE_INFO_NOTE)
  assert.equal(r.format, 'ride_info')
  assert.deepEqual(r.allowed, [])
  const withCond = parseNoteRule('搭車為1時必填；' + RIDE_INFO_NOTE)
  assert.equal(withCond.format, 'ride_info')
  assert.deepEqual(withCond.allowed, [])
  assert.deepEqual(withCond.requiredIf, { header: '搭車', value: '1' })
  assert.deepEqual(parseNoteRule('必填；法師/信眾/義工').allowed, ['法師', '信眾', '義工'], '一般選項不受影響')
})
test('搭車資訊格式：來回、僅去、僅回、大車小車都通過', () => {
  const rule = parseNoteRule(RIDE_INFO_NOTE)
  for (const v of ['2026-12-12大車/2026-12-12大車', '2026-12-12小車/2026-12-13大車', '2026-12-12大車/', '/2026-12-12小車']) {
    assert.equal(validateCell(v, rule), null, v)
  }
})
test('搭車資訊格式錯 → 紅（兩邊都空、沒有斜線、字不對、日期不存在、多一個斜線）', () => {
  const rule = parseNoteRule(RIDE_INFO_NOTE)
  for (const v of ['/', '2026-12-12大車', '去程/回程', '2026-12-12/2026-12-12', '2026/12/12大車/', '2026-02-30大車/', '2026-12-12大車/2026-12-12小車/']) {
    assert.equal(validateCell(v, rule), RED.RIDE_INFO, v)
  }
  assert.equal(isValidRideInfo(''), false)
  assert.match(cellReasonTexts({ reasons: [RED.RIDE_INFO] }, { header: '搭車資訊', rule })[0], /2027-01-15大車\/2027-01-15小車/)
})

// ── 有日期沒有時間 → 時間格標黃 ───────────────────────────────
test('hasDateWithoutTime：出發／抵寺／離寺／護持的時間欄，日期有值時間空白才算', () => {
  const t = { arrive_date: '2027-01-15', arrive_time: '', leave_date: '2027-01-15', leave_time: '17:00', depart_date: '', depart_time: '', serve_start_date: '2027-01-15', serve_start_time: '', serve_end_date: '', serve_end_time: '' }
  assert.equal(hasDateWithoutTime('arrive_time', t), true)
  assert.equal(hasDateWithoutTime('serve_start_time', t), true)
  assert.equal(hasDateWithoutTime('leave_time', t), false)
  assert.equal(hasDateWithoutTime('depart_time', t), false)
  assert.equal(hasDateWithoutTime('arrive_date', t), false, '日期欄本身不標')
  assert.equal(hasDateWithoutTime('meal', t), false)
})
test('預覽：預設時間空白 → 抵寺時／護持起時標黃，原因白話；日期欄不標', () => {
  const cols = [
    { header: '學員編號', rule: parseNoteRule('必填'), mapping: { kind: 'student', source: 'student_id' } },
    { header: '抵寺日', rule: parseNoteRule('日期格式 YYYY-MM-DD'), mapping: { kind: 'calc', calc: 'arrive_date' } },
    { header: '抵寺時', rule: parseNoteRule('時間格式 HH:MM'), mapping: { kind: 'calc', calc: 'arrive_time' } },
    { header: '護持起時', rule: parseNoteRule(''), mapping: { kind: 'calc', calc: 'serve_start_time' } },
    { header: '離寺時', rule: parseNoteRule(''), mapping: { kind: 'calc', calc: 'leave_time' } },
    { header: '身分別1', rule: parseNoteRule(''), mapping: { kind: 'field', fieldKey: 'identity', optionMap: { 學員: '信眾', 義工: '義工' } } },
  ]
  const ts = { default: { arrive_date: '2027-01-15', arrive_time: '', leave_date: '2027-01-15', leave_time: '17:00' } }
  const b = buildCtisRows({ event, columns: cols, registrations: [regs[3]], fields, timeSettings: ts })
  const { rows } = validateCtisRows(b.columns, b.exportable)
  const c = rows[0].cells
  assert.equal(c[1].level, null)
  assert.deepEqual([c[2].level, c[2].reasons], ['yellow', [YELLOW.NO_TIME]])
  assert.equal(c[3].level, 'yellow')
  assert.equal(c[4].level, null)
  assert.equal(YELLOW.NO_TIME, '有日期沒有時間，請到② 活動時間設定填精舍車或其他人的預設時間')
})
test('② 活動時間設定：精舍車或其他人預設有空白 → 列出空白項目', () => {
  const full = {
    shuttle: { depart_date: '2027-01-15', depart_time: '05:00', arrive_date: '2027-01-15', arrive_time: '07:30', leave_date: '2027-01-15', leave_time: '18:00' },
    default: { arrive_date: '2027-01-15', arrive_time: '08:00', leave_date: '2027-01-15', leave_time: '17:00' },
  }
  assert.deepEqual(missingTimeSettings(full), [])
  const partial = { ...full, shuttle: { ...full.shuttle, depart_time: '' }, default: { ...full.default, leave_time: '' } }
  assert.deepEqual(missingTimeSettings(partial), ['精舍車出發時間', '其他人離寺時間'])
  assert.equal(missingTimeSettings({}).length, 10)
  assert.match(MISSING_TIME_MSG, /② 活動時間設定/)
})

// ── 舊活動存的檢查規則重新解析 ───────────────────────────────
const OLD_RIDE_COL = {
  header: '搭車資訊', note: RIDE_INFO_NOTE,
  rule: { required: false, allowed: ['去程', '回程'], format: 'text', requiredIf: null },
  mapping: { kind: 'calc', calc: 'ride_info' },
}
test('舊規則 allowed 去程／回程：沒重新解析會標紅，重新解析後「2026-12-12大車/2026-12-12大車」不標紅', () => {
  const v = '2026-12-12大車/2026-12-12大車'
  assert.equal(validateCell(v, OLD_RIDE_COL.rule), RED.ALLOWED, '確認舊規則真的會標紅')
  const [fresh] = refreshColumnRules([OLD_RIDE_COL])
  assert.equal(fresh.rule.format, 'ride_info')
  assert.deepEqual(fresh.rule.allowed, [])
  assert.equal(validateCell(v, fresh.rule), null)
  assert.deepEqual(fresh.mapping, OLD_RIDE_COL.mapping, '其他內容不動')
  assert.deepEqual(OLD_RIDE_COL.rule.allowed, ['去程', '回程'], '不改到傳入的物件')
  const { rows } = validateCtisRows([{ ...fresh, norm: '搭車資訊' }], [{ cells: [{ value: v, flags: [] }] }])
  assert.equal(rows[0].cells[0].level, null)
})
test('重新解析：沒有說明的欄保留原 rule；不是陣列原樣回傳', () => {
  const keep = { header: 'X', note: '', rule: { required: true, allowed: [], format: 'text', requiredIf: null } }
  const noNote = { header: 'Y', rule: { required: false, allowed: ['甲', '乙'], format: 'text', requiredIf: null } }
  const out = refreshColumnRules([keep, noNote])
  assert.equal(out[0], keep)
  assert.equal(out[1], noNote)
  assert.equal(refreshColumnRules(null), null)
})
test('複製新年度：CTIS 欄位的檢查規則也重新解析', () => {
  const row = buildCopiedCtisSettings({ columns: [OLD_RIDE_COL], time_settings: {} }, 'new-id', 365)
  assert.equal(row.columns[0].rule.format, 'ride_info')
  assert.deepEqual(row.columns[0].rule.allowed, [])
})

console.log(`\nCTIS 匯出第 3 批：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
