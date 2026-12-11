// 職責：登入後首頁導向（src/lib/adminHome.js）的單元測試
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import { adminHomePath } from '../src/lib/adminHome.js'

let pass = 0, fail = 0
function test(name, fn) {
  try { fn(); pass++; console.log('✅ ' + name) }
  catch (e) { fail++; console.log('❌ ' + name); console.log('   ' + e.message) }
}

test('adminHomePath：師父（isAdmin=true）→ 推動看板', () => {
  assert.equal(adminHomePath(true), '/admin/dashboard')
})
test('adminHomePath：義工（isAdmin=false）→ 活動管理', () => {
  assert.equal(adminHomePath(false), '/admin/events')
})
test('adminHomePath：角色缺漏（undefined）→ 視為義工，進活動管理', () => {
  assert.equal(adminHomePath(undefined), '/admin/events')
})

console.log(`\nadminHome：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
