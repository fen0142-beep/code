// 職責：刷卡頁「我負責的班級」顯示用純函式（src/lib/dashboard/leaderView.js）的單元測試（不連線 Supabase）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import {
  shouldShowLeaderPanel, roleTitle, missingRoleText, deadlineText, barWidth, percentText,
  buildLeaderPanelView, shouldCollapseRoles, roleSummaryLines, collapseLabel, nextOpenKey,
} from '../src/lib/dashboard/leaderView.js'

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

const TODAY = '2026-12-07'
const ev = (over = {}) => ({
  event_id: 'e1', name: '祖忌法會', date_start: '2026-12-20', date_end: '2026-12-20',
  multi_session: false, auto_lock_at: null, locked: false, sessions: [],
  roster_count: 10, group_rosters: { 女1組: 5, 女2組: 5 },
  registrations: [
    { masked_name: '王○明', group_name: '女1組', session_ids: [] },
    { masked_name: '李○', group_name: '女1組', session_ids: [] },
    { masked_name: '陳○華', group_name: '女2組', session_ids: [] },
  ],
  net_cancel_count: 1, session_net_cancel_counts: null, ...over,
})
const classLeader = (events) => ({ class_name: '夜間高級二', group_name: null, role: 'class_leader', events })
const groupLeader = (events) => ({ class_name: '夜間高級二', group_name: '女1組', role: 'group_leader', events })

test('非幹部（roles、missing_roles 都空）→ 不顯示、回 null', () => {
  assert.equal(shouldShowLeaderPanel({ roles: [], missing_roles: [] }), false)
  assert.equal(buildLeaderPanelView({ roles: [], missing_roles: [] }, TODAY), null)
})
test('null、格式怪 → 不顯示，不出錯', () => {
  assert.equal(buildLeaderPanelView(null, TODAY), null)
  assert.equal(buildLeaderPanelView({ roles: 'x', missing_roles: {} }, TODAY), null)
  assert.equal(buildLeaderPanelView('壞掉', TODAY), null)
})
test('只有 missing_roles 也要顯示整區', () => {
  const v = buildLeaderPanelView({ roles: [], missing_roles: [{ class_name: '夜間初級一', group_name: null }, { class_name: '日間中級', group_name: '男2組' }] }, TODAY)
  assert.deepEqual(v.roles, [])
  assert.deepEqual(v.missing, ['找不到「夜間初級一」，請向法師確認', '找不到「日間中級（男2組）」，請向法師確認'])
})
test('職務標題：班長／學長', () => {
  assert.equal(roleTitle(classLeader([])), '夜間高級二 班長')
  assert.equal(roleTitle(groupLeader([])), '夜間高級二 女1組 學長')
  assert.equal(missingRoleText({ class_name: 'A', group_name: null }), '找不到「A」，請向法師確認')
})
test('班長：有各組進度與落後判斷', () => {
  const v = buildLeaderPanelView({ roles: [classLeader([ev()])], missing_roles: [] }, TODAY)
  const card = v.roles[0].cards[0]
  assert.equal(v.roles[0].isClassLeader, true)
  assert.equal(card.registered, 3)
  assert.equal(card.netCancelCount, 1)
  assert.deepEqual(card.groups.map(g => [g.groupName, g.registered, g.roster]), [['女1組', 2, 5], ['女2組', 1, 5]])
  // 全班 30%，女2組 20% < 30% × 0.7 = 21% → 落後
  assert.deepEqual(card.groups.map(g => g.lagging), [false, true])
})
test('學長：沒有各組進度', () => {
  const v = buildLeaderPanelView({ roles: [groupLeader([ev({ group_rosters: null, roster_count: 5, registrations: ev().registrations.slice(0, 2) })])], missing_roles: [] }, TODAY)
  assert.equal(v.roles[0].isClassLeader, false)
  assert.deepEqual(v.roles[0].cards[0].groups, [])
  assert.equal(v.roles[0].cards[0].registered, 2)
})
test('職務沒有進行中活動 → cards 為空（畫面顯示「目前沒有進行中的活動」）', () => {
  const v = buildLeaderPanelView({ roles: [classLeader([])], missing_roles: [] }, TODAY)
  assert.deepEqual(v.roles[0].cards, [])
})
test('多場次：每場次一條，標籤含日期＋星期，名單依場次', () => {
  const multi = ev({
    multi_session: true,
    sessions: [{ session_id: 's1', name: '第一卷', date: '2026-12-19' }, { session_id: 's2', name: '第二卷', date: '2026-12-20' }],
    registrations: [
      { masked_name: '王○明', group_name: '女1組', session_ids: ['s1', 's2'] },
      { masked_name: '李○', group_name: '女1組', session_ids: ['s2'] },
    ],
    session_net_cancel_counts: { s1: 1 },
  })
  const card = buildLeaderPanelView({ roles: [classLeader([multi])], missing_roles: [] }, TODAY).roles[0].cards[0]
  assert.deepEqual(card.sessions.map(s => [s.label, s.registered]), [['12/19（六）第一卷', 1], ['12/20（日）第二卷', 2]])
  assert.deepEqual(card.namesBySession.map(s => s.names), [['王○明'], ['王○明', '李○']])
})
test('參與率超過 100%：進度條寬度上限 100，文字照實', () => {
  assert.equal(barWidth(1.5), 100)
  assert.equal(percentText(1.5), '150%')
  assert.equal(barWidth(0.25), 25)
  assert.equal(barWidth(null), 0)
  assert.equal(percentText(null), null)  // 在籍為 0：不畫百分比
})
test('截止文字：還有 N 天／今天截止／已截止／沒有截止日', () => {
  assert.equal(deadlineText({ deadline: '2026-12-19', daysLeft: 12, closed: false }), '報名截止還有 12 天')
  assert.equal(deadlineText({ deadline: '2026-12-07', daysLeft: 0, closed: false }), '今天報名截止')
  assert.equal(deadlineText({ deadline: '2026-12-01', daysLeft: 0, closed: true }), '報名已截止')
  assert.equal(deadlineText({ deadline: null, daysLeft: null, closed: false }), null)
  // 透過 buildLeaderCard：已鎖定 → 已截止
  const card = buildLeaderPanelView({ roles: [classLeader([ev({ locked: true })])], missing_roles: [] }, TODAY).roles[0].cards[0]
  assert.equal(deadlineText(card.deadline), '報名已截止')
})

test('活動資料格式怪：名單不是陣列當成空的、非物件活動略過', () => {
  const v = buildLeaderPanelView({ roles: [classLeader([{ name: 'X', registrations: 'oops', sessions: 5 }, null, 'bad'])] }, TODAY)
  assert.equal(v.roles[0].cards.length, 1)
  assert.equal(v.roles[0].cards[0].registered, 0)
})

test('職務收合：1 個職務不收合，2 個以上收合', () => {
  const one = buildLeaderPanelView({ roles: [classLeader([ev()])], missing_roles: [] }, TODAY)
  const two = buildLeaderPanelView({ roles: [classLeader([ev()]), groupLeader([])], missing_roles: [] }, TODAY)
  assert.equal(shouldCollapseRoles(one), false)
  assert.equal(shouldCollapseRoles(two), true)
  assert.equal(shouldCollapseRoles(null), false)
  // 只有找不到的班：沒有職務，不收合
  assert.equal(shouldCollapseRoles(buildLeaderPanelView({ roles: [], missing_roles: [{ class_name: 'A' }] }, TODAY)), false)
})
test('roleSummaryLines：每場活動一行「已報名／在籍（百分比）」，數字取自卡片', () => {
  const view = buildLeaderPanelView({ roles: [classLeader([ev({ name: '八關齋戒戒會', roster_count: 15, registrations: ev().registrations.slice(0, 2) }), ev({ event_id: 'e2', name: '測試', roster_count: 15, registrations: [] })])], missing_roles: [] }, TODAY)
  assert.deepEqual(roleSummaryLines(view.roles[0]).map(l => [l.name, l.text]), [['八關齋戒戒會', '2／15（13%）'], ['測試', '0／15（0%）']])
})
test('roleSummaryLines：在籍 0 時只寫「已報名 N 人」', () => {
  const view = buildLeaderPanelView({ roles: [classLeader([ev({ roster_count: 0 })])], missing_roles: [] }, TODAY)
  assert.equal(roleSummaryLines(view.roles[0])[0].text, '已報名 3 人')
})
test('roleSummaryLines：沒有進行中活動', () => {
  const view = buildLeaderPanelView({ roles: [classLeader([])], missing_roles: [] }, TODAY)
  assert.deepEqual(roleSummaryLines(view.roles[0]).map(l => l.text), ['目前沒有進行中的活動'])
  assert.deepEqual(roleSummaryLines(null).map(l => l.text), ['目前沒有進行中的活動'])
})
test('roleSummaryLines：名稱很長照原樣給（畫面用 truncate 收掉），數字欄不受影響', () => {
  const long = '一二三四五六七八九十'.repeat(5)
  const view = buildLeaderPanelView({ roles: [classLeader([ev({ name: long })])], missing_roles: [] }, TODAY)
  const [line] = roleSummaryLines(view.roles[0])
  assert.equal(line.name, long)
  assert.equal(line.text, '3／10（30%）')
})

test('collapseLabel：班長只寫班名、學長寫班名＋組名', () => {
  const view = buildLeaderPanelView({ roles: [classLeader([]), groupLeader([])], missing_roles: [] }, TODAY)
  assert.equal(collapseLabel(view.roles[0]), '▲ 收起 夜間高級二')
  assert.equal(collapseLabel(view.roles[1]), '▲ 收起 夜間高級二 女1組')
  // 也接受資料庫原始格式（class_name／group_name）
  assert.equal(collapseLabel({ class_name: '日間中級班', group_name: null }), '▲ 收起 日間中級班')
})
test('nextOpenKey：點同一個 → 全部收起；點別的 → 換成別的', () => {
  assert.equal(nextOpenKey(null, 'a'), 'a')
  assert.equal(nextOpenKey('a', 'a'), null)
  assert.equal(nextOpenKey('a', 'b'), 'b')
})

console.log(`\n刷卡頁幹部區：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
