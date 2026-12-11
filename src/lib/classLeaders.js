// 職責：班級幹部（班長／學長）的判斷純函式（不連線 Supabase，可單元測試）。
// leaders：class_leaders 列 [{ student_id, class_name, group_name }]（group_name 為 null＝班長）
// students：getAllStudents() 的結果 [{ student_id, name, active, student_classes: [{ class_name, group_name }] }]

export const ROLE_CLASS = '班長'
export const ROLE_GROUP = '學長'

const byZh = (a, b) => String(a).localeCompare(String(b), 'zh-Hant', { numeric: true })

/** 這位幹部目前還在不在他負責的班（學長還要在該組） */
export function isLeaderStillIn(leader, student) {
  if (!leader || !student) return false
  return (student.student_classes || []).some(c =>
    c.class_name === leader.class_name &&
    (!leader.group_name || c.group_name === leader.group_name))
}

/** 職務名稱：班長或學長 */
export function roleLabel(leader) {
  return leader?.group_name ? ROLE_GROUP : ROLE_CLASS
}

/**
 * 學員清單用的標籤：{ student_id: ['班長', '學長'] }
 * 已不在此班（或此組）的職務不顯示；同一職稱只出現一次，班長排前面。
 */
export function leaderBadgesByStudent(leaders, students) {
  const map = new Map((students || []).map(s => [s.student_id, s]))
  const out = {}
  for (const l of leaders || []) {
    if (!isLeaderStillIn(l, map.get(l.student_id))) continue
    const label = roleLabel(l)
    const list = out[l.student_id] || (out[l.student_id] = [])
    if (!list.includes(label)) list.push(label)
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => (a === ROLE_CLASS ? -1 : b === ROLE_CLASS ? 1 : 0))
  return out
}

/** 目前所有班名（在籍學員的班），排序後回傳 */
export function classNamesOf(students) {
  const set = new Set()
  for (const s of students || []) {
    if (s.active === false) continue
    for (const c of s.student_classes || []) if (c.class_name) set.add(c.class_name)
  }
  return [...set].sort(byZh)
}

/** 某班的所有組名（在籍學員），排序後回傳 */
export function groupNamesOf(students, className) {
  const set = new Set()
  for (const s of students || []) {
    if (s.active === false) continue
    for (const c of s.student_classes || []) {
      if (c.class_name === className && c.group_name) set.add(c.group_name)
    }
  }
  return [...set].sort(byZh)
}

/** 某班（或某班某組）的在籍學員，可當幹部候選人 */
export function membersOf(students, className, groupName = null) {
  return (students || [])
    .filter(s => s.active !== false && (s.student_classes || []).some(c =>
      c.class_name === className && (!groupName || c.group_name === groupName)))
    .sort((a, b) => byZh(a.student_id, b.student_id))
}

/**
 * 視窗編輯用：把某班的職務整理成 { classLeaders: [student_id…], groups: { 組名: [student_id…] } }
 * 已設定但組名已不存在的學長，仍保留在 groups 裡（畫面標「已不在此班」）。
 */
export function leadersOfClass(leaders, className) {
  const classLeaders = []
  const groups = {}
  for (const l of leaders || []) {
    if (l.class_name !== className) continue
    if (l.group_name) {
      const list = groups[l.group_name] || (groups[l.group_name] = [])
      if (!list.includes(l.student_id)) list.push(l.student_id)
    } else if (!classLeaders.includes(l.student_id)) {
      classLeaders.push(l.student_id)
    }
  }
  return { classLeaders, groups }
}

/** 把視窗的編輯狀態轉回 saveClassLeaders 要的列：[{ student_id, group_name }] */
export function draftToRows(draft) {
  const rows = (draft?.classLeaders || []).map(id => ({ student_id: id, group_name: null }))
  for (const [g, ids] of Object.entries(draft?.groups || {})) {
    for (const id of ids) rows.push({ student_id: id, group_name: g })
  }
  return rows
}
