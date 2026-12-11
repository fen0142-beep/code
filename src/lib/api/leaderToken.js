// 領隊／坡務報到頁（公開，token 驗證）
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

// ─── 領隊報到頁（公開，token 驗證）────────────────────────────

/**
 * 用車輛 access_token 取得車輛資料（含成員報到狀態）
 * 公開頁面使用，不需登入
 */
export async function getCarByToken(token) {
  const { data, error } = await supabase.rpc('get_car_by_token', { p_token: token })

  if (error) return { car: null, error: error.message }
  if (!data) return { car: null, error: 'NOT_FOUND' }
  return { car: data, error: null }
}

/**
 * 用坡務 access_token 取得坡務資料（含成員姓名/性別/上山車次）
 * 公開頁面使用，不需登入（小組長免登入報到頁 /chore-checkin/:token）
 */
export async function getChoreByToken(token) {
  const { data, error } = await supabase.rpc('get_chore_by_token', { p_token: token })

  if (error) return { chore: null, error: error.message }
  if (!data) return { chore: null, error: 'NOT_FOUND' }
  return { chore: data, error: null }
}

/**
 * 找出這個活動中，給定 registration_id 們作為領隊的所有車
 * 用於領隊報到頁顯示「切換到另一方向」Tab
 * 公開頁面使用，不需登入
 *
 * 兩步驟做：先用 leaderRegIds 找 car_id，再用 car_id 撈完整車輛資料
 * （避免用 PostgREST nested filter 在 anon RLS 下踩坑）
 */
export async function getLinkedCarsForLeader(token, leaderRegIds) {
  if (!leaderRegIds || leaderRegIds.length === 0) return { cars: [], error: null }

  // Step 1: find car_ids where these registrations are leaders (car_leaders has no sensitive data)
  const { data: leaderRows, error: lErr } = await supabase
    .from('car_leaders')
    .select('car_id')
    .in('registration_id', leaderRegIds)

  if (lErr) return { cars: [], error: lErr.message }
  const carIds = [...new Set((leaderRows ?? []).map(r => r.car_id).filter(Boolean))]
  if (carIds.length === 0) return { cars: [], error: null }

  // Step 2: RPC verifies token server-side before returning data
  const { data, error } = await supabase.rpc('get_leader_cars', {
    p_token: token,
    p_car_ids: carIds,
  })

  if (error) return { cars: [], error: error.message }
  return { cars: data ?? [], error: null }
}

/**
 * 用總領隊 access_token 取得活動資料
 * 公開頁面使用，不需登入
 * 走 SECURITY DEFINER RPC（含「活動已結束回傳 NULL」判斷），取代直接查 head_leader 表
 */
export async function getHeadLeaderByToken(token) {
  const { data, error } = await supabase.rpc('get_head_leader_by_token', { p_token: token })

  if (error) return { headLeader: null, error: error.message }
  if (!data) return { headLeader: null, error: 'NOT_FOUND' }
  return { headLeader: data, error: null }
}

/**
 * 判斷 token（car_assignments / head_leader / chores 任一張表）是否因活動已結束而被鎖住
 * 用於公開報到頁「查無資料」時，區分「單純無效」與「活動已結束」兩種訊息
 */
export async function isTokenExpired(token) {
  const { data, error } = await supabase.rpc('is_token_expired', { p_token: token })
  if (error) return false
  return !!data
}

/**
 * 取得活動所有車的報到進度＋（總領隊才需要的）全部報名資料
 * 供總領隊看板／小車領隊看板共用，走 SECURITY DEFINER RPC（get_all_cars_progress_by_token），
 * 用 head_leader.access_token 驗證身份＋活動未過期，取代直接查 car_assignments/registrations 表——
 * 這兩張表的 anon 直接讀取政策已於 fix_car_token_security.sql 移除，直查會一律回傳空結果
 * @param {string} token 總領隊或小車領隊看板自己的 access_token
 * @returns {{ cars: object[], regs: object[], error: string|null }}
 */
export async function getAllCarsProgressByToken(token) {
  const { data, error } = await supabase.rpc('get_all_cars_progress_by_token', { p_token: token })
  if (error || !data) return { cars: [], regs: [], error: error?.message ?? null }
  return { cars: data.cars ?? [], regs: data.regs ?? [], error: null }
}

/**
 * 更新個人提前/延後 override（主要供「其他交通」的人勾選用）
 * @param {string} regId
 * @param {'pre_depart_override'|'late_return_override'} field
 * @param {boolean} value
 */
export async function setTransportOverride(regId, field, value) {
  if (field !== 'pre_depart_override' && field !== 'late_return_override') {
    return { success: false, error: 'invalid field' }
  }
  const { error } = await supabase
    .from('registrations')
    .update({ [field]: !!value })
    .eq('registration_id', regId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 根據學員 QR code（student_id）找出該學員在有效活動中的領隊角色
 * 用於 /leader 掃卡入口頁
 * 回傳 roles 陣列，每筆包含 { type, token, eventId, eventName, carName? }
 *
 * 2026-07-16 改走 SECURITY DEFINER RPC（find_leader_by_student_id_public）：
 * 原本直接查 registrations / car_leaders / car_assignments / head_leader
 * 四張表，但 registrations、car_assignments 的 anon SELECT 政策已在
 * 6 月健檢移除，anon 身份完全查不到資料，導致任何領隊刷卡都誤判成
 * 「你不是本次活動的領隊」。詳見 sql/fix_leader_scan_rpc.sql。
 */
export async function findLeaderByStudentId(studentId) {
  const { data, error } = await supabase.rpc('find_leader_by_student_id_public', {
    p_student_id: studentId,
  })

  if (error || !data?.length) return { roles: [] }

  const roles = data.map(row => ({
    type: row.role_type,       // 'car' | 'all' | 'small_car'
    token: row.token,
    eventId: row.event_id,
    eventName: row.event_name,
    carName: row.car_name,
    direction: row.direction ?? 'down',
  }))

  return { roles }
}
