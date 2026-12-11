// 職責：綜合看板統計純函式（src/lib/dashboard/stats.js）的單元測試
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）
// 註：「取消後又報名回來不算」「同一人取消兩次算一次」「多場次移除後又加回」的判斷在資料庫
//     dashboard_net_cancels() 完成（見 sql/test_dashboard.sql）；這裡測前端拿到結果後的計算。

import assert from 'node:assert/strict'
import {
  filterBySession, composition, volunteerStats, weeklyNew, deadlineInfo, projection, cancelStats,
  buildTimeline, buildDailyNew, alignCompare, buildClassTable, crossClassCount, buildLeaderCard,
  summarizeDashboard, buildExportRows, toTaipeiDate, chartStartDate, chartEndDate,
} from '../src/lib/dashboard/stats.js'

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
const tp = d => `${d}T04:00:00+00:00`
const row = (over = {}) => ({
  classes: [], groups: {}, is_volunteer: false, is_guest: false, via_host: false, is_member: false,
  session_ids: [], registered_at: tp('2026-12-01'), ...over,
})
const member = (cls, group, over = {}) => row({
  classes: [cls], groups: group ? { [cls]: group } : {}, is_member: true, ...over,
})
const cancel = (over = {}) => ({
  classes: [], groups: {}, is_guest: false, via_host: false, is_member: false, unmatched: false,
  session_ids: [], cancelled_session_ids: [], cancelled_at: tp('2026-12-05'), created_at: tp('2026-12-01'), ...over,
})

const event = {
  event_id: 'e1', name: '測試法會', date_start: '2026-12-20', date_end: '2026-12-20',
  multi_session: false, target_count: 10, volunteer_ratio: 6, auto_lock_at: null, locked: false,
  created_at: tp('2026-11-20'), has_identity_field: true,
}
const roster = {
  初級班: { total: 10, groups: { 第1組: 5, 第2組: 5 } },
  中級班: { total: 4, groups: {} },
}

// ── 成功案例 ──────────────────────────────────────────────
test('一般活動統計：總數、還差幾人、取消', () => {
  const data = {
    event, roster, sessions: [],
    rows: [member('初級班', '第1組'), member('初級班', '第2組'), member('中級班')],
    net_cancels: [cancel({ classes: ['初級班'], groups: { 初級班: '第1組' }, is_member: true })],
  }
  const s = summarizeDashboard(data, { today: '2026-12-07' })
  assert.equal(s.total, 3)
  assert.equal(s.target, 10)
  assert.equal(s.remaining, 7)
  assert.equal(s.cancels.total, 1)
  assert.equal(s.cancels.last7, 1)
})

test('兩班都算：各班加總 > 總數，不產生合計列', () => {
  const rows = [row({ classes: ['初級班', '中級班'], is_member: true }), member('初級班')]
  const t = buildClassTable(rows, [], roster)
  const sum = t.classes.reduce((s, c) => s + c.registered, 0)
  assert.equal(rows.length, 2)
  assert.equal(sum, 3)
  assert.equal(t.classes.find(c => c.className === '初級班').registered, 2)
  assert.equal(t.classes.find(c => c.className === '中級班').registered, 1)
  assert.equal(t.classes.some(c => c.className === '合計'), false)
})

test('親友代報算代報者班上（不進非在籍／訪客）', () => {
  const rows = [row({ classes: ['初級班'], groups: { 初級班: '第2組' }, is_guest: true, via_host: true })]
  const t = buildClassTable(rows, [], roster)
  const c = t.classes.find(x => x.className === '初級班')
  assert.equal(c.registered, 1)
  assert.equal(c.groups.find(g => g.groupName === '第2組').registered, 1)
  assert.equal(t.other.registered, 0)
})

test('報名者組成四類', () => {
  const rows = [
    member('初級班'), member('初級班'),
    row({ classes: ['初級班'], is_guest: true, via_host: true }),
    row({}),                       // 非在籍學員（有學員編號、沒有班）
    row({ is_guest: true }),       // 訪客
  ]
  assert.deepEqual(composition(rows), { member: 2, viaHost: 1, nonMember: 1, guest: 1, total: 5 })
})

test('義工配比：信眾 86、配比 6 → 應有 15（無條件進位）', () => {
  const rows = [
    ...Array.from({ length: 86 }, () => row()),
    ...Array.from({ length: 10 }, () => row({ is_volunteer: true })),
  ]
  const v = volunteerStats(rows, 6, true)
  assert.equal(v.believers, 86)
  assert.equal(v.volunteers, 10)
  assert.equal(v.required, 15)
  assert.equal(v.shortage, 5)
  assert.equal(v.reason, null)
})

test('本週新增與前週比較', () => {
  const rows = [
    row({ registered_at: tp('2026-12-07') }), row({ registered_at: tp('2026-12-01') }),
    row({ registered_at: tp('2026-11-30') }), row({ registered_at: tp('2026-11-24') }),
    row({ registered_at: tp('2026-11-23') }),
  ]
  // 本週 12/01～12/07：2 筆；上週 11/24～11/30：2 筆；11/23 都不算
  assert.deepEqual(weeklyNew(rows, '2026-12-07'), { thisWeek: 2, lastWeek: 2, diff: 0 })
  assert.deepEqual(weeklyNew(rows.slice(0, 3), '2026-12-07'), { thisWeek: 2, lastWeek: 1, diff: 1 })
})

test('預估：近 7 天平均 × 剩餘天數 ＋ 目前人數（截止＝開始前一天）', () => {
  const rows = [
    ...Array.from({ length: 7 }, (_, i) => row({ registered_at: tp(`2026-12-0${i + 1}`) })),
    row({ registered_at: tp('2026-11-21') }),
  ]
  // 今天 12/07；截止 12/19；剩 12 天；近 7 天 7 筆 → 每天 1 → 8 + 12 = 20
  const p = projection(rows, event, '2026-12-07')
  assert.equal(p.deadline, '2026-12-19')
  assert.equal(p.daysLeft, 12)
  assert.equal(p.projected, 20)
})

test('預估：有設 auto_lock_at 時以它為截止日（台北日期）', () => {
  const ev = { ...event, auto_lock_at: '2026-12-10T15:59:00+00:00' }  // 台北 12/10 23:59
  const rows = Array.from({ length: 7 }, (_, i) => row({ registered_at: tp(`2026-11-2${i}`) }))
  const p = projection(rows, ev, '2026-12-07')
  assert.equal(p.deadline, '2026-12-10')
  assert.equal(p.daysLeft, 3)
  assert.equal(p.projected, 7)  // 近 7 天沒有新增
})

test('多場次：只看單一場次（報名與淨取消都過濾）', () => {
  const data = {
    event: { ...event, multi_session: true }, roster, sessions: [{ session_id: 's1' }, { session_id: 's2' }],
    rows: [member('初級班', null, { session_ids: ['s1', 's2'] }), member('初級班', null, { session_ids: ['s2'] })],
    net_cancels: [
      cancel({ session_ids: ['s1'] }),                                // s1 被移除
      cancel({ session_ids: [], cancelled_session_ids: ['s1', 's2'] }), // 整筆取消，原本報 s1、s2
      cancel({ session_ids: [], cancelled_session_ids: ['s2'] }),
    ],
  }
  const v1 = filterBySession(data, 's1')
  assert.equal(v1.rows.length, 1)
  assert.equal(v1.net_cancels.length, 2)
  assert.equal(cancelStats(v1.net_cancels, '2026-12-07').total, 2)
  const v2 = filterBySession(data, 's2')
  assert.equal(v2.rows.length, 2)
  assert.equal(v2.net_cancels.length, 2)
  // 全部場次：只算整筆取消（場次取消的人還在）
  assert.equal(cancelStats(data.net_cancels, '2026-12-07').total, 2)
})

test('時間軸：現存報名＋淨取消者在報名期間有算到', () => {
  const rows = [row({ registered_at: tp('2026-12-01') }), row({ registered_at: tp('2026-12-03') })]
  const nc = [cancel({ created_at: tp('2026-12-02'), cancelled_at: tp('2026-12-04') })]
  const { points, hasUnmatched } = buildTimeline(rows, nc, '2026-12-01', '2026-12-05')
  assert.deepEqual(points.map(p => p.count), [1, 2, 3, 2, 2])
  assert.equal(hasUnmatched, false)
})

test('每日新增', () => {
  const rows = [row({ registered_at: tp('2026-12-01') }), row({ registered_at: tp('2026-12-01') }), row({ registered_at: tp('2026-12-03') })]
  assert.deepEqual(buildDailyNew(rows, '2026-12-01', '2026-12-03').map(p => p.count), [2, 0, 1])
})

test('去年對齊：依距離活動開始的天數平移日期', () => {
  const compare = {
    name: '去年', date_start: '2025-12-21',
    registered_at: [tp('2025-11-30'), tp('2025-12-01'), tp('2025-12-02'), tp('2025-12-10')],
  }
  // 今年 12/20 開始；今年 12/01 距開始 −19 天 → 去年 12/02
  const out = alignCompare(compare, '2026-12-20', ['2026-11-30', '2026-12-01'])
  assert.deepEqual(out, [
    { date: '2026-11-30', compareDate: '2025-12-01', count: 2 },
    { date: '2026-12-01', compareDate: '2025-12-02', count: 3 },
  ])
})

test('跨班數：各班各自計，總人數只算一次', () => {
  const rows = [row({ classes: ['初級班', '中級班'] }), row({ classes: ['初級班'] }), row({ classes: ['初級班', '高級班'] })]
  assert.deepEqual(crossClassCount(rows), { byClass: { 初級班: 2, 中級班: 1, 高級班: 1 }, total: 2 })
})

test('參與率偏低標紅（低於全體平均的一半）', () => {
  const rows = [
    ...Array.from({ length: 8 }, () => member('初級班')),  // 80%
    member('中級班'),                                       // 25%
  ]
  const t = buildClassTable(rows, [], { 初級班: { total: 10, groups: {} }, 中級班: { total: 4, groups: {} }, 高級班: { total: 5, groups: {} } })
  // 平均 (0.8 + 0.25 + 0) / 3 ≈ 0.35；一半 ≈ 0.175 → 只有高級班（0%）偏低
  assert.equal(t.classes[0].className, '初級班')
  assert.equal(t.classes.find(c => c.className === '高級班').low, true)
  assert.equal(t.classes.find(c => c.className === '中級班').low, false)
})

// ── 失敗／未設定案例 ───────────────────────────────────────
test('沒有身分別欄位：不算應有義工，說明原因', () => {
  const v = volunteerStats([row(), row({ is_volunteer: true })], 6, false)
  assert.equal(v.reason, 'no_identity')
  assert.equal(v.required, null)
  assert.equal(v.volunteers, null)
})

test('配比、目標未設', () => {
  const v = volunteerStats([row(), row({ is_volunteer: true })], null, true)
  assert.equal(v.reason, 'no_ratio')
  assert.equal(v.volunteers, 1)
  assert.equal(v.required, null)
  const s = summarizeDashboard({ event: { ...event, target_count: null, volunteer_ratio: null }, rows: [row()], net_cancels: [], roster }, { today: '2026-12-07' })
  assert.equal(s.target, null)
  assert.equal(s.remaining, null)
})

test('沒有任何報名：數字都是 0，不出錯', () => {
  const s = summarizeDashboard({ event, rows: [], net_cancels: [], roster, sessions: [] }, { today: '2026-12-07' })
  assert.equal(s.total, 0)
  assert.equal(s.cancels.total, 0)
  assert.equal(s.composition.total, 0)
  assert.deepEqual(s.timeline.points, [])  // 沒有任何紀錄：不畫圖（畫面顯示「目前還沒有報名」）
  assert.deepEqual(s.dailyNew, [])
  assert.equal(s.classTable.classes.every(c => c.registered === 0), true)
})

test('開放未滿 7 天不預估；已截止或已鎖定不預估', () => {
  const ev = { ...event, created_at: tp('2026-12-03') }
  assert.equal(projection([row({ registered_at: tp('2026-12-04') })], ev, '2026-12-07'), null)
  assert.notEqual(projection([], { ...event, created_at: tp('2026-11-30') }, '2026-12-07'), null)
  assert.equal(projection([], event, '2026-12-20'), null)                       // 過了截止（12/19）
  assert.equal(projection([], { ...event, locked: true }, '2026-12-07'), null)  // 已鎖定
  assert.equal(deadlineInfo({ ...event, locked: true }, '2026-12-07').closed, true)
})

test('沒有對照活動：不畫去年的線', () => {
  assert.equal(alignCompare(null, '2026-12-20', ['2026-12-01']), null)
  const s = summarizeDashboard({ event, rows: [row()], net_cancels: [], roster, compare: null }, { today: '2026-12-07' })
  assert.equal(s.compare, null)
})

// ── 邊界案例 ──────────────────────────────────────────────
test('代報者自己在兩班：親友兩班都算、也算跨班', () => {
  const rows = [row({ classes: ['初級班', '中級班'], is_guest: true, via_host: true })]
  const t = buildClassTable(rows, [], roster)
  assert.equal(t.classes.find(c => c.className === '初級班').registered, 1)
  assert.equal(t.classes.find(c => c.className === '中級班').registered, 1)
  assert.equal(t.classes.find(c => c.className === '中級班').crossCount, 1)
  assert.equal(composition(rows).viaHost, 1)
})

test('舊取消紀錄沒學員編號 → 歸「無法分班（早期紀錄）」，時間軸註明可能有誤差', () => {
  const nc = [cancel({ unmatched: true, created_at: null }), cancel({ is_guest: true })]
  const t = buildClassTable([], nc, roster)
  assert.equal(t.unmatched.cancels, 1)
  assert.equal(t.other.cancels, 1)
  const tl = buildTimeline([], nc, '2026-12-01', '2026-12-06')
  assert.equal(tl.hasUnmatched, true)
})

test('取消後又報名回來：資料庫不列為淨取消，前端照樣算 0', () => {
  // 資料庫的 net_cancels 只放「目前沒有有效報名」的人；人回來了就沒有這一列
  const s = summarizeDashboard({ event, rows: [member('初級班')], net_cancels: [], roster }, { today: '2026-12-07' })
  assert.equal(s.cancels.total, 0)
  assert.equal(s.total, 1)
})

test('同一人取消兩次只算一次（資料庫回傳一列）', () => {
  const nc = [cancel({ cancelled_at: tp('2026-12-06'), created_at: tp('2026-12-01') })]
  assert.equal(cancelStats(nc, '2026-12-07').total, 1)
})

test('多場次移除後又加回：該場次沒有淨取消列，人數照算', () => {
  const data = {
    event: { ...event, multi_session: true }, roster, sessions: [{ session_id: 's1' }],
    rows: [member('初級班', null, { session_ids: ['s1'] })], net_cancels: [],
  }
  const v = filterBySession(data, 's1')
  assert.equal(v.rows.length, 1)
  assert.equal(cancelStats(v.net_cancels, '2026-12-07').total, 0)
})

test('台北 23:30 報名算當天；00:30 算隔天', () => {
  assert.equal(toTaipeiDate('2026-12-01T15:30:00.123456+00:00'), '2026-12-01')
  assert.equal(toTaipeiDate('2026-12-01T16:30:00+00:00'), '2026-12-02')
  const daily = buildDailyNew([row({ registered_at: '2026-12-01T15:30:00+00:00' })], '2026-12-01', '2026-12-02')
  assert.deepEqual(daily.map(p => p.count), [1, 0])
})

test('跨年（12/31 → 1/1）：時間軸、每週新增、去年對齊都連續', () => {
  const rows = [row({ registered_at: tp('2026-12-31') }), row({ registered_at: tp('2027-01-01') })]
  const tl = buildTimeline(rows, [], '2026-12-30', '2027-01-02')
  assert.deepEqual(tl.points.map(p => [p.date, p.count]), [
    ['2026-12-30', 0], ['2026-12-31', 1], ['2027-01-01', 2], ['2027-01-02', 2],
  ])
  assert.equal(weeklyNew(rows, '2027-01-02').thisWeek, 2)
  const cmp = alignCompare({ date_start: '2026-01-05', registered_at: [tp('2025-12-31')] }, '2027-01-04', ['2026-12-31', '2027-01-01'])
  assert.deepEqual(cmp.map(c => c.compareDate), ['2026-01-01', '2026-01-02'])
  assert.deepEqual(cmp.map(c => c.count), [1, 1])
})

test('刷卡頁卡片：各組進度與落後判斷（低於全班 × 0.7）', () => {
  const ev = {
    event_id: 'e1', name: '測試法會', date_start: '2026-12-20', multi_session: false, locked: false,
    roster_count: 10, group_rosters: { 第1組: 5, 第2組: 5 }, net_cancel_count: 1,
    registrations: [
      { masked_name: '王○明', group_name: '第1組', session_ids: [] },
      { masked_name: '李○', group_name: '第1組', session_ids: [] },
      { masked_name: '陳○○華', group_name: '第1組', session_ids: [] },
      { masked_name: '林○', group_name: '第2組', session_ids: [] },
    ],
  }
  const card = buildLeaderCard(ev, { role: 'class_leader' }, '2026-12-07')
  assert.equal(card.registered, 4)
  assert.equal(card.rate, 0.4)
  assert.deepEqual(card.groups.map(g => [g.groupName, g.registered, g.lagging]), [['第1組', 3, false], ['第2組', 1, true]])
  assert.equal(card.deadline.daysLeft, 12)
  assert.deepEqual(card.namesByGroup[0], { groupName: '第1組', names: ['王○明', '李○', '陳○○華'] })
  const g = buildLeaderCard(ev, { role: 'group_leader' }, '2026-12-07')
  assert.deepEqual(g.groups, [])
})

test('匯出資料：總數、各班與各組、非在籍／訪客列', () => {
  const data = { event, roster, rows: [member('初級班', '第1組'), row({ is_guest: true })], net_cancels: [], sessions: [] }
  const out = buildExportRows(data, { today: '2026-12-07' })
  assert.deepEqual(out.summary[0], ['有效報名', 2])
  assert.ok(out.classRows.some(r => r[0] === '初級班' && r[1] === '第1組' && r[3] === 1))
  assert.ok(out.classRows.some(r => r[0] === '非在籍／訪客' && r[3] === 1))
  assert.deepEqual(out.sessions, [])
})

test('趨勢圖起點：最早報名往前推 3 天', () => {
  const rows = [row({ registered_at: tp('2026-12-03') }), row({ registered_at: tp('2026-12-05') })]
  assert.equal(chartStartDate(rows, []), '2026-11-30')
  const s = summarizeDashboard({ event, rows, net_cancels: [], roster }, { today: '2026-12-07' })
  assert.equal(s.timeline.points[0].date, '2026-11-30')
  assert.equal(s.dailyNew[0].date, '2026-11-30')
  assert.equal(s.timeline.points.at(-1).date, '2026-12-07')
})
test('趨勢圖起點：有更早的淨取消 created_at 時以它為準', () => {
  const rows = [row({ registered_at: tp('2026-12-03') })]
  const nc = [cancel({ created_at: tp('2026-11-28'), cancelled_at: tp('2026-12-01') }), cancel({ created_at: null })]
  assert.equal(chartStartDate(rows, nc), '2026-11-25')
})
test('趨勢圖起點：沒有報名也沒有取消 → null', () => {
  assert.equal(chartStartDate([], []), null)
  assert.equal(chartStartDate([], [cancel({ created_at: null })]), null)
})
test('趨勢圖終點：已結束的活動停在活動結束日；未結束停在今天', () => {
  const ended = { ...event, date_start: '2026-12-01', date_end: '2026-12-02' }
  assert.equal(chartEndDate(ended, '2026-12-07'), '2026-12-02')
  assert.equal(chartEndDate({ ...ended, date_end: null }, '2026-12-07'), '2026-12-01')
  assert.equal(chartEndDate(event, '2026-12-07'), '2026-12-07')
  const s = summarizeDashboard({ event: ended, rows: [row({ registered_at: tp('2026-11-25') })], net_cancels: [], roster }, { today: '2026-12-07' })
  assert.equal(s.timeline.points.at(-1).date, '2026-12-02')
  assert.equal(s.dailyNew.at(-1).date, '2026-12-02')
})
test('趨勢圖起點改變不影響預估（仍以活動建立日判斷開放滿 7 天）', () => {
  // 活動 11/20 建立，第一筆報名 12/05：圖從 12/02 開始，但預估照樣算（開放已滿 7 天）
  const rows = [row({ registered_at: tp('2026-12-05') }), row({ registered_at: tp('2026-12-06') })]
  const s = summarizeDashboard({ event, rows, net_cancels: [], roster }, { today: '2026-12-07' })
  assert.equal(s.timeline.points[0].date, '2026-12-02')
  assert.deepEqual(s.projection, projection(rows, event, '2026-12-07'))
  assert.ok(s.projection && s.projection.projected >= 2)
})
test('匯出資料：沒有身分別欄位 → 義工、應有義工、各班義工欄都是「—」', () => {
  const data = { event: { ...event, has_identity_field: false }, roster, rows: [member('初級班', '第1組'), row({ is_guest: true })], net_cancels: [], sessions: [] }
  const out = buildExportRows(data, { today: '2026-12-07' })
  assert.deepEqual(out.summary.find(r => r[0] === '義工'), ['義工', '—'])
  assert.deepEqual(out.summary.find(r => r[0] === '應有義工'), ['應有義工', '—'])
  assert.ok(out.classRows.every(r => r[6] === '—'))
  const out2 = buildExportRows({ ...data, event }, { today: '2026-12-07' })
  assert.ok(out2.classRows.every(r => typeof r[6] === 'number'))
})
test('匯出資料：多場次工作表名稱用民國年日期', () => {
  const data = {
    event: { ...event, multi_session: true }, roster, net_cancels: [],
    rows: [member('初級班', '第1組', { session_ids: ['s1'] })],
    sessions: [{ session_id: 's1', name: '梁皇寶懺第一卷', date: '2026-10-11' }, { session_id: 's2', name: '第二卷', date: null }],
  }
  const out = buildExportRows(data, { today: '2026-12-07' })
  assert.deepEqual(out.sessions.map(s => s.label), ['115-10-11 梁皇寶懺第一卷', '第二卷'])
  assert.deepEqual(out.sessions[0].summary[0], ['有效報名', 1])
})

console.log(`\n綜合看板統計：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
