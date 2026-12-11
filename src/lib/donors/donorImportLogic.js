// 功德主 Excel 匯入的純函式：表頭別名、列對應、下載範本、學員比對、報名紀錄比對（從 DonorManagePage.jsx 原封搬出）
import * as XLSX from '@e965/xlsx'

// ── 欄位映射：Excel 表頭比對，依目前欄位設定動態產生別名 ────
// 只用目前的 field_label 當唯一比對依據，避免使用者改名／互換欄位時別名重疊衝突
export function buildColAliases(fields) {
  return {
    student_id: ['學員編號', '編號', 'student_id', 'StudentID'],
    name:       ['姓名', 'name', 'Name'],
    ...Object.fromEntries(fields.map(f => [f.field_key, [f.field_label]])),
  }
}

export function mapRow(rawRow, colAliases) {
  const keys = Object.keys(rawRow)
  const row = {}
  for (const [field, aliases] of Object.entries(colAliases)) {
    const key = keys.find(k => aliases.includes(k.trim()))
    row[field] = key ? String(rawRow[key] ?? '').trim() : ''
  }
  return row
}

export function downloadTemplate(fields) {
  // 只有表頭，沒有範例資料（師父反映範例會誤導）
  const header = ['學員編號', '姓名', ...fields.map(f => f.field_label)]
  const ws = XLSX.utils.aoa_to_sheet([header])
  ws['!cols'] = header.map((h, i) => ({ wch: i === 0 ? 12 : i === 1 ? 10 : 14 }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '功德主名單')
  XLSX.writeFile(wb, '功德主匯入模板.xlsx')
}

// ── 比對 students：依 student_id 或 姓名（含多筆同名處理）────
export function matchToStudents(rows, students, fields) {
  // 建 lookup
  const byId   = new Map() // student_id → student
  const byName = new Map() // name → [student, ...]
  for (const s of students) {
    byId.set(s.student_id, s)
    const arr = byName.get(s.name) ?? []
    arr.push(s)
    byName.set(s.name, arr)
  }

  return rows.map((r, idx) => {
    const sid  = (r.student_id || '').trim()
    const name = (r.name       || '').trim()
    let matchType  = 'guest'        // 'student' | 'guest' | 'ambiguous'
    let resolvedId = null
    let candidates = []

    if (sid && byId.has(sid)) {
      matchType  = 'student'
      resolvedId = sid
    } else if (!sid && name) {
      const list = byName.get(name) ?? []
      if (list.length === 1) {
        matchType  = 'student'
        resolvedId = list[0].student_id
      } else if (list.length > 1) {
        matchType  = 'ambiguous'
        candidates = list
      } else {
        matchType  = 'guest'
      }
    } else if (sid && !byId.has(sid)) {
      // 學員編號填了但找不到 → 標 unknown_id（編號找不到），待使用者選擇改為訪客
      matchType  = 'unknown_id'
      candidates = []
    }

    const answers = {}
    for (const f of fields) answers[f.field_key] = r[f.field_key] || ''

    return {
      idx,
      raw: r,
      name,
      student_id_input: sid,
      matchType,
      resolvedStudentId: resolvedId,
      candidates,
      answers,
    }
  })
}

export const MATCH_BADGE = {
  student:    { label: '學員',          cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  guest:      { label: '訪客',          cls: 'bg-blue-100 text-blue-700 border-blue-200' },
  ambiguous:  { label: '⚠️ 同名待選',    cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  unknown_id: { label: '⚠️ 編號找不到', cls: 'bg-red-100 text-red-700 border-red-200' },
}

// ── 比對本場法會報名紀錄：建立 student_id / 訪客姓名 查找集合 ──
export function buildRegistrationLookup(registrations) {
  const studentIds = new Set()
  const guestNames = new Set()
  for (const r of registrations) {
    if (r.student_id) studentIds.add(r.student_id)
    const guestName = (r.answers?.guest_name || '').trim()
    if (guestName) guestNames.add(guestName)
  }
  return { studentIds, guestNames }
}

// 依目前比對結果（學員型看 resolvedStudentId／訪客型看姓名）判斷是否查無本場報名紀錄
// 2026-08-27 修復：學員型（Excel 姓名比對到學員帳號）如果只查學員 ID，會漏掉
// 「這個人本人有學員帳號、但這場法會是被親友用代報親友報名（訪客型，student_id
// 為 null）」的情況，導致明明有報名卻被誤判成查無報名。改成學員 ID 查不到時，
// 退一步用姓名比對訪客型報名，兩者都查不到才算真的查無報名。
export function checkNoRegistration(row, regLookup) {
  if (row.matchType === 'student') {
    return !regLookup.studentIds.has(row.resolvedStudentId) && !regLookup.guestNames.has(row.name.trim())
  }
  if (row.matchType === 'guest') {
    return !regLookup.guestNames.has(row.name.trim())
  }
  return false // 同名待選／編號找不到尚未定案，待使用者選定後才判斷
}
