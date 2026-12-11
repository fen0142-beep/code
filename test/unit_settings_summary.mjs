// 職責：活動設定各區塊摘要與「有修改未儲存」判斷（src/lib/eventSettings/sectionSummary.js）的單元測試
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import {
  SECTION_ORDER, SECTION_KEYS, DEFAULT_OPEN, sectionSummaries, isSectionDirty, isVolunteerSetDirty,
  sectionDirtyMap, normalizeValue, registrationMode, visibleSections,
} from '../src/lib/eventSettings/sectionSummary.js'

let pass = 0, fail = 0
function test(name, fn) {
  try { fn(); pass++; console.log('✅ ' + name) }
  catch (e) { fail++; console.log('❌ ' + name); console.log('   ' + e.message) }
}

// 跟 EventDetailPage 載入時的 form 一樣的「什麼都沒設定」
const base = {
  name: '測試', date_start: '2026-12-20', date_end: '2026-12-20', location: '普宜', status: 'active', event_type: 'mountain',
  is_dharma: false, has_donor_notify: false, multi_session: false, multi_day_transport: false, multi_slot_transport: false,
  up_slot_options: null, down_slot_options: null, show_transport_to_public: false, show_dormitory_to_public: false, has_dormitory: false,
  is_chore_event: false, chore_am_work_time: '', chore_am_checkin_time: '', chore_pm_work_time: '', chore_pm_checkin_time: '',
  default_notice_text: '', show_on_activities: false, kiosk_open: true, walkin_mode: false, offline_registration: false,
  needs_mountain_approval: false, approval_rejected_text: '', auto_lock_at: '', location_tag: 'zhongtai', cover_image_url: '',
  cover_image_position: '50% 50%', description: '', volunteer_open: false, related_links: [], target_count: '', volunteer_ratio: '', compare_event_id: '',
}
const S = (patch = {}, extras = {}) => sectionSummaries({ ...base, ...patch }, extras)

// ── 區塊設定 ──
test('區塊順序固定 9 區；預設只打開 ①②', () => {
  assert.deepEqual(SECTION_ORDER, ['basic', 'registration', 'transport', 'dharma', 'intro', 'target', 'chore', 'volunteers', 'archive'])
  assert.deepEqual(DEFAULT_OPEN, ['basic', 'registration'])
})
test('SECTION_KEYS 涵蓋載入時 form 的每一個欄位，且不重複', () => {
  const all = Object.values(SECTION_KEYS).flat()
  assert.equal(new Set(all).size, all.length)
  assert.deepEqual([...all].sort(), Object.keys(base).sort())
})
test('visibleSections：定期活動沒有 ⑥ 推動看板目標，其他都有', () => {
  assert.equal(visibleSections({}).length, 9)
  assert.deepEqual(visibleSections({ isRecurring: true }), SECTION_ORDER.filter(s => s !== 'target'))
})

// ── ① 基本資料 ──
test('①：單日', () => assert.equal(S().basic, '2026-12-20　普宜　進行中'))
test('①：多日、沒地點、草稿', () => assert.equal(S({ date_end: '2026-12-22', location: '', status: 'draft' }).basic, '2026-12-20～2026-12-22　未填地點　草稿'))
test('①：沒日期', () => assert.equal(S({ date_start: '', date_end: '' }).basic, '未填日期　普宜　進行中'))

// ── ② 報名方式與截止 ──
test('registrationMode：與報名方式下拉同一套推算', () => {
  assert.equal(registrationMode({ kiosk_open: true }), 'kiosk')
  assert.equal(registrationMode({ kiosk_open: true, walkin_mode: true }), 'walkin')
  assert.equal(registrationMode({ offline_registration: true }), 'offline')
  assert.equal(registrationMode({ kiosk_open: false }), 'none')
})
test('②：開放中、沒設自動停止', () => assert.equal(S().registration, '線上刷卡報名　報名開放中　自動停止：未設定'))
test('②：已停止、有自動停止時間、需山上審核', () => {
  assert.equal(S({ auto_lock_at: '2026-12-18T21:00', needs_mountain_approval: true }, { locked: true }).registration,
    '線上刷卡報名　已停止異動　自動停止：2026-12-18 21:00　需山上審核')
})

// ── ③ 交通與住宿 ──
test('③：全部沒開', () => assert.equal(S().transport, '排車資訊：未公開　住宿安排：不需要　寮號：未公開　乘車通知範本：未填'))
test('③：全部開＋多日交通分時段', () => {
  assert.equal(S({ date_end: '2026-12-22', multi_day_transport: true, multi_slot_transport: true, show_transport_to_public: true, has_dormitory: true, show_dormitory_to_public: true, default_notice_text: '集合' }).transport,
    '多日交通：開（分時段）　排車資訊：已公開　住宿安排：需要　寮號：已公開　乘車通知範本：已填')
})
test('③：多日交通有勾但起訖日相同（畫面上不出現）→ 不寫多日交通；範本只有空白算未填', () => {
  assert.equal(S({ multi_day_transport: true, default_notice_text: '  ' }).transport, '排車資訊：未公開　住宿安排：不需要　寮號：未公開　乘車通知範本：未填')
})

// ── ④ 法會與功德主 ──
test('④：外出活動看「含功德主通知」', () => {
  assert.equal(S({ has_donor_notify: true }).dharma, '含功德主通知：是')
  assert.equal(S().dharma, '含功德主通知：否')
})
test('④：精舍活動看「精舍法會」；多場次加場數', () => {
  assert.equal(S({ event_type: 'temple', is_dharma: true }).dharma, '精舍法會：是')
  assert.equal(S({ event_type: 'temple', multi_session: true }, { sessionCount: 3 }).dharma, '精舍法會：否　多場次：3 場')
})

// ── ⑤ 活動介紹頁 ──
test('⑤：未公開、沒封面、沒連結', () => assert.equal(S().intro, '未公開　沒有封面　相關連結 0 個'))
test('⑤：已公開、有封面、連結只算有標題又有網址的（跟儲存時一樣）', () => {
  assert.equal(S({ show_on_activities: true, cover_image_url: 'http://x/a.png', related_links: [{ title: 'a', url: 'http://u' }, { title: '', url: 'http://v' }] }).intro,
    '已公開在活動介紹頁　有封面圖　相關連結 1 個')
})

// ── ⑥ 推動看板目標 ──
test('⑥：都沒填 → 尚未設定（選填）', () => assert.equal(S().target, '尚未設定（選填）'))
test('⑥：全填', () => {
  assert.equal(S({ target_count: '300', volunteer_ratio: '6', compare_event_id: 'x' }, { compareEventName: '114年水陸' }).target, '目標 300 人　義工配比 6：1　去年對照：114年水陸')
})
test('⑥：只填目標；對照活動找不到名稱 → 已設定', () => {
  assert.equal(S({ target_count: '120' }).target, '目標 120 人')
  assert.equal(S({ compare_event_id: 'x' }).target, '去年對照：已設定')
})

// ── ⑦ 福慧出坡 ──
test('⑦：未啟用', () => assert.equal(S().chore, '未啟用'))
test('⑦：上午下午時間', () => assert.equal(S({ is_chore_event: true, chore_am_work_time: '08:45~11:30', chore_pm_work_time: '14:00~17:00' }).chore, '上午 08:45~11:30　下午 14:00~17:00'))
test('⑦：啟用但沒填時間；只填上午', () => {
  assert.equal(S({ is_chore_event: true }).chore, '已啟用（出坡時間未填）')
  assert.equal(S({ is_chore_event: true, chore_am_work_time: '08:45~11:30' }).chore, '上午 08:45~11:30')
})

// ── ⑧ ⑨ ──
test('⑧：有／沒有義工', () => {
  assert.equal(S({}, { volunteerCount: 2 }).volunteers, '已開放給 2 個義工帳號')
  assert.equal(S().volunteers, '還沒開放給任何義工帳號')
})
test('⑨：封存狀態', () => {
  assert.equal(S().archive, '目前狀態：未封存')
  assert.equal(S({}, { archived: true }).archive, '目前狀態：已封存')
})

// ── 有修改未儲存 ──
test('剛載入（form 與快照相同）→ 每區都沒有修改', () => {
  const m = sectionDirtyMap({ ...base }, { ...base }, new Set(['a']), new Set(['a']))
  assert.ok(Object.values(m).every(v => v === false))
})
test('還沒有快照（載入中）→ 不算修改', () => {
  assert.equal(isSectionDirty('basic', { name: 'x' }, null), false)
  assert.equal(isVolunteerSetDirty(new Set(['a']), null), false)
})
test('改一個值 → 只有那一區算修改；改回原值 → 不算', () => {
  const m = sectionDirtyMap({ ...base, location: '台中' }, base, new Set(), new Set())
  assert.deepEqual(SECTION_ORDER.filter(s => m[s]), ['basic'])
  assert.equal(isSectionDirty('basic', { ...base, location: '普宜' }, base), false)
})
test('型別差異不算修改：\'\'／null／undefined、false／undefined、[]／null、數字 300／字串 \'300\'', () => {
  assert.equal(isSectionDirty('basic', { ...base, date_start: null }, { ...base, date_start: '' }), false)
  assert.equal(isSectionDirty('transport', { ...base, up_slot_options: [] }, { ...base, up_slot_options: null }), false)
  assert.equal(isSectionDirty('transport', { ...base, has_dormitory: undefined }, base), false)
  assert.equal(isSectionDirty('target', { ...base, target_count: 300 }, { ...base, target_count: '300' }), false)
  assert.equal(isSectionDirty('intro', { ...base, related_links: null }, base), false)
})
test('陣列與物件比內容：相關連結改標題算修改；物件鍵順序不同不算', () => {
  const saved = { ...base, related_links: [{ title: 'a', url: 'u' }] }
  assert.equal(isSectionDirty('intro', { ...saved, related_links: [{ url: 'u', title: 'a' }] }, saved), false)
  assert.equal(isSectionDirty('intro', { ...saved, related_links: [{ title: 'b', url: 'u' }] }, saved), true)
  assert.equal(isSectionDirty('transport', { ...base, up_slot_options: ['上午', '中午'] }, { ...base, up_slot_options: ['上午'] }), true)
})
test('勾選框打勾算修改', () => {
  assert.equal(isSectionDirty('chore', { ...base, is_chore_event: true }, base), true)
})
test('義工名單比內容不比順序', () => {
  assert.equal(isVolunteerSetDirty(new Set(['a', 'b']), new Set(['b', 'a'])), false)
  assert.equal(isVolunteerSetDirty(new Set(['a']), new Set(['a', 'b'])), true)
  assert.equal(isVolunteerSetDirty(new Set(['a', 'c']), new Set(['a', 'b'])), true)
})
test('normalizeValue：空值一律相同、true 與字串分開', () => {
  for (const v of ['', null, undefined, false, []]) assert.equal(normalizeValue(v), '')
  assert.equal(normalizeValue(true), 'true')
  assert.equal(normalizeValue(0), '0')
})

console.log(`\n活動設定摘要：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
