// 職責：報名題目摘要文字（src/lib/fields/fieldSummary.js）、清單換算（src/lib/fields/fieldListOps.js）、
//       option_meta 工具（src/lib/fields/optionMeta.js）的單元測試（不連線 Supabase）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import { fieldSummary, conditionText, optionsText } from '../src/lib/fields/fieldSummary.js'
import { moveItem, expandedAfterMove, expandedAfterRemove } from '../src/lib/fields/fieldListOps.js'
import { patchMeta, renameMetaKey } from '../src/lib/fields/optionMeta.js'
import { FIELD_TYPES, FIELD_TYPE_LABEL, FIELD_TYPE_CHOICES } from '../src/lib/fieldTypes.js'

let pass = 0, fail = 0
function test(name, fn) {
  try { fn(); pass++; console.log('✅ ' + name) }
  catch (e) { fail++; console.log('❌ ' + name); console.log('   ' + e.message) }
}

const identity = { field_key: 'identity', field_label: '身分別', field_type: 'radio', options: ['學員', '義工', '信眾'], dashboard_role: 'identity' }
const role = { field_key: 'who', field_label: '您是', field_type: 'radio', options: ['義工', '信眾'], dashboard_role: 'identity' }
const lunch = { field_key: 'lunch', field_label: '午齋', field_type: 'boolean' }
const parking = { field_key: 'parking', field_label: '交通方式', field_type: 'radio', options: ['自行開車', '搭車'] }
const all = [identity, role, lunch, parking]

// ── 題型標籤 ──
test('題型標籤：8 種題型都是白話，不出現 radio、boolean 等代碼', () => {
  const expect = { radio: '單選', checkbox: '複選', boolean: '打勾', text: '填文字', plate: '車牌號碼', date: '日期', time: '時間', datetime: '日期＋時間' }
  for (const t of FIELD_TYPES) {
    assert.equal(fieldSummary({ field_type: t }).typeLabel, expect[t])
    assert.doesNotMatch(FIELD_TYPE_LABEL[t], /[a-z]/)
  }
})
test('題型按鈕：涵蓋全部 8 種、代碼不變', () => {
  assert.deepEqual(FIELD_TYPE_CHOICES.map(c => c.type).sort(), [...FIELD_TYPES].sort())
})
test('題型標籤：不認得的代碼原樣顯示', () => {
  assert.equal(fieldSummary({ field_type: 'weird' }).typeLabel, 'weird')
})

// ── 必填 ──
test('必填：沒有設定 → 視為必填（同勾選框預設）', () => {
  assert.equal(fieldSummary({ field_type: 'text' }).required, true)
})
test('必填：true／false', () => {
  assert.equal(fieldSummary({ field_type: 'text', required: true }).required, true)
  assert.equal(fieldSummary({ field_type: 'text', required: false }).required, false)
})

// ── 條件文字 ──
test('條件：沒有 show_if → 空字串', () => {
  assert.equal(conditionText({ show_if: null }, all), '')
  assert.equal(conditionText({}, all), '')
  assert.equal(conditionText({ show_if: {} }, all), '')
})
test('條件：指向 field_key＝identity → 只有〔值〕看到', () => {
  assert.equal(conditionText({ show_if: { identity: '義工' } }, all), '只有義工看到')
})
test('條件：指向 dashboard_role＝identity 的題目（代號不是 identity）→ 只有〔值〕看到', () => {
  assert.equal(conditionText({ show_if: { who: '信眾' } }, all), '只有信眾看到')
})
test('條件：題目不在清單裡但代號是 identity → 仍視為身分別', () => {
  assert.equal(conditionText({ show_if: { identity: '學員' } }, []), '只有學員看到')
})
test('條件：一般題目 → 〔題目〕選〔值〕才看到', () => {
  assert.equal(conditionText({ show_if: { parking: '自行開車' } }, all), '交通方式選自行開車才看到')
})
test('條件：找不到題目 → 用代號當題目', () => {
  assert.equal(conditionText({ show_if: { gone: 'A' } }, all), 'gone選A才看到')
})
test('條件：值是 true（打勾題）→ 轉成文字', () => {
  assert.equal(conditionText({ show_if: { lunch: true } }, all), '午齋選true才看到')
})
test('條件：已選題目但還沒選值', () => {
  assert.equal(conditionText({ show_if: { parking: '' } }, all), '交通方式選（未選）才看到')
})

// ── 選項簡述 ──
test('選項：≤3 個用「／」串起來', () => {
  assert.equal(optionsText({ field_type: 'radio', options: ['是', '否'] }), '是／否')
  assert.equal(optionsText({ field_type: 'checkbox', options: ['A', 'B', 'C'] }), 'A／B／C')
})
test('選項：>3 個顯示「N 個選項」', () => {
  assert.equal(optionsText({ field_type: 'radio', options: ['1', '2', '3', '4'] }), '4 個選項')
})
test('選項：超過 12 字截斷加…', () => {
  assert.equal(optionsText({ field_type: 'radio', options: ['一二三四五六七八九十甲乙丙', '短'] }), '一二三四五六七八九十甲乙…／短')
  assert.equal(optionsText({ field_type: 'radio', options: ['一二三四五六七八九十甲乙'] }), '一二三四五六七八九十甲乙')
})
test('選項：單選／複選沒有選項 → 還沒有選項；其他題型 → 空字串', () => {
  assert.equal(optionsText({ field_type: 'radio', options: [] }), '還沒有選項')
  assert.equal(optionsText({ field_type: 'text', options: ['x'] }), '')
  assert.equal(optionsText({ field_type: 'boolean' }), '')
})
test('fieldSummary：四個欄位一次回傳', () => {
  assert.deepEqual(
    fieldSummary({ field_type: 'radio', required: false, options: ['是', '否'], show_if: { identity: '義工' } }, all),
    { typeLabel: '單選', required: false, conditionText: '只有義工看到', optionsText: '是／否' },
  )
})

// ── 清單排序與展開位置 ──
test('moveItem：往後、往前搬，不改原陣列', () => {
  const a = ['A', 'B', 'C', 'D']
  assert.deepEqual(moveItem(a, 0, 2), ['B', 'C', 'A', 'D'])
  assert.deepEqual(moveItem(a, 3, 1), ['A', 'D', 'B', 'C'])
  assert.deepEqual(a, ['A', 'B', 'C', 'D'])
})
test('expandedAfterMove：展開中的那題被拖走 → 跟著到新位置', () => {
  assert.equal(expandedAfterMove(1, 1, 3), 3)
})
test('expandedAfterMove：別題從前面拖到後面 → 展開位置往前一格', () => {
  assert.equal(expandedAfterMove(2, 0, 3), 1)
})
test('expandedAfterMove：別題從後面拖到前面 → 展開位置往後一格', () => {
  assert.equal(expandedAfterMove(1, 3, 0), 2)
})
test('expandedAfterMove：不影響 → 不變；沒有展開 → null', () => {
  assert.equal(expandedAfterMove(0, 2, 3), 0)
  assert.equal(expandedAfterMove(null, 0, 2), null)
})
test('expandedAfterMove：跟 moveItem 一致（所有位置組合逐一比對）', () => {
  const list = ['A', 'B', 'C', 'D', 'E']
  for (let e = 0; e < 5; e++) for (let f = 0; f < 5; f++) for (let t = 0; t < 5; t++) {
    const moved = moveItem(list, f, t)
    assert.equal(moved[expandedAfterMove(e, f, t)], list[e])
  }
})
test('expandedAfterRemove：刪展開中的 → null；刪前面的 → 往前一格；刪後面的 → 不變', () => {
  assert.equal(expandedAfterRemove(2, 2), null)
  assert.equal(expandedAfterRemove(2, 0), 1)
  assert.equal(expandedAfterRemove(2, 3), 2)
  assert.equal(expandedAfterRemove(null, 0), null)
})

// ── option_meta（從舊 FieldRow 搬出，存法不變）──
test('patchMeta：設定、清除、清空後回 null', () => {
  assert.deepEqual(patchMeta(null, '自行開車', 'car'), { 自行開車: 'car' })
  assert.equal(patchMeta({ 自行開車: 'car' }, '自行開車', ''), null)
})
test('renameMetaKey：選項改名跟著搬、刪除選項時移除', () => {
  assert.deepEqual(renameMetaKey({ 機車: 'motorcycle' }, '機車', '騎機車'), { 騎機車: 'motorcycle' })
  assert.equal(renameMetaKey({ 機車: 'motorcycle' }, '機車', ''), null)
  assert.equal(renameMetaKey(null, 'x', 'y'), null)
})

console.log(`\n報名題目摘要：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
