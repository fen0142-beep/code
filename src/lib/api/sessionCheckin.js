// 多場次報到、現場補報
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

// ─── Phase 5 Batch 5：多場次報到 ────────────────────────────

/**
 * 取得某場次的報到統計
 * - total：該場次的報名人數（answers.sessions[] 含此 session_id 的 registrations）
 * - checkedIn：該場次已報到人數（registration_session_checkins 命中數）
 */
export async function getSessionCheckinStats(eventId, sessionId) {
  // 1. 抓本活動所有 registrations 的 answers + source
  const { data: regs, error: rErr } = await supabase
    .from('registrations')
    .select('registration_id, answers, source')
    .eq('event_id', eventId)
  if (rErr) return { total: 0, checkedIn: 0, walkinCount: 0, error: rErr.message }

  const regsInSession = (regs || []).filter(r =>
    Array.isArray(r.answers?.sessions) &&
    r.answers.sessions.some(s => s?.session_id === sessionId)
  )
  const total = regsInSession.length
  const walkinCount = regsInSession.filter(r => r.source === 'walkin').length

  // 2. 抓 registration_session_checkins
  const { data: chk, error: cErr } = await supabase
    .from('registration_session_checkins')
    .select('reg_id')
    .eq('session_id', sessionId)
  if (cErr) return { total, checkedIn: 0, walkinCount, error: cErr.message }

  const checkedIds = new Set((chk || []).map(c => c.reg_id))
  const checkedIn = regsInSession.filter(r => checkedIds.has(r.registration_id)).length
  return { total, checkedIn, walkinCount, error: null }
}

/**
 * 查詢某場次的報名 + 報到狀態（報到頁掃 QR 用）
 *
 * 回傳 state：
 *   'not_registered'  — 學員根本沒報名此活動（紅色：尚未報名）
 *   'not_in_session'  — 報名了但沒勾此場次（紅色：⚠️ 該學員未報名此場次 → 可強制報到）
 *   'already'         — 已於 XX:XX 報到此場次（黃卡）
 *   'success'         — 未報到，可立即報到（綠卡）
 *
 * 報到頁掃完叫 checkInSession 才真的寫入 DB。
 */
export async function getRegistrationForSessionCheckin(eventId, scanned, sessionId) {
  // 先用學員編號查 registration
  let { data: reg, error } = await supabase
    .from('registrations')
    .select('registration_id, student_id, answers, approval_status, students!student_id(name)')
    .eq('event_id', eventId)
    .eq('student_id', scanned)
    .maybeSingle()
  let isGuest = false

  // 找不到學員報名 → 試訪客 registration_id
  // ⚠️ registration_id 是 uuid 型別；如果 scanned 不是 uuid（例如 9 位數學員編號），
  // 直接打 .eq('registration_id', scanned) 會被 Postgres 拒於 `invalid input syntax for type uuid`，
  // 造成原本該回 not_registered / not_in_session 的情境誤判成 error。
  // 先用 regex 判斷，不像 uuid 就跳過 fallback。
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  if (!reg && !error && UUID_RE.test(String(scanned))) {
    const guest = await supabase
      .from('registrations')
      .select('registration_id, student_id, answers, approval_status')
      .eq('event_id', eventId)
      .eq('registration_id', scanned)
      .maybeSingle()
    reg = guest.data
    error = guest.error
    isGuest = true
  }

  if (error) return { state: 'error', error: error.message }
  if (!reg)  return { state: 'not_registered', registration: null, error: null }

  // 是否勾選此場次
  const sessions = Array.isArray(reg.answers?.sessions) ? reg.answers.sessions : []
  const inSession = sessions.some(s => s?.session_id === sessionId)

  // 查此場次的報到紀錄
  const { data: chk } = await supabase
    .from('registration_session_checkins')
    .select('checked_in_at')
    .eq('reg_id', reg.registration_id)
    .eq('session_id', sessionId)
    .maybeSingle()

  const name = isGuest
    ? (reg.answers?.host_name
        ? `${reg.answers?.guest_name ?? '訪客'}（${reg.answers.host_name} 親友）`
        : (reg.answers?.guest_name ?? '訪客'))
    : (reg.students?.name ?? scanned)

  if (chk) {
    return {
      state: 'already',
      registration: reg,
      name,
      isGuest,
      checkedInAt: chk.checked_in_at,
      error: null,
    }
  }
  if (!inSession) {
    return {
      state: 'not_in_session',
      registration: reg,
      name,
      isGuest,
      error: null,
    }
  }
  return {
    state: 'success',
    registration: reg,
    name,
    isGuest,
    error: null,
  }
}

/**
 * 場次報到：INSERT registration_session_checkins
 */
export async function checkInSession(regId, sessionId) {
  const { error } = await supabase
    .from('registration_session_checkins')
    .insert({ reg_id: regId, session_id: sessionId })
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 撈整個活動的場次報到紀錄（多場次活動名單頁用）
 * 回傳：[{ reg_id, session_id, checked_in_at }, ...]
 * 呼叫端可用 reg_id 分組掛到每筆 registration 上
 */
export async function getEventSessionCheckins(eventId) {
  // 先撈本活動的 session_id 清單
  const { data: ss } = await supabase
    .from('event_sessions')
    .select('session_id')
    .eq('event_id', eventId)
  const sids = (ss || []).map(s => s.session_id)
  if (sids.length === 0) return { checkins: [], error: null }

  const { data, error } = await supabase
    .from('registration_session_checkins')
    .select('reg_id, session_id, checked_in_at')
    .in('session_id', sids)
  if (error) return { checkins: [], error: error.message }
  return { checkins: data || [], error: null }
}

/**
 * 場次取消報到：DELETE
 */
export async function uncheckInSession(regId, sessionId) {
  const { error } = await supabase
    .from('registration_session_checkins')
    .delete()
    .eq('reg_id', regId)
    .eq('session_id', sessionId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

// ─── 現場補報（報到頁紅卡）─────────────────────────────────

/**
 * 現場補報：報到頁紅卡按「現場報名」時呼叫
 * 寫一筆 registration（source='walkin'）+ 自動報到
 *
 * 單場活動：直接寫 checked_in_at
 * 多場活動：把 sessionId push 進 answers.sessions，並另寫一筆 registration_session_checkins
 *
 * @param {string}  eventId
 * @param {string}  studentId   學員編號（必填，只支援已建檔學員）
 * @param {object}  opts
 * @param {boolean} [opts.isMulti=false]  多場次活動旗標
 * @param {string}  [opts.sessionId]      多場次活動 - 補報此場次
 * @param {string}  [opts.terminal='walkin-checkin']  裝置識別
 */
export async function walkinRegister(eventId, studentId, opts = {}) {
  const { isMulti = false, sessionId, terminal = 'walkin-checkin' } = opts
  if (isMulti && !sessionId) {
    return { success: false, registration: null, error: 'sessionId required for multi-session event' }
  }
  const row = {
    event_id: eventId,
    student_id: studentId,
    answers: isMulti ? { sessions: [{ session_id: sessionId }] } : {},
    source: 'walkin',
    terminal,
  }
  // 單場活動：直接打卡
  if (!isMulti) {
    row.checked_in_at = new Date().toISOString()
  }
  const { data: reg, error } = await supabase
    .from('registrations')
    .insert(row)
    .select('registration_id')
    .single()
  if (error) return { success: false, registration: null, error: error.message }

  // 多場活動：另寫 session_checkin
  if (isMulti) {
    const { error: chkErr } = await supabase
      .from('registration_session_checkins')
      .insert({ reg_id: reg.registration_id, session_id: sessionId })
    if (chkErr) {
      return { success: false, registration: reg, error: chkErr.message }
    }
  }
  return { success: true, registration: reg, error: null }
}

/**
 * 多場次 not_in_session 紅卡按「現場補報此場次」：
 * - 把 sessionId push 進現有 registration 的 answers.sessions（保留其他欄位）
 * - 同時寫 registration_session_checkins（自動打卡）
 *
 * 用於：學員報過此活動但沒勾這場、人卻來了的情境。
 */
export async function walkinAddSession(regId, sessionId, currentAnswers = {}) {
  const sessions = Array.isArray(currentAnswers?.sessions) ? [...currentAnswers.sessions] : []
  if (!sessions.some(s => s?.session_id === sessionId)) {
    sessions.push({ session_id: sessionId })
  }
  const nextAnswers = { ...currentAnswers, sessions }

  const { error: uErr } = await supabase
    .from('registrations')
    .update({ answers: nextAnswers })
    .eq('registration_id', regId)
  if (uErr) return { success: false, error: uErr.message }

  const { error: chkErr } = await supabase
    .from('registration_session_checkins')
    .insert({ reg_id: regId, session_id: sessionId })
  // duplicate（已經報到過）不視為錯誤
  if (chkErr && !String(chkErr.message).toLowerCase().includes('duplicate')) {
    return { success: false, error: chkErr.message }
  }
  return { success: true, error: null }
}
