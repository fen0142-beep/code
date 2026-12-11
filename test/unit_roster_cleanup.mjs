// 職責：「上課紀錄匯入 — 完整學期清除」純邏輯（src/lib/rosterCleanupLogic.js）的單元測試。
// 執行：node test/run_unit.mjs（或雙擊 run_unit.bat）
// 對應 SPEC_上課紀錄匯入_完整學期清除.md 第 8 節可自動測的部分（保留／清除分組、空保留清單、未在籍差集、分批）。

import assert from 'node:assert/strict'
import { normalizeKeepNames, splitClassCounts, diffMissingStudents, chunkArray } from '../src/lib/rosterCleanupLogic.js'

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

const rows = [
  { class_name: '日間初級班' }, { class_name: '日間初級班' },
  { class_name: '夜間研經班' },
  { class_name: '夜間研經四' }, { class_name: '夜間研經四' }, { class_name: '夜間研經四' },
  { class_name: '日間中級班' },
  { class_name: null }, { class_name: '' },
]

test('splitClassCounts：保留與清除分組、筆數正確', () => {
  const { keep, stale } = splitClassCounts(rows, ['日間初級班', '夜間研經班'])
  assert.deepEqual(keep.map(k => [k.class_name, k.count]).sort(), [['夜間研經班', 1], ['日間初級班', 2]].sort())
  assert.deepEqual(stale.map(s => [s.class_name, s.count]).sort(), [['夜間研經四', 3], ['日間中級班', 1]].sort())
})

test('splitClassCounts：保留班名前後空白會被修掉', () => {
  const { stale } = splitClassCounts(rows, [' 日間初級班 ', '夜間研經班', '夜間研經四', '日間中級班'])
  assert.equal(stale.length, 0)
})

test('splitClassCounts：空班名的列不列入清除', () => {
  const { stale } = splitClassCounts(rows, ['日間初級班'])
  assert.ok(stale.every(s => s.class_name))
})

test('normalizeKeepNames：全空白／空陣列 → 空清單（呼叫端據此拒絕執行）', () => {
  assert.deepEqual(normalizeKeepNames([]), [])
  assert.deepEqual(normalizeKeepNames(['', '  ', null]), [])
  assert.deepEqual(normalizeKeepNames(undefined), [])
})

test('splitClassCounts：只保留 1 班但資料庫很多班 → 清除班數大於保留（紅字警告條件）', () => {
  const { keep, stale } = splitClassCounts(rows, ['夜間研經班'])
  assert.ok(stale.length > keep.length)
})

test('diffMissingStudents：在籍且沒出現在檔案的才算，未在籍的不重複標', () => {
  const students = [
    { student_id: 'A01', name: '甲', active: true },
    { student_id: 'A02', name: '乙', active: null },
    { student_id: 'A03', name: '丙', active: false },
    { student_id: 'A04', name: '丁', active: true },
  ]
  const missing = diffMissingStudents(students, ['A01'])
  assert.deepEqual(missing.map(m => m.student_id), ['A02', 'A04'])
})

test('diffMissingStudents：全部都在檔案裡 → 沒人被標記', () => {
  const students = [{ student_id: 'A01', name: '甲', active: true }]
  assert.deepEqual(diffMissingStudents(students, ['A01']), [])
})

test('chunkArray：450 筆切成 200/200/50', () => {
  const parts = chunkArray(Array.from({ length: 450 }, (_, i) => i), 200)
  assert.deepEqual(parts.map(p => p.length), [200, 200, 50])
})

console.log(`\n上課紀錄完整學期清除：${pass} 通過，${fail} 失敗`)
if (fail) process.exitCode = 1
