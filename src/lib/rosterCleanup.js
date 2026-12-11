// 職責單一：「上課紀錄匯入 — 完整學期清除」的資料庫存取。
// 只刪 student_classes（不刪學員、不動報名紀錄）；只把學員標 active=false（不刪任何人）。
// 純計算邏輯在 rosterCleanupLogic.js，畫面在 components/RosterCleanupPanel.jsx。
import { supabase } from './supabase'
import { normalizeKeepNames, splitClassCounts, diffMissingStudents, chunkArray } from './rosterCleanupLogic'

const BATCH = 200
const PAGE = 1000

const EMPTY_KEEP_ERROR = '保留清單是空的，為避免清空所有資料，已拒絕執行'

/** 分頁讀完整張表（PostgREST 單次最多回 1000 筆） */
async function fetchAll(table, columns, applyFilter = q => q) {
  const all = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await applyFilter(supabase.from(table).select(columns)).range(from, from + PAGE - 1)
    if (error) return { data: null, error: error.message }
    all.push(...(data || []))
    if (!data || data.length < PAGE) break
  }
  return { data: all, error: null }
}

/**
 * 查出「班名不在保留清單」的舊班級與筆數（同時回傳保留班級在資料庫中的筆數）
 * @param {string[]} keepClassNames
 * @returns {{ success, keep: Array<{class_name,count}>, stale: Array<{class_name,count}>, error }}
 */
export async function getStaleClassSummary(keepClassNames) {
  const keepNames = normalizeKeepNames(keepClassNames)
  if (keepNames.length === 0) return { success: false, keep: [], stale: [], error: EMPTY_KEEP_ERROR }
  const { data, error } = await fetchAll('student_classes', 'class_name')
  if (error) return { success: false, keep: [], stale: [], error }
  const { keep, stale } = splitClassCounts(data, keepNames)
  return { success: true, keep, stale, error: null }
}

/**
 * 實際刪除舊班級（只刪 student_classes 的列），分批處理
 * 刪除前重新查一次，只刪「班名不在保留清單」的班
 * @param {string[]} keepClassNames
 * @returns {{ success, removedClasses: number, removedRows: number, error }}
 */
export async function removeStaleClasses(keepClassNames) {
  const keepNames = normalizeKeepNames(keepClassNames)
  if (keepNames.length === 0) return { success: false, removedClasses: 0, removedRows: 0, error: EMPTY_KEEP_ERROR }

  const summary = await getStaleClassSummary(keepNames)
  if (!summary.success) return { success: false, removedClasses: 0, removedRows: 0, error: summary.error }
  const staleNames = summary.stale.map(s => s.class_name)
  if (staleNames.length === 0) return { success: true, removedClasses: 0, removedRows: 0, error: null }

  for (const batch of chunkArray(staleNames, BATCH)) {
    const { error } = await supabase
      .from('student_classes')
      .delete()
      .in('class_name', batch)
    if (error) return { success: false, removedClasses: 0, removedRows: 0, error: error.message }
  }
  const removedRows = summary.stale.reduce((sum, s) => sum + s.count, 0)
  return { success: true, removedClasses: staleNames.length, removedRows, error: null }
}

/**
 * 目前在籍（active !== false）、但沒出現在本次任何檔案的學員（前端算差集）
 * @param {string[]} keepStudentIds  本次所有檔案出現過的學員編號
 * @returns {{ success, students: Array<{student_id,name}>, error }}
 */
export async function getMissingActiveStudents(keepStudentIds) {
  const ids = (keepStudentIds || []).filter(Boolean)
  if (ids.length === 0) return { success: false, students: [], error: EMPTY_KEEP_ERROR }
  const { data, error } = await fetchAll('students', 'student_id, name, active', q => q.order('student_id'))
  if (error) return { success: false, students: [], error }
  return { success: true, students: diffMissingStudents(data, ids), error: null }
}

/**
 * 批次把學員標為未在籍（active=false），每批 200 個
 * @param {string[]} ids
 * @returns {{ success, count, error }}
 */
export async function deactivateStudents(ids) {
  const list = [...new Set((ids || []).filter(Boolean))]
  if (list.length === 0) return { success: true, count: 0, error: null }
  for (const batch of chunkArray(list, BATCH)) {
    const { error } = await supabase
      .from('students')
      .update({ active: false })
      .in('student_id', batch)
    if (error) return { success: false, count: 0, error: error.message }
  }
  return { success: true, count: list.length, error: null }
}
