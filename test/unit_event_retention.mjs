// 職責：活動保存期限（src/lib/eventRetention.js）與另存為範本（src/lib/templateFromEvent.js）純函式的單元測試
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import {
  taipeiDateString, eventEndDate, addMonthsClamped, retentionExpiryDate, isRetentionExpired,
  retentionDescription, isArchived, formatTaipeiDate, purgedNoticeText,
} from '../src/lib/eventRetention.js'
import { toTemplateFields, toTemplateSessionFields, fieldsDiffer, findTemplateByName } from '../src/lib/templateFromEvent.js'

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
// 台北某天中午（UTC 04:00）
const tpNoon = d => new Date(`${d}T04:00:00Z`)

const general = { date_start: '2026-01-24', date_end: '2026-01-26', is_recurring: false }
test('一般活動：預計清除日＝結束滿 3 年當天', () => {
  assert.equal(retentionExpiryDate(general), '2029-01-26')
})
test('一般活動：3 年整的前一天 → 未到期', () => {
  assert.equal(isRetentionExpired(general, tpNoon('2029-01-25')), false)
})
test('一般活動：3 年整當天 → 到期', () => {
  assert.equal(isRetentionExpired(general, tpNoon('2029-01-26')), true)
})
test('一般活動：3 年整後一天 → 到期', () => {
  assert.equal(isRetentionExpired(general, tpNoon('2029-01-27')), true)
})

const recurring = { date_start: '2026-09-06', date_end: '2026-09-06', is_recurring: true }
test('定期活動：結束滿 3 個月到期（前一天未到、當天到）', () => {
  assert.equal(retentionExpiryDate(recurring), '2026-12-06')
  assert.equal(isRetentionExpired(recurring, tpNoon('2026-12-05')), false)
  assert.equal(isRetentionExpired(recurring, tpNoon('2026-12-06')), true)
})
test('定期活動：一年前結束的一般活動不會被當成 3 個月', () => {
  assert.equal(isRetentionExpired({ date_end: '2025-12-01', is_recurring: false }, tpNoon('2026-12-07')), false)
  assert.equal(isRetentionExpired({ date_end: '2025-12-01', is_recurring: true }, tpNoon('2026-12-07')), true)
})

test('只有 date_start → 用 date_start 計算', () => {
  const ev = { date_start: '2023-01-01', date_end: null }
  assert.equal(eventEndDate(ev), '2023-01-01')
  assert.equal(retentionExpiryDate(ev), '2026-01-01')
  assert.equal(isRetentionExpired(ev, tpNoon('2026-01-01')), true)
})
test('date_start、date_end 都空 → 不會到期', () => {
  const ev = { date_start: null, date_end: null }
  assert.equal(retentionExpiryDate(ev), null)
  assert.equal(isRetentionExpired(ev, tpNoon('2099-01-01')), false)
})

test('台北跨日邊界：UTC 15:59:59 還是前一天、UTC 16:00 已是隔天', () => {
  assert.equal(taipeiDateString(new Date('2029-01-25T15:59:59Z')), '2029-01-25')
  assert.equal(isRetentionExpired(general, new Date('2029-01-25T15:59:59Z')), false)
  assert.equal(taipeiDateString(new Date('2029-01-25T16:00:00Z')), '2029-01-26')
  assert.equal(isRetentionExpired(general, new Date('2029-01-25T16:00:00Z')), true)
})

test('月底相加比照 PostgreSQL（取該月最後一天）', () => {
  assert.equal(addMonthsClamped('2026-11-30', 3), '2027-02-28')
  assert.equal(addMonthsClamped('2024-02-29', 36), '2027-02-28')
  assert.equal(addMonthsClamped('2026-10-31', 3), '2027-01-31')
  assert.equal(addMonthsClamped('2027-11-30', 3), '2028-02-29')
})

test('說明文字、封存判斷、清除提示', () => {
  assert.equal(retentionDescription(), '一般活動結束滿 3 年、定期活動結束滿 3 個月')
  assert.equal(isArchived({ archived_at: '2026-12-07T01:00:00Z' }), true)
  assert.equal(isArchived({ archived_at: null }), false)
  assert.equal(formatTaipeiDate('2026-12-06T19:17:00Z'), '2026/12/07')
  assert.equal(purgedNoticeText({ purged_at: '2026-12-06T19:17:00Z' }),
    '此活動的報名資料已於 2026/12/07 依保存期限清除，只保留統計')
  assert.equal(purgedNoticeText({ purged_at: null }), '')
})

// ── 另存為範本 ──
const dbField = {
  field_id: 'x1', event_id: 'e1', created_at: '2026-01-01', field_key: 'identity', field_label: '身分別',
  field_type: 'radio', options: ['學員', '義工'], show_if: null, sort_order: 1, required: true,
  placeholder: null, dashboard_role: 'identity', option_meta: null,
}
test('範本欄位不含 field_id／event_id，sort_order 依順序重編', () => {
  const [f] = toTemplateFields([dbField])
  assert.equal(f.field_id, undefined)
  assert.equal(f.event_id, undefined)
  assert.equal(f.field_key, 'identity')
  assert.equal(f.sort_order, 1)
})
test('場次子欄位不存 show_if_session_ids（場次 ID 套到別場對不上）', () => {
  const [f] = toTemplateSessionFields([{ field_key: 'meal', field_label: '用齋', show_if_session_ids: ['s1'], show_if_period: ['午'] }])
  assert.equal(f.show_if_session_ids, undefined)
  assert.deepEqual(f.show_if_period, ['午'])
  assert.equal(f.field_type, 'radio')
})
test('欄位是否尚未儲存', () => {
  const screen = [{ ...dbField, _id: 'tmp' }]
  assert.equal(fieldsDiffer(screen, [dbField]), false)
  assert.equal(fieldsDiffer([{ ...dbField, field_label: '身份' }], [dbField]), true)
  assert.equal(fieldsDiffer([], [dbField]), true)
})
test('找同名範本（前後空白不算）', () => {
  const list = [{ template_id: 't1', name: '回山活動' }, { template_id: 't2', name: '法會' }]
  assert.equal(findTemplateByName(list, ' 法會 ')?.template_id, 't2')
  assert.equal(findTemplateByName(list, '共修'), null)
  assert.equal(findTemplateByName(list, '  '), null)
})

console.log(`\n活動保存期限／另存範本：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
