// 職責：多場次「場次子題目」摘要（src/lib/fields/sessionFieldSummary.js）與驗證訊息（validateSessionFields 同規則）的單元測試
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import {
  sessionFieldSummary, appearMode, appearText, sessionShortLabel, SESSION_FIELD_TYPES,
} from '../src/lib/fields/sessionFieldSummary.js'
import { FIELD_TYPE_LABEL } from '../src/lib/fieldTypes.js'
import { validateSessionFields, cleanSessionFieldsForSave } from '../src/lib/fields/sessionFieldsSave.js'

let pass = 0, fail = 0
function test(name, fn) {
  try { fn(); pass++; console.log('✅ ' + name) }
  catch (e) { fail++; console.log('❌ ' + name); console.log('   ' + e.message) }
}

const sessions = [
  { session_id: 's1', date: '2026-10-11', time_period: 'morning', dharma_name: '梁皇寶懺' },
  { session_id: 's2', date: '2026-10-11', time_period: 'evening' },
  { session_id: 's3', date: '2026-10-12', time_period: 'afternoon' },
  { session_id: 's4', date: '2026-10-13', time_period: 'morning' },
]

test('題型：三種都是白話（單選題、打勾、填文字），不出現 radio／boolean／text', () => {
  assert.deepEqual(SESSION_FIELD_TYPES.map(t => sessionFieldSummary({ field_type: t }).typeLabel), ['單選', '打勾', '填文字'])
  for (const t of SESSION_FIELD_TYPES) assert.doesNotMatch(FIELD_TYPE_LABEL[t], /[a-z]/)
})
test('必填：沒設定視為必填；true／false 照填', () => {
  assert.equal(sessionFieldSummary({ field_type: 'radio' }).required, true)
  assert.equal(sessionFieldSummary({ field_type: 'radio', required: false }).required, false)
  assert.equal(sessionFieldSummary({ field_type: 'radio', required: true }).required, true)
})
test('所有場次：兩種都沒值 → all、摘要不顯示', () => {
  assert.equal(appearMode({ show_if_period: [], show_if_session_ids: [] }), 'all')
  assert.equal(appearMode({}), 'all')
  assert.equal(appearText({ show_if_period: [], show_if_session_ids: [] }, sessions), '')
})
test('某些時段：只在上午；多個時段依上午→下午→晚上排', () => {
  assert.equal(appearMode({ show_if_period: ['morning'] }), 'periods')
  assert.equal(appearText({ show_if_period: ['morning'] }, sessions), '只在上午')
  assert.equal(appearText({ show_if_period: ['evening', 'morning'] }, sessions), '只在上午、晚上')
})
test('某些場次：列出日期＋時段', () => {
  assert.equal(appearMode({ show_if_session_ids: ['s2'] }), 'sessions')
  assert.equal(appearText({ show_if_session_ids: ['s2'] }, sessions), '只在 10/11 晚上')
  assert.equal(appearText({ show_if_session_ids: ['s1', 's3'] }, sessions), '只在 10/11 上午、10/12 下午')
})
test('某些場次：超過 3 個只寫數量', () => {
  assert.equal(appearText({ show_if_session_ids: ['s1', 's2', 's3', 's4'] }, sessions), '只在 4 個場次')
})
test('某些場次：場次已不存在時照實說', () => {
  assert.equal(appearText({ show_if_session_ids: ['gone'] }, sessions), '只在 1 個指定場次')
  assert.equal(appearText({ show_if_session_ids: ['s2', 'gone'] }, sessions), '只在 10/11 晚上（另 1 個場次已不存在）')
})
test('兩種都有值（舊資料）→ 以場次為準，跟前台規則一樣', () => {
  const f = { show_if_period: ['morning'], show_if_session_ids: ['s2'] }
  assert.equal(appearMode(f), 'sessions')
  assert.equal(appearText(f, sessions), '只在 10/11 晚上')
})
test('摘要函式不會改到原本的資料', () => {
  const f = { field_type: 'radio', show_if_period: ['evening', 'morning'], show_if_session_ids: [] }
  const copy = JSON.parse(JSON.stringify(f))
  sessionFieldSummary(f, sessions)
  assert.deepEqual(f, copy)
})
test('sessionShortLabel：沒有日期時用時段', () => {
  assert.equal(sessionShortLabel({ date: '2026-01-05', time_period: 'afternoon' }), '1/5 下午')
  assert.equal(sessionShortLabel({ time_period: 'evening' }), '晚上')
})

// ── 儲存前檢查與清洗 ──
const ok = { field_label: '午齋', field_key: 'lunch', field_type: 'radio', options: ['要'] }
test('檢查：沒有題目 → 白話訊息', () => {
  assert.equal(validateSessionFields([{ ...ok, field_label: ' ' }]).msg, '⚠️ 請填寫每個欄位的名稱')
})
test('檢查：沒有題目代號 → 提醒在進階設定裡', () => {
  assert.equal(validateSessionFields([{ ...ok, field_key: '' }]).msg, '⚠️ 請填寫每個欄位的欄位代號（在進階設定裡）')
})
test('檢查：單選題沒有選項', () => {
  assert.equal(validateSessionFields([{ ...ok, options: ['', ' '] }]).msg, '⚠️ 「午齋」是單選，請至少設定一個選項')
})
test('檢查：題目代號重複', () => {
  assert.equal(validateSessionFields([ok, { ...ok, field_label: '午齋2' }]).msg, '⚠️ 欄位代號「lunch」重複了，請到進階設定修改')
})
test('檢查：合格 → ok；打勾、填文字不需要選項', () => {
  assert.deepEqual(validateSessionFields([ok, { field_label: '停車', field_key: 'p', field_type: 'boolean', options: [] }]), { ok: true })
})
test('清洗：拿掉 _key、選項去空白，其他欄位原樣保留', () => {
  const raw = [{ _key: 'k', field_id: 'f1', field_key: 'lunch', field_label: '午齋', field_type: 'radio', options: [' 要 ', '', '不要'], show_if_period: ['morning'], show_if_session_ids: ['s1'], required: false, dashboard_role: 'lunch_total', option_meta: { 要: 'car' } }]
  assert.deepEqual(cleanSessionFieldsForSave(raw), [{ field_id: 'f1', field_key: 'lunch', field_label: '午齋', field_type: 'radio', options: ['要', '不要'], show_if_period: ['morning'], show_if_session_ids: ['s1'], required: false, dashboard_role: 'lunch_total', option_meta: { 要: 'car' } }])
})

console.log(`\n場次子題目摘要：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
