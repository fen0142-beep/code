// 職責：報名題目清單的排序與「目前展開哪一題」換算（純函式，可單元測試）。

/** 把 from 位置的題目搬到 to 位置，回傳新陣列 */
export function moveItem(list, from, to) {
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** 拖曳排序後，原本展開的那一題現在在第幾個（沒有展開回 null） */
export function expandedAfterMove(expanded, from, to) {
  if (expanded === null || expanded === undefined) return null
  if (expanded === from) return to
  if (from < expanded && to >= expanded) return expanded - 1
  if (from > expanded && to <= expanded) return expanded + 1
  return expanded
}

/** 刪除第 removed 題後的展開位置：刪掉的就是展開中那題 → null；刪在它前面 → 往前一格 */
export function expandedAfterRemove(expanded, removed) {
  if (expanded === null || expanded === undefined) return null
  if (expanded === removed) return null
  return removed < expanded ? expanded - 1 : expanded
}
