// 職責：功德主頁面模式判斷與勾選框互斥（src/lib/donors/donorPageMode.js）的單元測試（不連線 Supabase）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import { getDonorPageMode, normalizeDonorFlags, donorFlagClearedNote } from '../src/lib/donors/donorPageMode.js'

let pass = 0, fail = 0
function test(name, fn) {
  try { fn(); pass++; console.log('✅ ' + name) }
  catch (e) { fail++; console.log('❌ ' + name); console.log('   ' + e.message) }
}

test('getDonorPageMode：精舍活動＋法會 → temple', () => {
  assert.equal(getDonorPageMode({ event_type: 'temple', is_dharma: true, has_donor_notify: false }), 'temple')
})
test('getDonorPageMode：外出活動＋功德主通知 → mountain', () => {
  assert.equal(getDonorPageMode({ event_type: 'mountain', is_dharma: false, has_donor_notify: true }), 'mountain')
})
test('getDonorPageMode：都沒勾 → null', () => {
  assert.equal(getDonorPageMode({ event_type: 'temple', is_dharma: false, has_donor_notify: false }), null)
  assert.equal(getDonorPageMode({ event_type: 'mountain', is_dharma: false, has_donor_notify: false }), null)
})
test('getDonorPageMode：event 為空 → null', () => {
  assert.equal(getDonorPageMode(null), null)
  assert.equal(getDonorPageMode(undefined), null)
})
test('getDonorPageMode：精舍活動只勾功德主通知 → null（不算回山）', () => {
  assert.equal(getDonorPageMode({ event_type: 'temple', is_dharma: false, has_donor_notify: true }), null)
})
test('getDonorPageMode：外出活動只勾法會 → null（不算精舍法會）', () => {
  assert.equal(getDonorPageMode({ event_type: 'mountain', is_dharma: true, has_donor_notify: false }), null)
})
test('normalizeDonorFlags：精舍活動清掉功德主通知、保留法會', () => {
  const r = normalizeDonorFlags({ event_type: 'temple', is_dharma: true, has_donor_notify: true, name: 'x' })
  assert.deepEqual(r, { event_type: 'temple', is_dharma: true, has_donor_notify: false, name: 'x' })
})
test('normalizeDonorFlags：外出活動清掉法會、保留功德主通知', () => {
  const r = normalizeDonorFlags({ event_type: 'mountain', is_dharma: true, has_donor_notify: true })
  assert.deepEqual(r, { event_type: 'mountain', is_dharma: false, has_donor_notify: true })
})
test('normalizeDonorFlags：回傳新物件、不改原物件', () => {
  const src = { event_type: 'temple', is_dharma: false, has_donor_notify: true }
  const r = normalizeDonorFlags(src)
  assert.notEqual(r, src)
  assert.equal(src.has_donor_notify, true)
})
test('donorFlagClearedNote：有被取消才提醒，沒變不提醒', () => {
  assert.match(donorFlagClearedNote({ has_donor_notify: true }, { has_donor_notify: false }), /功德主通知/)
  assert.match(donorFlagClearedNote({ is_dharma: true }, { is_dharma: false }), /精舍法會/)
  assert.equal(donorFlagClearedNote({ is_dharma: false, has_donor_notify: false }, { is_dharma: false, has_donor_notify: false }), '')
})

console.log(`\n功德主頁面模式：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
