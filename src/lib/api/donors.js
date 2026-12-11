// 功德主動態欄位、功德主管理
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

// ─── 功德主動態欄位（event_donor_fields）───────────────────

export async function listEventDonorFields(eventId) {
  const { data, error } = await supabase
    .from('event_donor_fields')
    .select('*')
    .eq('event_id', eventId)
    .order('field_order', { ascending: true })

  if (error) return { fields: [], error: error.message }
  return { fields: data || [], error: null }
}

/**
 * 儲存功德主欄位設定（先刪全部再插入，比照 saveEventFields）
 *   fields: [{ field_key, field_label, field_order }]
 */
export async function saveEventDonorFields(eventId, fields) {
  const { error: delErr } = await supabase
    .from('event_donor_fields')
    .delete()
    .eq('event_id', eventId)

  if (delErr) return { success: false, error: delErr.message }

  if (fields.length === 0) return { success: true, error: null }

  const rows = fields.map((f, i) => ({
    event_id:    eventId,
    field_key:   f.field_key,
    field_label: f.field_label,
    field_order: i,
  }))

  const { error: insertErr } = await supabase
    .from('event_donor_fields')
    .insert(rows)

  if (insertErr) return { success: false, error: insertErr.message }
  return { success: true, error: null }
}

// ─── 功德主管理（event_donors）─────────────────────────────
// 設計重點：
//   - 學員型：student_id 有值，唯一鍵 (event_id, student_id)
//   - 訪客型：student_id=null，唯一鍵 (event_id, name)
//   - 顯示欄位存在 answers jsonb（動態欄位，由 event_donor_fields 決定有哪些欄位）；欄位空白 → 報到時不顯示該列
//   - bulkUpsertEventDonors 採「合併」策略：依鍵 lookup，有則 UPDATE，沒則 INSERT；不刪除既有

const DONOR_COLS = 'donor_id, event_id, student_id, name, answers, created_at, updated_at'

export async function listEventDonors(eventId) {
  const { data, error } = await supabase
    .from('event_donors')
    .select(DONOR_COLS)
    .eq('event_id', eventId)
    .order('created_at', { ascending: true })

  if (error) return { donors: [], error: error.message }
  return { donors: data || [], error: null }
}

export async function addEventDonor(eventId, donor) {
  // donor = { student_id?, name, answers: {field_key: value} }
  const row = {
    event_id:   eventId,
    student_id: donor.student_id || null,
    name:       (donor.name || '').trim(),
    answers:    cleanAnswers(donor.answers),
  }
  if (!row.name) return { donor: null, error: '姓名不可為空' }

  const { data, error } = await supabase
    .from('event_donors')
    .insert(row)
    .select(DONOR_COLS)
    .single()

  if (error) return { donor: null, error: error.message }
  return { donor: data, error: null }
}

export async function updateEventDonor(donorId, patch) {
  const row = {}
  if (patch.name !== undefined)       row.name       = (patch.name || '').trim()
  if (patch.student_id !== undefined) row.student_id = patch.student_id || null
  if (patch.answers !== undefined)    row.answers    = cleanAnswers(patch.answers)

  if (row.name !== undefined && !row.name) return { donor: null, error: '姓名不可為空' }

  const { data, error } = await supabase
    .from('event_donors')
    .update(row)
    .eq('donor_id', donorId)
    .select(DONOR_COLS)
    .single()

  if (error) return { donor: null, error: error.message }
  return { donor: data, error: null }
}

export async function deleteEventDonor(donorId) {
  const { error } = await supabase
    .from('event_donors')
    .delete()
    .eq('donor_id', donorId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 批次匯入功德主（合併策略）
 *   rows: [{ student_id?, name, answers }]
 *   - 學員型（有 student_id）：以 (event_id, student_id) 比對；有則 update，無則 insert
 *   - 訪客型（無 student_id）：以 (event_id, name) 比對；有則 update，無則 insert
 *   不刪除 Excel 以外的既有名單。
 *
 *   2026-08-25 修復：這批「要新增」的訪客型資料如果姓名彼此重複（例如多天法會
 *   同一人分好幾筆出現在匯入的 Excel），原本會一起塞進同一個 INSERT 語句，
 *   撞到 uq_event_donors_guest 唯一索引時整批失敗、且錯誤訊息被誤植到每一筆
 *   身上（含完全無關、已正確配對學員編號的人）。現在改成：先抓出批次內部
 *   姓名重複的訪客型資料，不嘗試 INSERT、直接回傳在 conflicts 讓呼叫端決定
 *   （合併成一筆，或個別改名保留），其餘沒有撞名問題的資料照常寫入；
 *   真正需要寫入的資料如果整批 INSERT 意外失敗，改成逐筆重試，才能準確
 *   標出真正失敗的是哪一筆，不會牽連其他無關的資料。
 *
 *   回傳 { success, inserted, updated, errors: [{ row, message }], conflicts: [{ name, rows }] }
 *   success 只有在 errors 跟 conflicts 都是空的時候才是 true。
 */
export async function bulkUpsertEventDonors(eventId, rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { success: true, inserted: 0, updated: 0, errors: [], conflicts: [] }
  }

  // 先撈出該活動的全部 donors 一次性比對（避免 N 次往返）
  const { donors: existing, error: listErr } = await listEventDonors(eventId)
  if (listErr) return { success: false, inserted: 0, updated: 0, errors: [{ row: null, message: listErr }], conflicts: [] }

  // 建兩個 lookup map
  const byStudent = new Map() // student_id → donor
  const byName    = new Map() // name → donor (僅訪客型)
  for (const d of existing) {
    if (d.student_id) byStudent.set(d.student_id, d)
    else              byName.set(d.name, d)
  }

  const errors = []
  let inserted = 0, updated = 0

  const toInsert = []
  const toUpdate = [] // [{ donor_id, patch, raw }]

  for (const raw of rows) {
    const studentId = raw.student_id ? String(raw.student_id).trim() : null
    const name      = (raw.name || '').trim()
    if (!name) {
      errors.push({ row: raw, message: '姓名為空，已略過' })
      continue
    }

    const payload = {
      event_id:   eventId,
      student_id: studentId,
      name,
      answers:    cleanAnswers(raw.answers),
    }

    // 找既有：學員型優先用 student_id，訪客型用 name
    const found = studentId ? byStudent.get(studentId) : byName.get(name)

    if (found) {
      toUpdate.push({
        donor_id: found.donor_id,
        patch: {
          name:       payload.name,
          student_id: payload.student_id,
          answers:    payload.answers,
        },
        raw,
      })
    } else {
      toInsert.push({ payload, raw })
    }
  }

  // 這批「要新增」的訪客型（student_id 為 null）如果姓名彼此重複，同一個 INSERT
  // 語句會直接違反 uq_event_donors_guest（同活動內訪客姓名唯一）整批失敗，且無法
  // 分辨誰是真正衝突的人 —— 先抓出來，不嘗試 INSERT，交給呼叫端（UI）讓使用者
  // 決定「是同一人合併」還是「不同人、各自改名」，此函式不自動判斷。
  const guestNameGroups = new Map() // name → [{ payload, raw }, ...]
  toInsert.forEach(item => {
    if (item.payload.student_id) return // 學員型有 student_id，唯一鍵不同，不受影響
    const key = item.payload.name
    if (!guestNameGroups.has(key)) guestNameGroups.set(key, [])
    guestNameGroups.get(key).push(item)
  })

  const conflicts = []
  const conflictItems = new Set()
  for (const [name, items] of guestNameGroups) {
    if (items.length > 1) {
      conflicts.push({ name, rows: items.map(i => i.payload) })
      items.forEach(i => conflictItems.add(i))
    }
  }
  const cleanToInsert = toInsert.filter(item => !conflictItems.has(item))

  // 批次 INSERT（一次 round-trip）；萬一還是失敗（例如意外撞到其他限制），
  // 改成逐筆重試，才能準確標出真正失敗的是哪一筆，不會牽連整批
  if (cleanToInsert.length > 0) {
    const { error } = await supabase
      .from('event_donors')
      .insert(cleanToInsert.map(r => r.payload))
    if (error) {
      const results = await Promise.all(
        cleanToInsert.map(r =>
          supabase.from('event_donors').insert(r.payload)
        )
      )
      results.forEach((res, i) => {
        if (res.error) errors.push({ row: cleanToInsert[i].raw, message: res.error.message })
        else inserted++
      })
    } else {
      inserted = cleanToInsert.length
    }
  }

  // 並發 UPDATE（Promise.all，避免串行等待）
  if (toUpdate.length > 0) {
    const results = await Promise.all(
      toUpdate.map(({ donor_id, patch }) =>
        supabase.from('event_donors').update(patch).eq('donor_id', donor_id)
      )
    )
    results.forEach((res, i) => {
      if (res.error) errors.push({ row: toUpdate[i].raw, message: res.error.message })
      else updated++
    })
  }

  return { success: errors.length === 0 && conflicts.length === 0, inserted, updated, errors, conflicts }
}

/**
 * 覆蓋匯入用：找出「系統裡有、但這次匯入檔沒有」的功德主（2026-10-07 新增）
 *   rows: 與 bulkUpsertEventDonors 相同格式 [{ student_id?, name }]
 *   比對規則與 bulkUpsertEventDonors 一致：學員型用 student_id、訪客型用姓名。
 *   回傳 stale: [{ donor_id, student_id, name, hasDayOf }]
 *   hasDayOf = 已有午齋桌次／桌長等當天資料（刪除會一併消失，預覽時要特別標示）
 */
export async function findStaleEventDonors(eventId, rows) {
  const { data, error } = await supabase
    .from('event_donors')
    .select('donor_id, student_id, name, lunch_table, is_table_leader')
    .eq('event_id', eventId)
  if (error) return { stale: [], error: error.message }

  const keepStudents = new Set()
  const keepGuests   = new Set()
  for (const r of rows || []) {
    const sid  = r.student_id ? String(r.student_id).trim() : null
    const name = (r.name || '').trim()
    if (sid) keepStudents.add(sid)
    else if (name) keepGuests.add(name)
  }

  const stale = (data || [])
    .filter(d => d.student_id ? !keepStudents.has(d.student_id) : !keepGuests.has(d.name))
    .map(d => ({
      donor_id:   d.donor_id,
      student_id: d.student_id,
      name:       d.name,
      hasDayOf:   !!(d.is_table_leader || (d.lunch_table !== null && d.lunch_table !== undefined && String(d.lunch_table).trim() !== '')),
    }))
  return { stale, error: null }
}

/** 依 donor_id 批次刪除功德主（覆蓋匯入的第二步，必須在匯入成功之後才呼叫） */
export async function deleteEventDonorsByIds(eventId, donorIds) {
  if (!donorIds || donorIds.length === 0) return { deleted: 0, error: null }
  const { error } = await supabase
    .from('event_donors')
    .delete()
    .eq('event_id', eventId)
    .in('donor_id', donorIds)
  if (error) return { deleted: 0, error: error.message }
  return { deleted: donorIds.length, error: null }
}

/**
 * 報到時查功德主資訊
 *   - 有 studentId 先用 (event_id, student_id) 查（學員型）
 *   - 沒有或查不到，再用 (event_id, name) 查（訪客型）
 *   回傳 donor or null
 */
export async function getDonorForRegistration(eventId, studentId, guestName) {
  if (!eventId) return { donor: null, error: null }

  // 學員型
  if (studentId) {
    const { data, error } = await supabase
      .from('event_donors')
      .select(DONOR_COLS)
      .eq('event_id', eventId)
      .eq('student_id', studentId)
      .maybeSingle()
    if (error) return { donor: null, error: error.message }
    if (data)  return { donor: data, error: null }
  }

  // 訪客型（用姓名比對）
  const name = (guestName || '').trim()
  if (name) {
    const { data, error } = await supabase
      .from('event_donors')
      .select(DONOR_COLS)
      .eq('event_id', eventId)
      .is('student_id', null)
      .eq('name', name)
      .maybeSingle()
    if (error) return { donor: null, error: error.message }
    if (data)  return { donor: data, error: null }
  }

  return { donor: null, error: null }
}

/**
 * 親友（訪客型）報名刷卡報到時，找對應的功德主紀錄。（2026-10-07 新增）
 *
 * 為什麼不沿用 getDonorForRegistration：報到頁顯示的姓名是「陳春雄（李秀雲 親友）」這種組合字串，
 * 拿去比對 event_donors.name（只有「陳春雄」）永遠對不上，而且舊寫法只比對 student_id 為空的功德主，
 * 漏掉「功德主本人有學員帳號、但這場被親友用代報親友報名」的人。9/20 加了「沒有功德主紀錄就不出單」
 * 之後，這些親友功德主就完全不會出單。
 *
 * 做法：只用親友本人的姓名（answers.guest_name）比對，不管功德主有沒有學員帳號；
 * 同名時先排除「學員型功德主、且該學員本人在這場已有自己的報名」（他會用自己的學員證報到，
 * 這張親友報名不太可能是他）；剩 1 位 → 直接用；剩多位 → 不猜，交給前端跳選單讓工作人員選。
 * 回傳 { donor, candidates, error }：donor 有值＝確定是誰；candidates 長度>1＝需要人工選擇。
 */
export async function getDonorForGuestRegistration(eventId, guestName) {
  const name = (guestName || '').trim()
  if (!eventId || !name) return { donor: null, candidates: [], error: null }

  const { data, error } = await supabase
    .from('event_donors')
    .select(DONOR_COLS)
    .eq('event_id', eventId)
    .eq('name', name)
  if (error) return { donor: null, candidates: [], error: error.message }

  let list = data || []
  if (list.length === 0) return { donor: null, candidates: [], error: null }

  const studentIds = list.filter(d => d.student_id).map(d => d.student_id)
  if (studentIds.length > 0) {
    const { data: regs, error: regErr } = await supabase
      .from('registrations')
      .select('student_id')
      .eq('event_id', eventId)
      .in('student_id', studentIds)
    // 查不到「本人是否已報名」時不擅自排除，保留所有候選人（寧可請工作人員選，也不要猜錯）
    if (!regErr) {
      const own = new Set((regs || []).map(r => r.student_id))
      list = list.filter(d => !(d.student_id && own.has(d.student_id)))
    }
  }

  if (list.length === 0) return { donor: null, candidates: [], error: null }
  if (list.length === 1) return { donor: list[0], candidates: [], error: null }
  return { donor: null, candidates: list, error: null }
}

// trim 後空字串 → null（DB 端統一 null 表示「沒填」，報到時整列不顯示）
function emptyToNull(v) {
  if (v === undefined || v === null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

// answers 物件的每個 value 空字串轉 null 後 strip（沒填的欄位不佔 jsonb 空間，報到時不顯示）
function cleanAnswers(answers) {
  const obj = {}
  for (const [k, v] of Object.entries(answers || {})) {
    const cleaned = emptyToNull(v)
    if (cleaned !== null) obj[k] = cleaned
  }
  return obj
}
