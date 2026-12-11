// 後台報名查詢、現場報到
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

// ─── 報名查詢（後台）────────────────────────────────────────

/**
 * 取得某活動的所有報名紀錄（含學員姓名）
 */
export async function getRegistrationsWithStudents(eventId) {
  const { data, error } = await supabase
    .from('registrations')
    .select(`
      registration_id,
      student_id,
      host_student_id,
      answers,
      is_driver,
      registered_at,
      updated_at,
      checked_in_at,
      terminal,
      source,
      dormitory_room,
      approval_status,
      students!student_id ( name, student_classes ( class_name, group_name ) )
    `)
    .eq('event_id', eventId)
    .order('updated_at', { ascending: false })

  if (error) return { registrations: [], error: error.message }
  return { registrations: data || [], error: null }
}

// ─── 現場報到（後台）────────────────────────────────────────

/**
 * 查詢某活動中某學員的報名紀錄（報到用，用學員編號查）
 */
export async function getRegistrationForCheckin(eventId, studentId) {
  const { data, error } = await supabase
    .from('registrations')
    .select('registration_id, student_id, answers, checked_in_at, approval_status, students!student_id(name)')
    .eq('event_id', eventId)
    .eq('student_id', studentId)
    .single()

  if (error) {
    if (error.code === 'PGRST116') return { registration: null, error: 'NOT_REGISTERED' }
    return { registration: null, error: error.message }
  }
  return { registration: data, error: null }
}

/**
 * 查詢某活動中某報名紀錄（訪客報到用，用 registration_id 查）
 */
export async function getGuestRegistrationForCheckin(eventId, registrationId) {
  const { data, error } = await supabase
    .from('registrations')
    .select('registration_id, answers, checked_in_at, approval_status')
    .eq('registration_id', registrationId)
    .eq('event_id', eventId)
    .single()

  if (error) {
    if (error.code === 'PGRST116') return { registration: null, error: 'NOT_REGISTERED' }
    return { registration: null, error: error.message }
  }
  return { registration: data, error: null }
}

/**
 * 報到打卡
 */
export async function checkIn(registrationId) {
  const { error } = await supabase
    .from('registrations')
    .update({ checked_in_at: new Date().toISOString() })
    .eq('registration_id', registrationId)

  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 全車到齊：把某台車所有成員一次標記為已報到
 */
export async function checkInAllCar(token, carId) {
  const { error } = await supabase.rpc('checkin_all_car', {
    p_token: token,
    p_car_id: carId,
  })
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 取消報到
 */
export async function uncheckIn(registrationId) {
  const { error } = await supabase
    .from('registrations')
    .update({ checked_in_at: null })
    .eq('registration_id', registrationId)

  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 車輛成員報到（方向級別，寫入 car_members.checked_in_at）
 */
export async function checkInCarMember(token, carId, registrationId) {
  const { error } = await supabase.rpc('checkin_car_member', {
    p_token: token,
    p_car_id: carId,
    p_registration_id: registrationId,
    p_check_in: true,
  })
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 取消車輛成員報到（方向級別）
 */
export async function uncheckInCarMember(token, carId, registrationId) {
  const { error } = await supabase.rpc('checkin_car_member', {
    p_token: token,
    p_car_id: carId,
    p_registration_id: registrationId,
    p_check_in: false,
  })
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 其他交通成員報到（方向分離）
 * 上山 → checked_in_at；下山 → checked_in_down_at
 */
export async function checkInOtherTransport(registrationId, direction) {
  const field = direction === 'down' ? 'checked_in_down_at' : 'checked_in_at'
  const { error } = await supabase
    .from('registrations')
    .update({ [field]: new Date().toISOString() })
    .eq('registration_id', registrationId)

  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 取消其他交通成員報到（方向分離）
 */
export async function uncheckInOtherTransport(registrationId, direction) {
  const field = direction === 'down' ? 'checked_in_down_at' : 'checked_in_at'
  const { error } = await supabase
    .from('registrations')
    .update({ [field]: null })
    .eq('registration_id', registrationId)

  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 取得活動的報到統計（已報到人數 / 總報名人數）
 */
export async function getCheckinStats(eventId) {
  const { data, error } = await supabase
    .from('registrations')
    .select('registration_id, checked_in_at, source')
    .eq('event_id', eventId)

  if (error) return { total: 0, checkedIn: 0, walkinCount: 0, error: error.message }
  const total = data?.length ?? 0
  const checkedIn = data?.filter(r => r.checked_in_at).length ?? 0
  const walkinCount = data?.filter(r => r.source === 'walkin').length ?? 0
  return { total, checkedIn, walkinCount, error: null }
}
