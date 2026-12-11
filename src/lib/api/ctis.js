// CTIS 批次匯入 Excel 匯出：資料存取（後台登入後直接讀寫表格，不需要資料庫函式）
// （全站請照舊從 src/lib/supabase.js import）
// 錯誤訊息一律白話，資料庫原始錯誤只印在 console，不整段顯示給使用者。
import { supabase, chunk } from './client'
import { setApprovalStatus } from '../approvalApi'
import { normalizeHeader } from '../ctis/ctisHeader'
import { withDefaultTimeSettings } from '../ctis/ctisTimes'
import { refreshColumnRules } from '../ctis/ctisNoteRule'
import { CTIS_ID_HEADER } from '../../config/ctisRules'

const BATCH = 200

function friendly(error, msg) {
  if (error) console.error('[ctis]', error)
  return msg
}

function emptySettings(eventId) {
  return {
    event_id: eventId, template_name: null, columns: [],
    time_settings: withDefaultTimeSettings({}), include_rejected: false, updated_at: null,
  }
}

/** 讀本活動的 CTIS 匯出設定；沒有就回空設定。每欄的檢查規則用說明文字重新算（舊活動也套用最新的解析規則） */
export async function getCtisSettings(eventId) {
  const { data, error } = await supabase
    .from('event_ctis_settings').select('*').eq('event_id', eventId).maybeSingle()
  if (error) return { settings: emptySettings(eventId), error: friendly(error, '讀取 CTIS 批次報名設定失敗，請重新整理再試一次。') }
  if (!data) return { settings: emptySettings(eventId), error: null }
  return {
    settings: { ...data, columns: refreshColumnRules(data.columns || []), time_settings: withDefaultTimeSettings(data.time_settings) },
    error: null,
  }
}

/** 存設定（upsert），同時把每欄的對應寫進全系統記憶 */
export async function saveCtisSettings(eventId, { template_name, columns, time_settings, include_rejected }) {
  const now = new Date().toISOString()
  const { error } = await supabase.from('event_ctis_settings').upsert({
    event_id: eventId,
    template_name: template_name ?? null,
    columns: columns ?? [],
    time_settings: time_settings ?? {},
    include_rejected: !!include_rejected,
    updated_at: now,
  }, { onConflict: 'event_id' })
  if (error) return { success: false, error: friendly(error, '儲存 CTIS 批次報名設定失敗，請再試一次。') }

  const memMap = new Map()
  for (const c of columns || []) {
    if (!c?.mapping || !c.header) continue
    memMap.set(normalizeHeader(c.header).norm, { norm_header: normalizeHeader(c.header).norm, mapping: c.mapping, updated_at: now })
  }
  const memRows = [...memMap.values()]
  if (memRows.length > 0) {
    const { error: memErr } = await supabase.from('ctis_column_memory').upsert(memRows, { onConflict: 'norm_header' })
    if (memErr) return { success: false, error: friendly(memErr, '設定已儲存，但欄位對應記憶沒有存成功，下次可能要重新選。') }
  }
  return { success: true, error: null }
}

/** 讀全部欄位對應記憶 */
export async function getCtisMemory() {
  const { data, error } = await supabase.from('ctis_column_memory').select('norm_header, mapping, updated_at')
  if (error) return { memory: [], error: friendly(error, '讀取欄位對應記憶失敗。') }
  return { memory: data || [], error: null }
}

/** 讀本活動所有報名的手改格子 */
export async function getCtisOverrides(eventId) {
  const { data, error } = await supabase
    .from('ctis_cell_overrides')
    .select('registration_id, norm_header, value, updated_at, registrations!inner(event_id)')
    .eq('registrations.event_id', eventId)
  if (error) return { overrides: [], error: friendly(error, '讀取手改內容失敗。') }
  return {
    overrides: (data || []).map(({ registrations: _r, ...o }) => o),
    error: null,
  }
}

/** 存一格手改內容（空字串＝刻意清空） */
export async function saveCtisOverride(registrationId, normHeader, value) {
  const { error } = await supabase.from('ctis_cell_overrides').upsert({
    registration_id: registrationId,
    norm_header: normHeader,
    value: String(value ?? ''),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'registration_id,norm_header' })
  if (error) return { success: false, error: friendly(error, '儲存這一格失敗，請再試一次。') }
  return { success: true, error: null }
}

/** 清除一格手改內容（回到系統值） */
export async function clearCtisOverride(registrationId, normHeader) {
  const { error } = await supabase.from('ctis_cell_overrides')
    .delete().eq('registration_id', registrationId).eq('norm_header', normHeader)
  if (error) return { success: false, error: friendly(error, '清除這一格失敗，請再試一次。') }
  return { success: true, error: null }
}

/**
 * 一次讀齊匯出需要的資料：報名（含學員 CTIS 學編）、動態欄位、場次欄位、排車、親友自動認人用的學員、手改格
 */
export async function getCtisExportData(eventId) {
  const [regRes, fieldRes, sessFieldRes, carRes, ovRes] = await Promise.all([
    supabase.from('registrations').select(`
        registration_id, student_id, host_student_id, answers, is_driver, registered_at, updated_at,
        pre_depart_override, late_return_override, dormitory_room, approval_status,
        students!student_id ( name, phone, ctis_student_id, student_classes(class_name, group_name) )
      `).eq('event_id', eventId).order('registered_at', { ascending: true }),
    supabase.from('event_fields').select('*').eq('event_id', eventId).order('sort_order', { ascending: true }),
    supabase.from('event_session_fields').select('*').eq('event_id', eventId).order('sort_order', { ascending: true }),
    supabase.from('car_assignments')
      .select('car_id, car_type, direction, service_date, time_slot, car_members ( registration_id )')
      .eq('event_id', eventId),
    getCtisOverrides(eventId),
  ])
  const firstErr = regRes.error || fieldRes.error || sessFieldRes.error || carRes.error
  if (firstErr) return { data: null, error: friendly(firstErr, '讀取匯出資料失敗，請重新整理再試一次。') }
  if (ovRes.error) return { data: null, error: ovRes.error }

  const registrations = regRes.data || []
  const hostIds = [...new Set(registrations.filter(r => !r.student_id && r.host_student_id).map(r => r.host_student_id))]
  const hostStudents = []
  for (const batch of chunk(hostIds, BATCH)) {
    const { data, error } = await supabase.from('students')
      .select('student_id, name, origin_host_student_id').in('origin_host_student_id', batch)
    if (error) return { data: null, error: friendly(error, '讀取親友學員資料失敗。') }
    hostStudents.push(...(data || []))
  }

  return {
    data: {
      registrations,
      fields: fieldRes.data || [],
      sessionFields: sessFieldRes.data || [],
      cars: carRes.data || [],
      hostStudents,
      overrides: ovRes.overrides,
    },
    error: null,
  }
}

/**
 * 親友填 CTIS 學編：學編不存在 → 新增學員（不用 importStudents 的 upsert，避免覆蓋）；
 * 已存在 → 不新增。最後在這筆報名寫一格手改（學員編號）。報名本身維持親友身分不動。
 */
export async function assignCtisIdToGuest(registrationId, { ctisId, name, phone, hostStudentId }) {
  const id = String(ctisId ?? '').trim()
  if (!id) return { success: false, created: false, error: '請填入 CTIS 學編。' }

  const { data: existing, error: findErr } = await supabase
    .from('students').select('student_id').eq('student_id', id).maybeSingle()
  if (findErr) return { success: false, created: false, error: friendly(findErr, '查詢學編失敗，請再試一次。') }

  let created = false
  if (!existing) {
    const { error: insErr } = await supabase.from('students').insert({
      student_id: id,
      qr_code: id,
      name: String(name ?? '').trim() || id,
      phone: phone ? String(phone).trim() : null,
      active: true,
      origin_host_student_id: hostStudentId || null,
    })
    if (insErr && insErr.code !== '23505') {
      return { success: false, created: false, error: friendly(insErr, '新增學員失敗，請確認學編是否正確。') }
    }
    if (insErr?.code === '23505') {
      // 同時有人新增了同一個學編，或 qr_code 已被別人使用：再查一次學員是否已存在
      const { data: again } = await supabase.from('students').select('student_id').eq('student_id', id).maybeSingle()
      if (!again) return { success: false, created: false, error: friendly(insErr, '這個學編的報到碼已被其他學員使用，請先到學員管理確認。') }
    } else {
      created = true
    }
  }

  const ov = await saveCtisOverride(registrationId, CTIS_ID_HEADER, id)
  if (!ov.success) return { success: false, created, error: ov.error }
  return { success: true, created, error: null }
}

/** A 開頭學員存 CTIS 學編（空白＝清除） */
export async function setStudentCtisId(studentId, ctisId) {
  const id = String(ctisId ?? '').trim() || null
  const { error } = await supabase.from('students').update({ ctis_student_id: id }).eq('student_id', studentId)
  if (error?.code === '23505') return { success: false, error: '這個 CTIS 學編已經登記在另一位學員身上，請確認。' }
  if (error) return { success: false, error: friendly(error, '儲存 CTIS 學編失敗，請再試一次。') }
  return { success: true, error: null }
}

/**
 * 依模板新增報名欄位（故事 C）：只 insert 新欄位，不刪不改現有欄位（不可用 saveEventFields，它會先刪光再重建）。
 * sort_order 接在現有最大值後面；field_key 與現有欄位重複就加 _2、_3…
 * @param {string} eventId
 * @param {Array<{field_key, field_label, field_type, options?, required?, show_if?, header?}>} newFields
 * @returns {{ success:boolean, created:Array<object>, error:string|null }} created 每筆帶回 header（若有）與最終 field_key
 */
export async function appendEventFields(eventId, newFields) {
  const list = (newFields || []).filter(f => f?.field_key && f?.field_label)
  if (list.length === 0) return { success: true, created: [], error: null }

  const { data: existing, error: readErr } = await supabase
    .from('event_fields').select('field_key, sort_order').eq('event_id', eventId)
  if (readErr) return { success: false, created: [], error: friendly(readErr, '讀取本活動現有欄位失敗，沒有新增任何欄位，請再試一次。') }

  const usedKeys = new Set((existing || []).map(f => f.field_key))
  let order = Math.max(0, ...(existing || []).map(f => Number(f.sort_order) || 0))
  const created = list.map(f => {
    const base = String(f.field_key).trim()
    let key = base, n = 2
    while (usedKeys.has(key)) key = `${base}_${n++}`
    usedKeys.add(key)
    return { ...f, field_key: key, sort_order: ++order }
  })

  const rows = created.map(f => ({
    event_id: eventId,
    field_key: f.field_key,
    field_label: f.field_label,
    field_type: f.field_type || 'text',
    options: f.options || [],
    show_if: f.show_if || null,
    sort_order: f.sort_order,
    required: !!f.required,
    placeholder: f.placeholder || null,
    dashboard_role: null,
    option_meta: null,
  }))
  const { error } = await supabase.from('event_fields').insert(rows)
  if (error) return { success: false, created: [], error: friendly(error, '新增報名欄位失敗，沒有新增任何欄位，請再試一次。') }
  return { success: true, created, error: null }
}

/** 匯出後把這些報名標成「已在 CTIS 報名」（沿用山上審核的狀態） */
export async function markExportedAsCtisRegistered(regIds) {
  return setApprovalStatus(regIds, 'ctis_registered')
}

/** 查一位學員（填學編前確認學編是否已存在、學員編輯視窗讀 CTIS 學編）；找不到回 student:null */
export async function getStudentBrief(studentId) {
  const id = String(studentId ?? '').trim()
  if (!id) return { student: null, error: null }
  const { data, error } = await supabase
    .from('students').select('student_id, name, ctis_student_id').eq('student_id', id).maybeSingle()
  if (error) return { student: null, error: friendly(error, '查詢學員資料失敗，請再試一次。') }
  return { student: data || null, error: null }
}

/**
 * 套用範本時帶入 CTIS 欄位對應：只有本活動「還沒有」CTIS 設定時才寫入，已有設定就不動
 * @returns {{ applied:boolean, error:string|null }}
 */
export async function applyTemplateCtisColumns(eventId, ctisColumns) {
  if (!eventId || !Array.isArray(ctisColumns) || ctisColumns.length === 0) return { applied: false, error: null }
  const { data: existing, error: readErr } = await supabase
    .from('event_ctis_settings').select('event_id').eq('event_id', eventId).maybeSingle()
  if (readErr) return { applied: false, error: friendly(readErr, '讀取 CTIS 批次報名設定失敗，範本的 CTIS 欄位對應沒有帶入。') }
  if (existing) return { applied: false, error: null }
  const { error } = await supabase.from('event_ctis_settings').insert({
    event_id: eventId,
    columns: refreshColumnRules(ctisColumns),
    time_settings: {},
    include_rejected: false,
    updated_at: new Date().toISOString(),
  })
  if (error?.code === '23505') return { applied: false, error: null }
  if (error) return { applied: false, error: friendly(error, '範本的 CTIS 欄位對應沒有帶入，請到「CTIS 批次報名」分頁重新設定。') }
  return { applied: true, error: null }
}
