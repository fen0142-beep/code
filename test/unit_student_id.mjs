// 職責：學員編號純函式（src/lib/studentIdHelpers.js）的單元測試：民國年、非在籍學員自動編號、輸入值正規化
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import { rocYearTaipei, nextSelfId, normalizeStudentId, normalizeScanInput } from '../src/lib/studentIdHelpers.js'
import { SELF_ID_PREFIX } from '../src/config/studentId.js'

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

test('設定檔預設前綴是 A', () => {
  assert.equal(SELF_ID_PREFIX, 'A')
})

test('rocYearTaipei：2026 年 → 民國 115', () => {
  assert.equal(rocYearTaipei(new Date('2026-06-01T00:00:00Z')), 115)
})
test('rocYearTaipei：UTC 12/31 16:30 已是台北 1/1 → 民國 116', () => {
  assert.equal(rocYearTaipei(new Date('2026-12-31T16:30:00Z')), 116)
})
test('rocYearTaipei：UTC 12/31 15:59 仍是台北 12/31 23:59 → 民國 115', () => {
  assert.equal(rocYearTaipei(new Date('2026-12-31T15:59:00Z')), 115)
})

test('nextSelfId：沒有任何舊號 → A115001', () => {
  assert.equal(nextSelfId([], 'A', 115), 'A115001')
  assert.equal(nextSelfId(null, 'A', 115), 'A115001')
})
test('nextSelfId：有 A115006 → A115007', () => {
  assert.equal(nextSelfId(['A115001', 'A115006', 'A115003'], 'A', 115), 'A115007')
})
test('nextSelfId：夾雜山上編號與其他前綴／其他年（B115003、A114999）不影響', () => {
  assert.equal(nextSelfId(['115005662', 'B115003', 'A114999', 'A115002', 'A115X01', 'a115009'], 'A', 115), 'A115003')
})
test('nextSelfId：跨年從 001 重新開始', () => {
  assert.equal(nextSelfId(['A115120'], 'A', 116), 'A116001')
})
test('nextSelfId：999 之後 → A1151000（自動變 4 碼，不報錯）', () => {
  assert.equal(nextSelfId(['A115999'], 'A', 115), 'A1151000')
  assert.equal(nextSelfId(['A115999', 'A1151000'], 'A', 115), 'A1151001')
})
test('nextSelfId：分院改用 B 前綴', () => {
  assert.equal(nextSelfId(['A115006', 'B115002'], 'B', 115), 'B115003')
})

test('normalizeStudentId：前後空白＋小寫 → A115001', () => {
  assert.equal(normalizeStudentId(' a115001 '), 'A115001')
})
test('normalizeStudentId：全形英數 → 半形', () => {
  assert.equal(normalizeStudentId('Ａ１１５００１'), 'A115001')
})
test('normalizeStudentId：去掉連字號等符號 → 115005662', () => {
  assert.equal(normalizeStudentId('115-005-662'), '115005662')
})
test('normalizeStudentId：空值 → 空字串', () => {
  assert.equal(normalizeStudentId(null), '')
  assert.equal(normalizeStudentId('   '), '')
})

test('normalizeScanInput：報名 QR 的 UUID 原樣保留（不去連字號）', () => {
  const id = '3F2504E0-4F89-11D3-9A0C-0305E82C3301'
  assert.equal(normalizeScanInput(' ' + id + ' '), id.toLowerCase())
})
test('normalizeScanInput：學員編號照 normalizeStudentId', () => {
  assert.equal(normalizeScanInput(' a115001'), 'A115001')
  assert.equal(normalizeScanInput('１１５００５６６２'), '115005662')
})

console.log('')
console.log('=== 學員編號：' + pass + ' 過、' + fail + ' 沒過 ===')
if (fail > 0) process.exitCode = 1
