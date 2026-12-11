// 職責：「複製成新年度活動」純函式（src/lib/eventCopyHelpers.js）的單元測試（不連線 Supabase）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import {
  buildCopiedEventRow, stripChildRow, shiftDate, daysBetween,
  suggestNextYearName, suggestNextYearDates, remapSessionRefs, buildCopiedCtisSettings,
} from '../src/lib/eventCopyHelpers.js'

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

const source = {
  event_id: 'old-id', created_at: '2026-01-01T00:00:00Z', name: '2026 祖忌法會',
  date_start: '2026-03-01', date_end: '2026-03-02', status: 'active', locked: true,
  auto_lock_at: '2026-02-28T00:00:00Z', archived_at: '2026-04-01T00:00:00Z', archived_prev_status: 'active',
  purged_at: '2029-03-02T19:17:00Z', last_exported_at: '2026-02-20T00:00:00Z',
  location: '中台禪寺', is_dharma: true, description: '介紹', cover_image_url: 'https://x/cover.jpg',
  target_count: 120, volunteer_ratio: 6, compare_event_id: 'older-id',
}

test('buildCopiedEventRow：拿掉 event_id／created_at，名稱日期用新值', () => {
  const row = buildCopiedEventRow(source, { name: '2027 祖忌法會', date_start: '2027-03-01', date_end: '2027-03-02' })
  assert.equal('event_id' in row, false)
  assert.equal('created_at' in row, false)
  assert.equal(row.name, '2027 祖忌法會')
  assert.equal(row.date_start, '2027-03-01')
  assert.equal(row.date_end, '2027-03-02')
})
test('buildCopiedEventRow：重設狀態、鎖定、封存、清除、匯出時間', () => {
  const row = buildCopiedEventRow(source, { name: 'n', date_start: '2027-03-01', date_end: '2027-03-02' })
  assert.equal(row.status, 'draft')
  assert.equal(row.locked, false)
  assert.equal(row.auto_lock_at, null)
  assert.equal(row.archived_at, null)
  assert.equal(row.archived_prev_status, null)
  assert.equal(row.purged_at, null)
  assert.equal(row.last_exported_at, null)
})
test('buildCopiedEventRow：其他欄位（含未來新欄位）全部帶過去，來源不被改動', () => {
  const row = buildCopiedEventRow(source, { name: 'n' })
  assert.equal(row.location, '中台禪寺')
  assert.equal(row.is_dharma, true)
  assert.equal(row.cover_image_url, 'https://x/cover.jpg')
  assert.equal(row.target_count, 120)
  assert.equal(source.event_id, 'old-id')
  assert.equal(source.status, 'active')
})
test('stripChildRow：拿掉舊 id／時間戳記，換新 event_id', () => {
  const r = stripChildRow({ field_id: 'f1', event_id: 'old', created_at: 'x', updated_at: 'y', field_key: 'k' }, 'new')
  assert.deepEqual(r, { field_key: 'k', event_id: 'new' })
})

test('suggestNextYearName：西元年', () => {
  assert.equal(suggestNextYearName('2026 祖忌法會'), '2027 祖忌法會')
  assert.equal(suggestNextYearName('祖忌法會2026'), '祖忌法會2027')
})
test('suggestNextYearName：民國年', () => {
  assert.equal(suggestNextYearName('115年梁皇'), '116年梁皇')
  assert.equal(suggestNextYearName('115 年梁皇寶懺'), '116 年梁皇寶懺')
})
test('suggestNextYearName：沒有年份原樣', () => {
  assert.equal(suggestNextYearName('浴佛節'), '浴佛節')
  assert.equal(suggestNextYearName(''), '')
})
test('suggestNextYearName：多個數字只改年份', () => {
  assert.equal(suggestNextYearName('2026（115年）第3屆 共108人'), '2027（116年）第3屆 共108人')
  assert.equal(suggestNextYearName('20260 號'), '20260 號')
  assert.equal(suggestNextYearName('第108梯次'), '第108梯次')
})

test('suggestNextYearDates：各加 1 年，2/29 → 2/28', () => {
  assert.deepEqual(suggestNextYearDates('2026-03-01', '2026-03-02'), { date_start: '2027-03-01', date_end: '2027-03-02' })
  assert.deepEqual(suggestNextYearDates('2028-02-28', '2028-02-29'), { date_start: '2029-02-28', date_end: '2029-02-28' })
  assert.deepEqual(suggestNextYearDates(null, ''), { date_start: '', date_end: '' })
})

test('shiftDate：跨月、跨年、負數', () => {
  assert.equal(shiftDate('2026-01-30', 3), '2026-02-02')
  assert.equal(shiftDate('2026-12-30', 5), '2027-01-04')
  assert.equal(shiftDate('2027-01-02', -5), '2026-12-28')
  assert.equal(shiftDate(null, 3), null)
})
test('daysBetween：一年後（跨閏年）', () => {
  assert.equal(daysBetween('2026-03-01', '2027-03-01'), 365)
  assert.equal(daysBetween('2027-03-01', '2028-03-01'), 366)
  assert.equal(daysBetween(null, '2027-03-01'), 0)
})

const idMap = { 'old-s1': 'new-s1', 'old-s2': 'new-s2' }
test('remapSessionRefs：show_if_session_ids 換得到的換新', () => {
  const { field, dropped } = remapSessionRefs({ field_key: 'meal', show_if_session_ids: ['old-s1', 'old-s2'] }, idMap)
  assert.deepEqual(field.show_if_session_ids, ['new-s1', 'new-s2'])
  assert.deepEqual(dropped, [])
})
test('remapSessionRefs：換不到的移除並列出', () => {
  const { field, dropped } = remapSessionRefs({ field_key: 'meal', show_if_session_ids: ['old-s1', 'gone'] }, idMap)
  assert.deepEqual(field.show_if_session_ids, ['new-s1'])
  assert.deepEqual(dropped, ['gone'])
})
test('remapSessionRefs：option_meta 等 JSON 裡的場次 id（值與 key）也換新，其他不動', () => {
  const { field } = remapSessionRefs({
    show_if_period: ['morning'],
    options: ['是', '否'],
    option_meta: { 'old-s1': { note: 'old-s2' }, 是: { count: 1 } },
  }, idMap)
  assert.deepEqual(field.show_if_period, ['morning'])
  assert.deepEqual(field.options, ['是', '否'])
  assert.deepEqual(field.option_meta, { 'new-s1': { note: 'new-s2' }, 是: { count: 1 } })
})
test('buildCopiedEventRow：去年對照活動＝來源活動，目標人數與義工配比沿用', () => {
  const row = buildCopiedEventRow(source, { name: '2027 祖忌法會' })
  assert.equal(row.compare_event_id, 'old-id')
  assert.equal(row.target_count, 120)
  assert.equal(row.volunteer_ratio, 6)
})

test('buildCopiedCtisSettings：欄位對應照抄、時間設定日期平移、各餐與時間不動', () => {
  const settings = {
    template_name: '臘八模板.xlsx', include_rejected: true,
    columns: [{ header: '姓名', mapping: { kind: 'student', source: 'name' } }],
    time_settings: {
      meals: { breakfast: '06:00', lunch: '11:30', dinner: '17:30' },
      shuttle: { depart_date: '2026-03-01', depart_time: '05:00', arrive_date: '2026-03-01', arrive_time: '07:30', leave_date: '2026-03-02', leave_time: '18:00' },
      default: { arrive_date: '2026-03-01', arrive_time: '08:00', leave_date: '', leave_time: '17:00' },
    },
  }
  const row = buildCopiedCtisSettings(settings, 'new-id', daysBetween('2026-03-01', '2027-03-01'))
  assert.equal(row.event_id, 'new-id')
  assert.equal(row.template_name, '臘八模板.xlsx')
  assert.equal(row.include_rejected, true)
  assert.deepEqual(row.columns, settings.columns)
  assert.deepEqual(row.time_settings.meals, settings.time_settings.meals)
  assert.deepEqual(
    [row.time_settings.shuttle.depart_date, row.time_settings.shuttle.arrive_date, row.time_settings.shuttle.leave_date],
    ['2027-03-01', '2027-03-01', '2027-03-02'],
  )
  assert.equal(row.time_settings.shuttle.depart_time, '05:00')
  assert.equal(row.time_settings.default.arrive_date, '2027-03-01')
  assert.equal(row.time_settings.default.leave_date, '')
  assert.equal(settings.time_settings.shuttle.depart_date, '2026-03-01', '來源不能被改到')
  assert.equal('ctis_cell_overrides' in row, false)
})
test('buildCopiedCtisSettings：來源沒有設定 → null（不建立）', () => {
  assert.equal(buildCopiedCtisSettings(null, 'new-id', 365), null)
})

console.log(`\n複製成新年度活動：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
