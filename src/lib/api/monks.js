// 法師管理
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

// ─── 法師管理（後台）────────────────────────────────────────

/**
 * 取得法師名單（預設只取 active=true）
 */
export async function getMonks(includeInactive = false) {
  let query = supabase
    .from('temple_monks')
    .select('id, name, notes, active, created_at')
    .order('created_at', { ascending: true })

  if (!includeInactive) query = query.eq('active', true)

  const { data, error } = await query
  if (error) return { monks: [], error: error.message }
  return { monks: data || [], error: null }
}

/**
 * 新增法師
 */
export async function createMonk(name, notes) {
  const { data, error } = await supabase
    .from('temple_monks')
    .insert({ name, notes: notes || null })
    .select('id')
    .single()
  if (error) return { success: false, error: error.message }
  return { success: true, id: data.id, error: null }
}

/**
 * 更新法師資料
 */
export async function updateMonk(id, { name, notes, active }) {
  const fields = {}
  if (name     !== undefined) fields.name   = name
  if (notes    !== undefined) fields.notes  = notes || null
  if (active   !== undefined) fields.active = active

  const { error } = await supabase
    .from('temple_monks')
    .update(fields)
    .eq('id', id)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 刪除法師（硬刪除，car_monks 會 CASCADE 清除）
 */
export async function deleteMonk(id) {
  const { error } = await supabase
    .from('temple_monks')
    .delete()
    .eq('id', id)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 法師報到（更新 car_monks.checked_in_at）
 */
export async function checkInMonk(token, carMonkId) {
  const { error } = await supabase.rpc('checkin_car_monk', {
    p_token: token,
    p_car_monk_id: carMonkId,
    p_check_in: true,
  })
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 取消法師報到
 */
export async function uncheckInMonk(token, carMonkId) {
  const { error } = await supabase.rpc('checkin_car_monk', {
    p_token: token,
    p_car_monk_id: carMonkId,
    p_check_in: false,
  })
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}
