// 學員管理（軟刪除、匯入、名冊）
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase, chunk } from './client'
import { SELF_ID_PREFIX } from '../../config/studentId'
import { rocYearTaipei, nextSelfId } from '../studentIdHelpers'

async function fetchAllRows(makeQuery, pageSize = 1000) {
  let from = 0
  const all = []
  for (;;) {
    const { data, error } = await makeQuery(from, from + pageSize - 1)
    if (error) return { data: null, error }
    all.push(...(data || []))
    if (!data || data.length < pageSize) break
    from += pageSize
  }
  return { data: all, error: null }
}

// ─── 學員管理（軟刪除）──────────────────────────────────────

export async function setStudentActive(studentId, active) {
  const { error } = await supabase
    .from('students')
    .update({ active })
    .eq('student_id', studentId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

// ─── 學員匯入（後台）────────────────────────────────────────

/**
 * 批次匯入學員資料
 * @param {Array<{student_id, name, class_name, group_name}>} rows
 * @param {{ classMode?: 'replace'|'merge', deactivateMissing?: boolean }} opts
 */
export async function importStudents(rows, opts = {}) {
  const { classMode = 'replace', deactivateMissing = false } = opts

  // 依 student_id 去重，建立唯一學員清單
  const studentMap = new Map()
  const phoneMap = new Map()
  for (const row of rows) {
    if (row.student_id && row.name && !studentMap.has(row.student_id)) {
      studentMap.set(row.student_id, {
        student_id: row.student_id,
        name: row.name,
        qr_code: row.student_id,
        active: true,
      })
      if (row.phone) phoneMap.set(row.student_id, row.phone)
    }
  }

  const studentRows = [...studentMap.values()]
  const importedIds = studentRows.map(s => s.student_id)

  if (studentRows.length === 0) {
    return { success: false, imported: 0, error: '沒有有效的學員資料' }
  }

  // 1. Upsert students 分批（每批 500）
  for (const batch of chunk(studentRows, 500)) {
    const { error: studentErr } = await supabase
      .from('students')
      .upsert(batch, { onConflict: 'student_id' })
    if (studentErr) return { success: false, imported: 0, error: studentErr.message }
  }

  // 1b. 電話：只更新檔案中有填電話的學員，避免把既有電話覆蓋成空白（分批 upsert）
  // 註：qr_code/name 也要一併帶入（值與 step 1 相同，不會變動實際內容）——
  // 否則 Postgres 在準備候選插入列時，即使最後會走 ON CONFLICT DO UPDATE，
  // 仍會先檢查 NOT NULL 限制，缺少 qr_code 會直接報錯（已於測試中發現此問題）
  if (phoneMap.size > 0) {
    const phoneRows = [...phoneMap.entries()].map(([student_id, phone]) => {
      const s = studentMap.get(student_id)
      return { student_id, phone, qr_code: s.qr_code, name: s.name }
    })
    for (const batch of chunk(phoneRows, 500)) {
      const { error: phoneErr } = await supabase
        .from('students')
        .upsert(batch, { onConflict: 'student_id' })
      if (phoneErr) return { success: false, imported: 0, error: phoneErr.message }
    }
  }

  // 2. 若啟用「完整名單退場」，把不在本次名單的舊生標記為未在籍
  if (deactivateMissing) {
    const { data: allStudents, error: allErr } = await fetchAllRows((from, to) =>
      supabase.from('students').select('student_id').range(from, to)
    )
    if (allErr) return { success: false, imported: 0, error: allErr.message }

    const importedSet = new Set(importedIds)
    const missingIds = allStudents.map(s => s.student_id).filter(id => !importedSet.has(id))

    for (const batch of chunk(missingIds, 200)) {
      const { error: deactErr } = await supabase
        .from('students')
        .update({ active: false })
        .in('student_id', batch)
      if (deactErr) return { success: false, imported: 0, error: deactErr.message }
    }
  }

  // 3. 處理班別
  const classKey = r => `${r.student_id}|${r.class_name}|${(r.group_name ?? '').trim()}`
  const seenKeys = new Set()
  const newClassRows = rows
    .filter(r => r.student_id && r.class_name?.trim())
    .map(r => ({
      student_id: r.student_id,
      class_name: r.class_name.trim(),
      group_name: r.group_name?.trim() || null,
    }))
    .filter(r => {
      const k = classKey(r)
      if (seenKeys.has(k)) return false
      seenKeys.add(k)
      return true
    })

  if (classMode === 'replace') {
    // 分批刪光這些學員的舊班別（每批 200）
    for (const batch of chunk(importedIds, 200)) {
      const { error: delErr } = await supabase
        .from('student_classes')
        .delete()
        .in('student_id', batch)
      if (delErr) return { success: false, imported: 0, error: delErr.message }
    }
    // 分批 insert 新班別（每批 500）
    for (const batch of chunk(newClassRows, 500)) {
      const { error: classErr } = await supabase
        .from('student_classes')
        .insert(batch)
      if (classErr) return { success: false, imported: 0, error: classErr.message }
    }
  } else {
    // merge：分批讀既有班級（每批 200 id）+ 分頁讀取，累積 existingSet
    const existingSet = new Set()
    for (const idBatch of chunk(importedIds, 200)) {
      const { data: existing, error: fetchErr } = await fetchAllRows((from, to) =>
        supabase
          .from('student_classes')
          .select('student_id, class_name, group_name')
          .in('student_id', idBatch)
          .range(from, to)
      )
      if (fetchErr) return { success: false, imported: 0, error: fetchErr.message }
      for (const r of existing) {
        existingSet.add(`${r.student_id}|${r.class_name}|${(r.group_name ?? '').trim()}`)
      }
    }
    const toInsert = newClassRows.filter(r => !existingSet.has(classKey(r)))
    for (const batch of chunk(toInsert, 500)) {
      const { error: classErr } = await supabase
        .from('student_classes')
        .insert(batch)
      if (classErr) return { success: false, imported: 0, error: classErr.message }
    }
  }

  return { success: true, imported: studentRows.length, error: null }
}

/**
 * 單筆學員完整編輯：更新姓名／電話，並用傳入的班級清單完整取代該學員的班級紀錄
 * （後台「編輯學員」視窗專用，範圍只限這一位學員，不影響其他人，也不需要選「覆蓋/合併」）
 * @param {string} studentId
 * @param {{ name: string, phone: string, classes: Array<{class_name, group_name}> }} data
 * @returns {{ success: boolean, error: string|null }}
 */
export async function updateStudentFull(studentId, { name, phone, classes, ctis_student_id }) {
  const patch = { name, phone: phone || null }
  // CTIS 學編（只有 A 開頭學員會傳；沒傳就不動，空白存 null）
  if (ctis_student_id !== undefined) patch.ctis_student_id = String(ctis_student_id ?? '').trim() || null
  const { error: studentErr } = await supabase
    .from('students')
    .update(patch)
    .eq('student_id', studentId)
  if (studentErr?.code === '23505' && patch.ctis_student_id) {
    return { success: false, error: '這個 CTIS 學編已經登記在另一位學員身上，請確認。' }
  }
  if (studentErr) return { success: false, error: studentErr.message }

  const { error: delErr } = await supabase
    .from('student_classes')
    .delete()
    .eq('student_id', studentId)
  if (delErr) return { success: false, error: delErr.message }

  const validClasses = (classes || []).filter(c => c.class_name?.trim())
  if (validClasses.length > 0) {
    const { error: insErr } = await supabase
      .from('student_classes')
      .insert(validClasses.map(c => ({
        student_id: studentId,
        class_name: c.class_name.trim(),
        group_name: c.group_name?.trim() || null,
      })))
    if (insErr) return { success: false, error: insErr.message }
  }

  return { success: true, error: null }
}

/**
 * 班級覆蓋匯入：以本檔學員清單完整取代指定班級的成員
 * @param {string} className
 * @param {Array<{student_id, name, group_name}>} students
 * @returns {{ success: boolean, imported: number, error: string|null }}
 */
export async function refreshClassRoster(className, students) {
  if (!className || !students || students.length === 0) {
    return { success: false, imported: 0, error: '班級名稱或學員清單不可為空' }
  }

  // Deduplicate by student_id (keep last occurrence)
  const dedupMap = new Map()
  for (const s of students) dedupMap.set(s.student_id, s)
  const unique = [...dedupMap.values()]

  // 1. Upsert students（建新生、更新姓名、確保 active=true）
  const studentRows = unique.map(s => ({
    student_id: s.student_id,
    name: s.name,
    qr_code: s.student_id,
    active: true,
  }))
  for (const batch of chunk(studentRows, 500)) {
    const { error } = await supabase
      .from('students')
      .upsert(batch, { onConflict: 'student_id' })
    if (error) return { success: false, imported: 0, error: error.message }
  }

  // 2. 刪除此班所有既有成員（只動這個班，不影響其他班）
  const { error: delErr } = await supabase
    .from('student_classes')
    .delete()
    .eq('class_name', className)
  if (delErr) return { success: false, imported: 0, error: delErr.message }

  // 3. 插入本檔所有學員的班別（group_name 可為 null）
  const classRows = unique.map(s => ({
    student_id: s.student_id,
    class_name: className,
    group_name: s.group_name || null,
  }))
  for (const batch of chunk(classRows, 500)) {
    const { error } = await supabase
      .from('student_classes')
      .insert(batch)
    if (error) return { success: false, imported: 0, error: error.message }
  }

  return { success: true, imported: unique.length, error: null }
}

/**
 * 批次將指定學員標記為未在籍（active=false）
 * @param {string[]} ids  student_id 陣列
 */
export async function deactivateStudentsByIds(ids) {
  if (!ids || ids.length === 0) return { success: true, count: 0, error: null }
  for (const batch of chunk(ids, 200)) {
    const { error } = await supabase
      .from('students')
      .update({ active: false })
      .in('student_id', batch)
    if (error) return { success: false, count: 0, error: error.message }
  }
  return { success: true, count: ids.length, error: null }
}

// ─── 學員管理（後台）────────────────────────────────────────

export async function getAllStudents(search = '') {
  const { data, error } = await fetchAllRows((from, to) => {
    let q = supabase
      .from('students')
      .select('student_id, name, active, created_at, phone, line_user_id, student_classes ( class_name, group_name )')
      .order('student_id', { ascending: true })
      .range(from, to)
    if (search.trim()) q = q.ilike('name', `%${search.trim()}%`)
    return q
  })
  if (error) return { students: [], error: error.message }
  return { students: data, error: null }
}

// ─── 非在籍學員自動編號（後台「新增學員」）───────────────────

/**
 * 產生下一個非在籍學員編號：前綴（src/config/studentId.js）＋民國年＋流水號，例 A115007
 * 只查「前綴＋今年民國年」開頭的 student_id，交給 nextSelfId 算出下一號（不寫入資料庫）
 * @returns {{ studentId: string|null, lastId: string|null, error: string|null }}
 */
export async function generateSelfStudentId() {
  const head = `${SELF_ID_PREFIX}${rocYearTaipei()}`
  const { data, error } = await fetchAllRows((from, to) =>
    supabase
      .from('students')
      .select('student_id')
      .like('student_id', `${head}%`)
      .order('student_id', { ascending: true })
      .range(from, to)
  )
  if (error) return { studentId: null, lastId: null, error: error.message }
  const ids = (data ?? []).map(r => r.student_id)
  const studentId = nextSelfId(ids, SELF_ID_PREFIX, rocYearTaipei())
  const n = Number(studentId.slice(head.length)) - 1
  const lastId = n > 0 ? head + String(n).padStart(3, '0') : null
  return { studentId, lastId, error: null }
}

/**
 * 新增學員送出前查一次編號是否已存在（含在籍／非在籍，含班級），避免 importStudents 的 upsert 蓋掉別人
 * @returns {{ student: object|null, error: string|null }}
 */
export async function getStudentForAdd(studentId) {
  const { data, error } = await supabase
    .from('students')
    .select('student_id, name, active, student_classes ( class_name, group_name )')
    .eq('student_id', studentId)
    .maybeSingle()
  if (error) return { student: null, error: error.message }
  return { student: data ?? null, error: null }
}

// ─── 刪除學員（只限沒有任何紀錄的學員）─────────────────────────
// registrations.student_id 是 ON DELETE SET NULL（刪了報名會變無名訪客）；
// host_student_id、event_donors.student_id 沒有外鍵（刪了會留下對不到人的資料）→ 這三項有任何一筆就不准刪。
// student_classes、relationship_members 是 ON DELETE CASCADE，會一起刪掉（預期行為）。

/**
 * 查詢學員是否有會阻擋刪除的紀錄（只算筆數，不取資料）
 * @returns {{ registrations: number|null, hosted: number|null, donors: number|null, error: string|null }}
 */
export async function getStudentDeleteBlockers(studentId) {
  const countOf = (table, column) =>
    supabase.from(table).select('*', { count: 'exact', head: true }).eq(column, studentId)
  const [r1, r2, r3] = await Promise.all([
    countOf('registrations', 'student_id'),
    countOf('registrations', 'host_student_id'),
    countOf('event_donors', 'student_id'),
  ])
  const err = r1.error || r2.error || r3.error
  if (err) return { registrations: null, hosted: null, donors: null, error: err.message }
  return { registrations: r1.count ?? 0, hosted: r2.count ?? 0, donors: r3.count ?? 0, error: null }
}

/**
 * 刪除學員：函式內再查一次 getStudentDeleteBlockers，三項都是 0 才刪
 * @returns {{ success: boolean, error: string|null }}
 */
export async function deleteStudent(studentId) {
  const blockers = await getStudentDeleteBlockers(studentId)
  if (blockers.error) return { success: false, error: blockers.error }
  if (blockers.registrations > 0 || blockers.hosted > 0 || blockers.donors > 0) {
    return { success: false, error: 'HAS_RECORDS' }
  }
  // 加 select 取回被刪的列：RLS 擋住時 Supabase 不會報錯、只會刪 0 筆，要自己判斷
  const { data, error } = await supabase.from('students').delete().eq('student_id', studentId).select('student_id')
  if (error) return { success: false, error: error.message }
  if (!data || data.length === 0) return { success: false, error: 'NOT_DELETED' }
  return { success: true, error: null }
}
