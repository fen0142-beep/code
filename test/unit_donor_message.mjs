// 職責：功德主 LINE 個人通知組字（src/lib/donors/donorMessage.js，由 donorNotify.js 轉出）的單元測試（不連線 Supabase）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import { buildDonorMessage, buildExtraFieldLines } from '../src/lib/donors/donorMessage.js'

let pass = 0, fail = 0
function test(name, fn) {
  try { fn(); pass++; console.log('✅ ' + name) }
  catch (e) { fail++; console.log('❌ ' + name); console.log('   ' + e.message) }
}

// 改版前 buildDonorMessage 的實際輸出（用舊版程式跑出來寫死），不帶 extraFields 時必須逐字相同
const LEGACY = [
  [{ eventName: '回山', eventDateLabel: '2026-12-20', donorName: '王小明', carName: '1 號車', photoWave: '第 2 波', lunchTable: '5', note: '帶海青' },
    '【回山通知】2026-12-20 回山\n王小明 您好\n\n🚌 車次：1 號車\n📷 合影波次：第 2 波\n🍱 午齋桌次：5\n\n【重要備註】\n帶海青'],
  [{ eventName: '回山', eventDateLabel: '', donorName: '李大華' },
    '【回山通知】回山\n李大華 您好'],
  [{ eventName: '祖忌法會', eventDateLabel: '2026-12-20 ～ 2026-12-21', donorName: '陳師兄', carName: '1 號車、3 號車', note: '  ' },
    '【祖忌法會通知】2026-12-20 ～ 2026-12-21 祖忌法會\n陳師兄 您好\n\n🚌 車次：1 號車、3 號車'],
  [{ eventName: '回山', eventDateLabel: '2026-12-20', donorName: '林', photoWave: 'A', note: '第一行\n第二行' },
    '【回山通知】2026-12-20 回山\n林 您好\n\n📷 合影波次：A\n\n【重要備註】\n第一行\n第二行'],
]
LEGACY.forEach(([input, expected], i) => {
  test(`回歸：不帶 extraFields 與改版前逐字相同（第 ${i + 1} 組）`, () => {
    assert.equal(buildDonorMessage(input), expected)
  })
})
test('回歸：extraFields 為空陣列時與不帶相同', () => {
  const [input, expected] = LEGACY[0]
  assert.equal(buildDonorMessage({ ...input, extraFields: [] }), expected)
})

test('順序：車次 → 合影 → 桌次 → 自訂欄位 → 備註', () => {
  const msg = buildDonorMessage({
    eventName: '回山', eventDateLabel: '2026-12-20', donorName: '王小明',
    carName: '1 號車', photoWave: '第 2 波', lunchTable: '5', note: '帶海青',
    extraFields: [{ label: '座位區', value: 'A 區' }, { label: '接待人員', value: '陳師兄' }],
  })
  assert.equal(msg,
    '【回山通知】2026-12-20 回山\n王小明 您好\n\n🚌 車次：1 號車\n📷 合影波次：第 2 波\n🍱 午齋桌次：5\n座位區：A 區\n接待人員：陳師兄\n\n【重要備註】\n帶海青')
})
test('自訂欄位：只有自訂欄位、沒有車次合影桌次時也會成段', () => {
  const msg = buildDonorMessage({ eventName: '回山', eventDateLabel: '', donorName: '林', extraFields: [{ label: '座位區', value: 'B' }] })
  assert.equal(msg, '【回山通知】回山\n林 您好\n\n座位區：B')
})
test('自訂欄位：空字串、只有空白、null → 整行省略', () => {
  const msg = buildDonorMessage({
    eventName: '回山', eventDateLabel: '', donorName: '林',
    extraFields: [{ label: '甲', value: '' }, { label: '乙', value: '   ' }, { label: '丙', value: null }, { label: '丁', value: ' x ' }],
  })
  assert.equal(msg, '【回山通知】回山\n林 您好\n\n丁：x')
})

const FIELDS = [
  { field_key: 'photo_wave', field_label: '合影波次' },
  { field_key: '座位區', field_label: '座位區' },
  { field_key: 'donor_note', field_label: '備註' },
  { field_key: '接待人員', field_label: '接待人員' },
]
test('buildExtraFieldLines：依欄位順序、排除 photo_wave／donor_note', () => {
  const r = buildExtraFieldLines(FIELDS, { photo_wave: '1', 座位區: 'A', donor_note: '記得', 接待人員: '陳' })
  assert.deepEqual(r, [{ label: '座位區', value: 'A' }, { label: '接待人員', value: '陳' }])
})
test('buildExtraFieldLines：空值（含只有空白、沒填）略過', () => {
  const r = buildExtraFieldLines(FIELDS, { 座位區: '  ', 接待人員: '' })
  assert.deepEqual(r, [])
  assert.deepEqual(buildExtraFieldLines(FIELDS, undefined), [])
  assert.deepEqual(buildExtraFieldLines(undefined, { a: 1 }), [])
})
test('buildExtraFieldLines：欄位改名後訊息用新名稱（代號不變）', () => {
  const renamed = [{ field_key: '座位區', field_label: '座位' }]
  assert.deepEqual(buildExtraFieldLines(renamed, { 座位區: 'A' }), [{ label: '座位', value: 'A' }])
})
test('系統欄位改名：合影波次改名後內容仍由 photo_wave 帶出、不重複列進自訂欄位', () => {
  const fields = [{ field_key: 'photo_wave', field_label: '拍照梯次' }, { field_key: 'x', field_label: '座位區' }]
  const answers = { photo_wave: '第 3 波', x: 'C' }
  const msg = buildDonorMessage({
    eventName: '回山', eventDateLabel: '', donorName: '林',
    photoWave: answers.photo_wave, extraFields: buildExtraFieldLines(fields, answers),
  })
  assert.equal(msg, '【回山通知】回山\n林 您好\n\n📷 合影波次：第 3 波\n座位區：C')
})

console.log(`\n功德主訊息組字：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
