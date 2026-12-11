// 前台：活動查詢、學員查詢、報名、親友代報
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase, CANARY_EVENT_ID } from './client'

// ─── 活動查詢（前台）────────────────────────────────────────

/**
 * 取得所有 active 活動，每場附帶動態欄位
 * @returns {{ events: Array<{event, fields}>, error: string|null }}
 */
export async function getActiveEvents() {
  const { data: events, error: eventErr } = await supabase
    .from('events')
    .select('*')
    .eq('status', 'active')
    .neq('kiosk_open', false)
    .neq('event_id', CANARY_EVENT_ID) // 排除 canary 監控假活動，前台不應顯示
    .gte('date_end', new Date().toISOString().slice(0, 10))
    .order('date_start', { ascending: true })

  if (eventErr) return { events: [], error: eventErr.message }
  if (!events || events.length === 0) return { events: [], error: null }

  // 同時撈所有活動的欄位
  const { data: allFields, error: fieldErr } = await supabase
    .from('event_fields')
    .select('*')
    .in('event_id', events.map(e => e.event_id))
    .order('sort_order', { ascending: true })

  if (fieldErr) return { events: [], error: fieldErr.message }

  const fieldsMap = {}
  for (const f of (allFields || [])) {
    if (!fieldsMap[f.event_id]) fieldsMap[f.event_id] = []
    fieldsMap[f.event_id].push(f)
  }

  // 多場次活動：一併撈 event_sessions 與場次共用子欄位
  const multiIds = events.filter(e => e.multi_session).map(e => e.event_id)
  let sessionsMap = {}
  let sessionFieldsMap = {}
  if (multiIds.length > 0) {
    const { data: allSessions } = await supabase
      .from('event_sessions')
      .select('*')
      .in('event_id', multiIds)
      .order('sort_order', { ascending: true })
    for (const s of (allSessions || [])) {
      if (!sessionsMap[s.event_id]) sessionsMap[s.event_id] = []
      sessionsMap[s.event_id].push(s)
    }

    const { data: allSessionFields } = await supabase
      .from('event_session_fields')
      .select('*')
      .in('event_id', multiIds)
      .order('sort_order', { ascending: true })
    for (const f of (allSessionFields || [])) {
      if (!sessionFieldsMap[f.event_id]) sessionFieldsMap[f.event_id] = []
      sessionFieldsMap[f.event_id].push(f)
    }
  }

  return {
    events: events.map(ev => ({
      event: ev,
      fields: fieldsMap[ev.event_id] || [],
      sessions: sessionsMap[ev.event_id] || [],
      sessionFields: sessionFieldsMap[ev.event_id] || [],
    })),
    error: null,
  }
}

/**
 * 取得學員代報過的親友報名（host_student_id 指向該學員）
 * 前台 OverviewScreen 顯示「您代報的親友」列表用
 * @returns {{ registrations: Array, error: string|null }}
 *   每筆含：registration_id, event_id, answers, registered_at, updated_at
 */
export async function getFriendRegistrationsByHost(studentId, eventIds) {
  if (!studentId) return { registrations: [], error: null }
  const ids = (eventIds && eventIds.length > 0) ? eventIds : []
  if (ids.length === 0) return { registrations: [], error: null }

  const { data, error } = await supabase
    .rpc('kiosk_get_registrations_for_student', {
      p_student_id: studentId,
      p_event_ids:  ids,
    })

  if (error) return { registrations: [], error: error.message }

  // 只回傳「代報者」是此學員的記錄（host_student_id = studentId）
  const regs = (data || [])
    .filter(r => r.host_student_id === studentId)
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
  return { registrations: regs, error: null }
}

/**
 * 取得學員在多場活動中的報名狀態
 * @returns {{ [eventId]: registration|null }}
 */
export async function getStudentEventStatuses(studentId, eventIds) {
  if (!eventIds.length) return { map: {}, error: null }

  const { data, error } = await supabase
    .rpc('kiosk_get_registrations_for_student', {
      p_student_id: studentId,
      p_event_ids:  eventIds,
    })

  if (error) {
    console.error('[getStudentEventStatuses] error:', error)
    return { map: {}, error: error.message }
  }

  // 只取「學員本人」的報名（student_id = studentId），不含代報親友記錄
  const map = {}
  for (const id of eventIds) map[id] = null
  for (const r of (data || [])) {
    if (r.student_id === studentId) map[r.event_id] = r
  }
  return { map, error: null }
}

/**
 * 查詢學員在指定活動中已被排入的車輛（依方向分開）
 * 用於 KioskPage 對外公開排車資訊：學員刷卡後可看到自己上下山的車次
 *
 * @param {string[]} eventIds       要查的活動 ID 清單（通常只有 show_transport_to_public=true 的活動）
 * @param {string[]} registrationIds 該學員的 registration_id 清單
 * @returns {{ map: { [eventId]: { up?: {car_name,car_type,display}, down?: {car_name,car_type,display} } }, error: string|null }}
 *   display 為「顯示用字串」：大車用 car_name（例：第 1 車）；小車優先用司機車牌，無車牌則 fallback car_name
 */
export async function getStudentCarAssignments(eventIds, registrationIds) {
  if (!eventIds || !eventIds.length || !registrationIds || !registrationIds.length) {
    return { map: {}, error: null }
  }

  // 1. 抓學員所在的 car_members
  const { data: members, error: mErr } = await supabase
    .from('car_members')
    .select('car_id, registration_id')
    .in('registration_id', registrationIds)

  if (mErr) return { map: {}, error: mErr.message }
  if (!members || members.length === 0) return { map: {}, error: null }

  const carIds = [...new Set(members.map(m => m.car_id))]

  // 2. 抓對應 car_assignments（過濾活動）
  const { data: cars, error: cErr } = await supabase
    .from('car_assignments')
    .select('car_id, event_id, direction, car_name, car_type, note')
    .in('car_id', carIds)
    .in('event_id', eventIds)

  if (cErr) return { map: {}, error: cErr.message }
  if (!cars || cars.length === 0) return { map: {}, error: null }

  // 3. 小車：抓司機 (note=司機 registration_id) 的 plate_up / plate_down
  const smallDriverRegIds = [
    ...new Set(cars.filter(c => c.car_type === 'small' && c.note).map(c => c.note)),
  ]
  const plateMap = {}
  if (smallDriverRegIds.length > 0) {
    const { data: drivers } = await supabase
      .from('registrations')
      .select('registration_id, answers')
      .in('registration_id', smallDriverRegIds)
    for (const d of (drivers || [])) {
      plateMap[d.registration_id] = {
        up:   d.answers?.plate_up   || '',
        down: d.answers?.plate_down || '',
      }
    }
  }

  // 4. 組 map
  const map = {}
  for (const c of cars) {
    if (!map[c.event_id]) map[c.event_id] = {}
    const dir = c.direction || 'down'
    let display = c.car_name
    if (c.car_type === 'small') {
      const plate = plateMap[c.note]?.[dir]
      if (plate) display = plate
    }
    map[c.event_id][dir] = {
      car_name:  c.car_name,
      car_type:  c.car_type,
      display,
    }
  }
  return { map, error: null }
}

// ─── 學員查詢（前台）────────────────────────────────────────

/**
 * 用學員編號查詢學員資料（含班別）
 * 合併為單一查詢（原本兩次串行 → 一次搞定），減少往返延遲
 */
export async function getStudentById(studentId) {
  const { data, error } = await supabase
    .rpc('get_student_by_qr', { code: studentId })

  if (error) {
    return { student: null, classes: [], error: error.message }
  }

  if (!data || data.length === 0) {
    return { student: null, classes: [], error: 'NOT_FOUND' }
  }

  const row = data[0]
  const classes = row.student_classes || []
  const { student_classes: _, ...student } = row

  return { student, classes, error: null }
}

// ─── 報名（前台）──────────────────────────────────────────

export async function checkDuplicate(eventId, studentId) {
  const { data, error } = await supabase
    .rpc('kiosk_get_registrations_for_student', {
      p_student_id: studentId,
      p_event_ids:  [eventId],
    })

  if (error) return false
  // 只看學員本人的報名（不含代報親友）
  return (data || []).some(r => r.student_id === studentId)
}

export async function submitRegistration(eventId, studentId, answers, terminal = 'tablet-01', isDriver = false) {
  const { data, error } = await supabase.rpc('kiosk_submit_registration', {
    p_event_id:  eventId,
    p_student_id: studentId,
    p_answers:   answers,
    p_terminal:  terminal,
    p_is_driver: !!isDriver,
  })
  if (error) return { success: false, error: error.message }
  if (data?.success === false) return { success: false, error: data.error }
  return { success: true, error: null, registrationId: data?.registration_id ?? null }
}

export async function getRegistration(eventId, studentId) {
  const { data, error } = await supabase
    .from('registrations')
    .select('registration_id, answers')
    .eq('event_id', eventId)
    .eq('student_id', studentId)
    .single()
  if (error) return null
  return data
}

export async function updateRegistration(registrationId, answers, isDriver = undefined, dormitoryRoom = undefined) {
  const payload = { answers }
  if (typeof isDriver === 'boolean') payload.is_driver = isDriver
  // dormitoryRoom 是 string 才處理（含空字串＝清空寮號寫回 null）；undefined 表示呼叫端沒有要動這個欄位
  if (typeof dormitoryRoom === 'string') payload.dormitory_room = dormitoryRoom.trim() || null
  const { error } = await supabase
    .from('registrations')
    .update(payload)
    .eq('registration_id', registrationId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 前台修改報名答案（anon 用）
 * 走 SECURITY DEFINER RPC 繞過 RLS（anon 已無直接 UPDATE 權限）
 */
export async function kioskUpdateRegistration(registrationId, answers, isDriver = undefined) {
  const { data, error } = await supabase.rpc('kiosk_update_registration', {
    p_registration_id: registrationId,
    p_answers: answers,
    p_is_driver: typeof isDriver === 'boolean' ? isDriver : null,
  })
  if (error) return { success: false, error: error.message }
  if (data?.success === false) return { success: false, error: data.error }
  return { success: true, error: null }
}

/**
 * 其他交通報到 / 取消報到（anon 用，CarCheckinPage token 頁）
 * 走 SECURITY DEFINER RPC 繞過 RLS（anon 已無直接 UPDATE 權限）
 */
export async function kioskCheckinOtherTransport(registrationId, direction, checkIn) {
  const { data, error } = await supabase.rpc('kiosk_checkin_other_transport', {
    p_registration_id: registrationId,
    p_direction: direction,
    p_check_in: checkIn,
  })
  if (error) return { success: false, error: error.message }
  if (data?.success === false) return { success: false, error: data.error }
  return { success: true, error: null }
}

/**
 * 只更新 is_driver 欄位（不動 answers）
 * 用途：小車配對時，師父手動指定同車號群組裡誰是主司機
 */
export async function setRegistrationIsDriver(registrationId, isDriver) {
  const { error } = await supabase
    .from('registrations')
    .update({ is_driver: !!isDriver })
    .eq('registration_id', registrationId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

// ─── 親友代報（前台）────────────────────────────────────────

/**
 * 學員代親友報名：訪客 reg（student_id=null），但 host_student_id 指向代報者
 *
 * answers 結構化儲存：
 *  - guest_name：親友姓名
 *  - host_name ：代報者姓名（取代舊版「備註: "XX 親友"」污染做法）
 *  - guest_phone：訪客電話（選填；Supabase pg_cron 在活動結束 7 天後自動清除）
 *
 * 舊版 `備註: "XX 親友"` 已停用 — 下游讀取端優先讀 host_name，並對舊資料保留 fallback。
 */
export async function submitFriendRegistration(
  eventId, hostStudentId, hostName, guestName, answers, terminal = 'tablet-01', isDriver = false, guestPhone = ''
) {
  const allAnswers = {
    guest_name: guestName,
    host_name: hostName,
    ...(guestPhone ? { guest_phone: guestPhone } : {}),
    ...answers,
  }
  const { data, error } = await supabase.rpc('kiosk_submit_friend_registration', {
    p_event_id: eventId,
    p_host_student_id: hostStudentId,
    p_answers: allAnswers,
    p_terminal: terminal,
    p_is_driver: !!isDriver,
  })
  if (error) return { registrationId: null, error: error.message }
  if (data?.success === false) return { registrationId: null, error: data.error }
  return { registrationId: data?.registration_id ?? null, error: null }
}

// ─── 刷卡頁「我負責的班級」（綜合看板 第 4 批）──────────────────

/**
 * 班長／學長負責的班（組）在進行中活動的報名狀況（只有遮名，不含完整姓名與聯絡資料）
 * 任何錯誤都不 throw：失敗回 { data: null, error }，刷卡報名流程照舊。
 * @returns {{ data: { roles: Array, missing_roles: Array }|null, error: string|null }}
 */
export async function getLeaderOverview(studentId) {
  try {
    const { data, error } = await supabase.rpc('kiosk_get_leader_overview', { p_student_id: studentId })
    if (error) return { data: null, error: error.message }
    return { data: data || null, error: null }
  } catch (e) {
    return { data: null, error: e?.message || String(e) }
  }
}
