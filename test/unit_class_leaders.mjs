// 職責：班級幹部純函式（src/lib/classLeaders.js）的單元測試（不連線 Supabase）
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）

import assert from 'node:assert/strict'
import {
  isLeaderStillIn, leaderBadgesByStudent, classNamesOf, groupNamesOf,
  membersOf, leadersOfClass, draftToRows,
} from '../src/lib/classLeaders.js'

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

const students = [
  { student_id: 'S1', name: '王小明', active: true, student_classes: [{ class_name: '初級日間', group_name: '第1組' }] },
  { student_id: 'S2', name: '李大華', active: true, student_classes: [{ class_name: '初級日間', group_name: '第2組' }, { class_name: '中級夜間', group_name: '第1組' }] },
  { student_id: 'S3', name: '陳一', active: true, student_classes: [{ class_name: '中級夜間', group_name: '第2組' }] },
  { student_id: 'S4', name: '林停', active: false, student_classes: [{ class_name: '高級日間', group_name: '第1組' }] },
]

test('isLeaderStillIn：班長在班內、學長在組內', () => {
  assert.equal(isLeaderStillIn({ class_name: '初級日間', group_name: null }, students[0]), true)
  assert.equal(isLeaderStillIn({ class_name: '初級日間', group_name: '第1組' }, students[0]), true)
})
test('isLeaderStillIn：換班或換組 → 已不在此班', () => {
  assert.equal(isLeaderStillIn({ class_name: '中級夜間', group_name: null }, students[0]), false)
  assert.equal(isLeaderStillIn({ class_name: '初級日間', group_name: '第2組' }, students[0]), false)
  assert.equal(isLeaderStillIn({ class_name: '初級日間', group_name: null }, undefined), false)
})
test('leaderBadgesByStudent：兼任班長＋學長，班長排前面、不重複', () => {
  const leaders = [
    { student_id: 'S2', class_name: '中級夜間', group_name: '第1組' },
    { student_id: 'S2', class_name: '初級日間', group_name: null },
    { student_id: 'S2', class_name: '中級夜間', group_name: null },
  ]
  assert.deepEqual(leaderBadgesByStudent(leaders, students), { S2: ['班長', '學長'] })
})
test('leaderBadgesByStudent：已不在此班的不顯示', () => {
  const leaders = [
    { student_id: 'S1', class_name: '中級夜間', group_name: null },
    { student_id: 'S3', class_name: '中級夜間', group_name: '第1組' },
    { student_id: 'X9', class_name: '初級日間', group_name: null },
  ]
  assert.deepEqual(leaderBadgesByStudent(leaders, students), {})
})
test('classNamesOf／groupNamesOf：只算在籍學員', () => {
  assert.deepEqual(classNamesOf(students), ['中級夜間', '初級日間'].sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true })))
  assert.equal(classNamesOf(students).includes('高級日間'), false)
  assert.deepEqual(groupNamesOf(students, '初級日間'), ['第1組', '第2組'])
})
test('membersOf：班長候選＝該班；學長候選＝該組', () => {
  assert.deepEqual(membersOf(students, '初級日間').map(s => s.student_id), ['S1', 'S2'])
  assert.deepEqual(membersOf(students, '中級夜間', '第2組').map(s => s.student_id), ['S3'])
  assert.deepEqual(membersOf(students, '高級日間').map(s => s.student_id), [])
})
test('leadersOfClass → draftToRows：來回轉換一致', () => {
  const leaders = [
    { student_id: 'S1', class_name: '初級日間', group_name: null },
    { student_id: 'S2', class_name: '初級日間', group_name: '第2組' },
    { student_id: 'S3', class_name: '中級夜間', group_name: null },
  ]
  const draft = leadersOfClass(leaders, '初級日間')
  assert.deepEqual(draft, { classLeaders: ['S1'], groups: { 第2組: ['S2'] } })
  assert.deepEqual(draftToRows(draft), [
    { student_id: 'S1', group_name: null },
    { student_id: 'S2', group_name: '第2組' },
  ])
})

console.log(`\n班級幹部：${pass} 通過，${fail} 失敗`)
if (fail > 0) process.exitCode = 1
