// 訪客報名、刪除／取消報名、異動追蹤
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

// ─── 訪客報名（後台）────────────────────────────────────────

/**
 * 後台手動新增訪客報名
 */
export async function createGuestRegistration(eventId, guestName, answers, isDriver = false, guestPhone = '') {
  // 2026-08-30 修：跟前台親友代報（submitFriendRegistration）的 answers 結構保持一致，
  // 補上可選的 guest_phone——原本後台「＋新增訪客」完全沒有電話欄位，導致同樣是訪客，
  // 資料結構卻不一致（前台代報的人有 guest_phone、後台手動加的人沒有）。
  const allAnswers = { guest_name: guestName, ...(guestPhone ? { guest_phone: guestPhone } : {}), ...answers }
  const { data, error } = await supabase
    .from('registrations')
    .insert({
      event_id: eventId,
      student_id: null,
      answers: allAnswers,
      terminal: 'admin-guest',
      is_driver: !!isDriver,
    })
    .select('registration_id')
    .single()

  if (error) return { registrationId: null, error: error.message }
  return { registrationId: data.registration_id, error: null }
}

// ─── 學員管理（後台）────────────────────────────────────────

/**
 * 刪除報名紀錄（後台管理用）
 */
export async function deleteRegistration(registrationId) {
  const { error } = await supabase
    .from('registrations')
    .delete()
    .eq('registration_id', registrationId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 前台取消報名（anon 用）
 * 走 SECURITY DEFINER RPC 繞過 RLS（anon 已無直接 DELETE 權限）
 */
export async function kioskCancelRegistration(registrationId) {
  const { data, error } = await supabase.rpc('kiosk_cancel_registration', {
    p_registration_id: registrationId,
  })
  if (error) return { success: false, error: error.message }
  if (data?.success === false) return { success: false, error: data.error }
  return { success: true, error: null }
}

// ─── 異動追蹤 ───────────────────────────────────────────────

/**
 * 記錄報名異動（不阻斷主流程，失敗只 console.warn）
 * studentId：被異動者的學員編號（訪客傳 null）；hostStudentId：親友代報者的學員編號。
 * 這兩欄讓綜合看板判斷「取消後有沒有再報名回來」（需先跑 sql/add_dashboard_and_class_leaders.sql）。
 */
export async function logRegistrationChange({
  registrationId, eventId, eventName, studentName,
  changeType, oldAnswers, newAnswers,
  studentId, hostStudentId,
}) {
  const { error } = await supabase
    .from('registration_changes')
    .insert({
      registration_id: registrationId ?? null,
      event_id: eventId,
      event_name: eventName ?? '',
      student_name: studentName ?? '',
      change_type: changeType,
      old_answers: oldAnswers ?? null,
      new_answers: newAnswers ?? null,
      student_id: studentId ?? null,
      host_student_id: hostStudentId ?? null,
    })
  if (error) console.warn('[logRegistrationChange]', error.message)
}

/**
 * 取得活動的所有異動紀錄（後台用）
 */
export async function getEventChanges(eventId) {
  const { data, error } = await supabase
    .from('registration_changes')
    .select('*')
    .eq('event_id', eventId)
    .order('changed_at', { ascending: false })
  if (error) return { changes: [], error: error.message }
  return { changes: data || [], error: null }
}

/**
 * 排車頁「排車後異動提醒」按「已確認」：把指定的異動紀錄標記 car_acked_at = now()
 * 只寫 registration_changes，不動任何車輛資料
 * @param {string[]} changeIds registration_changes.id
 */
export async function ackCarChanges(changeIds) {
  const ids = [...new Set((changeIds ?? []).filter(Boolean))]
  if (ids.length === 0) return { success: true, error: null }
  const { error } = await supabase
    .from('registration_changes')
    .update({ car_acked_at: new Date().toISOString() })
    .in('id', ids)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 記錄匯出時間點
 */
export async function recordExportTime(eventId) {
  const { error } = await supabase
    .from('events')
    .update({ last_exported_at: new Date().toISOString() })
    .eq('event_id', eventId)
  if (error) console.warn('[recordExportTime]', error.message)
}

// ─── 學員管理（後台）────────────────────────────────────────
