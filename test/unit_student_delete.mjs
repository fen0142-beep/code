// 職責：「刪除學員」判斷與說明文字（src/lib/studentDeleteHelpers.js）的單元測試（純函式，不連線 Supabase）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import { describeDeleteBlockers, deleteFailedText, DELETE_CHECK_FAILED_TEXT } from '../src/lib/studentDeleteHelpers.js'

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

test('三項都是 0 → 可以刪除', () => {
  assert.deepEqual(describeDeleteBlockers({ registrations: 0, hosted: 0, donors: 0, error: null }), { canDelete: true, message: null })
})
test('只有報名紀錄 → 不可刪，只列報名', () => {
  assert.deepEqual(describeDeleteBlockers({ registrations: 3, hosted: 0, donors: 0, error: null }), {
    canDelete: false,
    message: '此學員有 3 筆報名紀錄，無法刪除；不再參加請改用「標記未在籍」。',
  })
})
test('三項都有 → 依序列出', () => {
  assert.equal(
    describeDeleteBlockers({ registrations: 3, hosted: 1, donors: 2, error: null }).message,
    '此學員有 3 筆報名紀錄、替親友代報 1 筆、是 2 場活動的功德主，無法刪除；不再參加請改用「標記未在籍」。'
  )
})
test('只有功德主 → 不可刪', () => {
  const r = describeDeleteBlockers({ registrations: 0, hosted: 0, donors: 1, error: null })
  assert.equal(r.canDelete, false)
  assert.equal(r.message, '此學員是 1 場活動的功德主，無法刪除；不再參加請改用「標記未在籍」。')
})
test('查詢錯誤 → 不可刪，顯示稍後再試', () => {
  assert.deepEqual(describeDeleteBlockers({ registrations: null, hosted: null, donors: null, error: 'boom' }), {
    canDelete: false, message: DELETE_CHECK_FAILED_TEXT,
  })
  assert.equal(describeDeleteBlockers(null).canDelete, false)
})
test('刪除失敗訊息不顯示資料庫原文', () => {
  const msg = deleteFailedText('update or delete on table "students" violates foreign key constraint')
  assert.ok(!msg.includes('students'))
  assert.ok(deleteFailedText('HAS_RECORDS').includes('無法刪除'))
})

console.log('')
console.log('=== 刪除學員：' + pass + ' 過、' + fail + ' 沒過 ===')
if (fail > 0) process.exitCode = 1
