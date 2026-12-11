// 職責單一：「上課紀錄匯入 — 完整學期清除」的純邏輯（不連資料庫，方便單元測試）。
// 資料庫存取在 rosterCleanup.js，畫面在 components/RosterCleanupPanel.jsx。

/** 整理保留班名：去頭尾空白、去空字串、去重複 */
export function normalizeKeepNames(keepClassNames) {
  return [...new Set((keepClassNames || []).map(n => (n || '').trim()).filter(Boolean))]
}

/**
 * 依 student_classes 列（{ class_name }）統計各班筆數，分成「保留」與「清除」兩組
 * class_name 為空的列不列入（刪除也不會動到它們）
 * @returns {{ keep: Array<{class_name, count}>, stale: Array<{class_name, count}> }}
 */
export function splitClassCounts(rows, keepClassNames) {
  const keepSet = new Set(normalizeKeepNames(keepClassNames))
  const counts = new Map()
  for (const r of rows || []) {
    const cn = r?.class_name
    if (!cn) continue
    counts.set(cn, (counts.get(cn) || 0) + 1)
  }
  const keep = []
  const stale = []
  for (const [class_name, count] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'zh-Hant'))) {
    if (keepSet.has(class_name)) keep.push({ class_name, count })
    else stale.push({ class_name, count })
  }
  return { keep, stale }
}

/**
 * 在籍學員（active !== false）扣掉本次檔案出現過的學員編號 = 要標為未在籍的人
 * @returns {Array<{student_id, name}>}
 */
export function diffMissingStudents(students, keepStudentIds) {
  const keepSet = new Set((keepStudentIds || []).map(id => String(id).trim()).filter(Boolean))
  return (students || [])
    .filter(s => s && s.active !== false && !keepSet.has(String(s.student_id).trim()))
    .map(s => ({ student_id: s.student_id, name: s.name }))
}

/** 陣列切批 */
export function chunkArray(arr, size = 200) {
  const out = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}
