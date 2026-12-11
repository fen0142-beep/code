// 職責：後台推動看板活動選單分組（src/lib/dashboard/eventMenu.js）的單元測試
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import { buildEventMenu, needsShowOlder, defaultEventId } from '../src/lib/dashboard/eventMenu.js'

let pass = 0, fail = 0
function test(name, fn) {
  try { fn(); pass++; console.log('✅ ' + name) }
  catch (e) { fail++; console.log('❌ ' + name); console.log('   ' + e.message) }
}

// getAllEvents 的順序：日期新到舊（日期未定在最後）
const ev = [
  { event_id: 'y117', name: '後年', date_start: '2028-03-01', status: 'draft' },
  { event_id: 'y116', name: '明年', date_start: '2027-04-01', status: 'draft' },
  { event_id: 'y115b', name: '今年下半', date_start: '2026-10-01', status: 'active' },
  { event_id: 'y115a', name: '今年上半', date_start: '2026-03-01', status: 'closed' },
  { event_id: 'y114', name: '去年', date_start: '2025-05-01', status: 'closed' },
  { event_id: 'arch', name: '封存的', date_start: '2026-02-01', status: 'closed', archived_at: '2026-06-01' },
  { event_id: 'rec', name: '定期共修', date_start: '2026-12-01', status: 'active', is_recurring: true },
  { event_id: 'nod', name: '未定', date_start: null, status: 'draft' },
]
const TODAY = '2026-12-09' // 民國 115 年
const shape = m => m.groups.map(g => `${g.label}:${g.events.map(e => e.event_id).join(',')}`)

test('收起時：後年、明年、今年、日期未定；去年與已封存收起來', () => {
  const m = buildEventMenu(ev, { today: TODAY })
  assert.deepEqual(shape(m), ['117 年:y117', '116 年:y116', '115 年:y115b,y115a', '日期未定:nod'])
  assert.equal(m.hiddenCount, 2)
})
test('展開時：加上去年（在年份裡依新到舊），已封存在最後一組', () => {
  const m = buildEventMenu(ev, { today: TODAY, showOlder: true })
  assert.deepEqual(shape(m), ['117 年:y117', '116 年:y116', '115 年:y115b,y115a', '114 年:y114', '日期未定:nod', '已封存:arch'])
  assert.equal(m.hiddenCount, 0)
})
test('定期活動不列（不論展開與否）', () => {
  for (const showOlder of [false, true]) {
    const ids = buildEventMenu(ev, { today: TODAY, showOlder }).groups.flatMap(g => g.events.map(e => e.event_id))
    assert.ok(!ids.includes('rec'))
  }
})
test('已封存的日期未定活動也收在「已封存」，不在日期未定', () => {
  const m = buildEventMenu([{ event_id: 'a', date_start: null, archived_at: 'x' }], { today: TODAY })
  assert.equal(m.groups.length, 0)
  assert.equal(m.hiddenCount, 1)
})
test('跨年：今天是 116/01/01（台灣時間）→ 115 年收起來', () => {
  const m = buildEventMenu(ev, { today: '2027-01-01' })
  assert.deepEqual(shape(m), ['117 年:y117', '116 年:y116', '日期未定:nod'])
  assert.equal(m.hiddenCount, 4)
})
test('今天用台灣時區：UTC 2026-12-31 16:00 已經是台灣 116 年 1 月 1 日', () => {
  const m = buildEventMenu(ev, { today: new Date('2026-12-31T16:00:00Z') })
  assert.equal(m.groups[2].label, '日期未定')
  assert.equal(m.hiddenCount, 4)
})
test('hiddenCount＝0（沒有更早的活動）', () => {
  assert.equal(buildEventMenu(ev.slice(0, 3), { today: TODAY }).hiddenCount, 0)
})
test('收起時目前選的舊活動仍留在選單裡，不算進 hiddenCount', () => {
  const m = buildEventMenu(ev, { today: TODAY, keepEventId: 'y114' })
  assert.deepEqual(shape(m), ['117 年:y117', '116 年:y116', '115 年:y115b,y115a', '114 年:y114', '日期未定:nod'])
  assert.equal(m.hiddenCount, 1)
})
test('網址帶舊活動或已封存 → 需要展開；今年、日期未定、找不到、沒帶 → 不用', () => {
  assert.equal(needsShowOlder(ev, 'y114', TODAY), true)
  assert.equal(needsShowOlder(ev, 'arch', TODAY), true)
  assert.equal(needsShowOlder(ev, 'y115a', TODAY), false)
  assert.equal(needsShowOlder(ev, 'nod', TODAY), false)
  assert.equal(needsShowOlder(ev, 'nope', TODAY), false)
  assert.equal(needsShowOlder(ev, '', TODAY), false)
  assert.equal(needsShowOlder(ev, 'rec', TODAY), false)
})
test('預設選擇：平常顯示裡第一個進行中的', () => {
  assert.equal(defaultEventId(ev, TODAY), 'y115b')
})
test('預設選擇：平常顯示沒有進行中 → 平常顯示的第一個（不挑收起來的進行中活動）', () => {
  const list = [{ event_id: 'old', date_start: '2024-01-01', status: 'active' }, { event_id: 'new', date_start: '2026-05-01', status: 'closed' }]
  assert.equal(defaultEventId(list, TODAY), 'new')
})
test('預設選擇：平常顯示是空的 → 從全部挑；全部也空 → 空字串', () => {
  const list = [{ event_id: 'old1', date_start: '2024-01-01', status: 'closed' }, { event_id: 'old2', date_start: '2023-01-01', status: 'active' }]
  assert.equal(defaultEventId(list, TODAY), 'old2')
  assert.equal(defaultEventId([], TODAY), '')
})

console.log(`\n推動看板活動選單：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
