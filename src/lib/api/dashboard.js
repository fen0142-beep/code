// 職責：綜合看板的資料庫存取（推動看板、分享看板、班級幹部）。
// 統計怎麼算不在這裡，一律交給 src/lib/dashboard/stats.js。
// 回傳格式比照其他 api 檔：{ 資料, error }，error 為字串或 null（畫面只顯示白話訊息，不顯示原文）。
import { supabase } from './client'

// ─── 推動看板（後台，管理員）──────────────────────────────

/** 後台看板資料：admin_get_dashboard（資料庫端也會檢查是否為管理員） */
export async function getAdminDashboard(eventId) {
  const { data, error } = await supabase.rpc('admin_get_dashboard', { p_event_id: eventId })
  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

// ─── 分享看板網址 ─────────────────────────────────────────

/** 目前有效的分享網址（revoked_at IS NULL）；沒有回 link: null */
export async function getShareLink() {
  const { data, error } = await supabase
    .from('dashboard_share_links')
    .select('token, created_at')
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) return { link: null, error: error.message }
  return { link: data?.[0] || null, error: null }
}

/** 作廢舊網址並產生新的：admin_regenerate_dashboard_share_link → { token, created_at } */
export async function regenerateShareLink() {
  const { data, error } = await supabase.rpc('admin_regenerate_dashboard_share_link')
  if (error) return { link: null, error: error.message }
  return { link: data, error: null }
}

// ─── 分享看板頁（不用登入；第 3 批 PublicDashboardPage 使用）────

/** { valid, events: [{ event_id, name, date_start, date_end }] } */
export async function getPublicDashboardList(token) {
  const { data, error } = await supabase.rpc('public_dashboard_list', { p_token: token })
  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

/** { valid, ...dashboard_event_data, compare, cross_class_counts } */
export async function getPublicDashboardEvent(token, eventId) {
  const { data, error } = await supabase.rpc('public_dashboard_event', { p_token: token, p_event_id: eventId })
  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

// ─── 班級幹部（class_leaders；group_name 為 null＝班長，有值＝該組學長）────

/** 全部幹部職務：[{ id, student_id, class_name, group_name }] */
export async function getClassLeaders() {
  const { data, error } = await supabase
    .from('class_leaders')
    .select('id, student_id, class_name, group_name')
    .order('class_name')
  if (error) return { leaders: [], error: error.message }
  return { leaders: data || [], error: null }
}

const roleKey = l => `${l.student_id}|${l.group_name || ''}`

/**
 * 儲存某一班的幹部：只刪「畫面上移除的」、只新增「畫面上新加的」，
 * 不整班先刪再重建（中途失敗也不會把職務洗光）。
 * leaders：[{ student_id, group_name }]（group_name 為 null＝班長）
 */
export async function saveClassLeaders(className, leaders) {
  const { data: current, error: readErr } = await supabase
    .from('class_leaders')
    .select('id, student_id, group_name')
    .eq('class_name', className)
  if (readErr) return { success: false, error: readErr.message }

  const wanted = new Map()
  for (const l of leaders || []) {
    const row = { student_id: l.student_id, class_name: className, group_name: l.group_name || null }
    wanted.set(roleKey(row), row)
  }
  const existing = new Set((current || []).map(roleKey))
  const toDelete = (current || []).filter(c => !wanted.has(roleKey(c))).map(c => c.id)
  const toInsert = [...wanted.values()].filter(r => !existing.has(roleKey(r)))

  if (toInsert.length) {
    const { error } = await supabase.from('class_leaders').insert(toInsert)
    if (error) return { success: false, error: error.message }
  }
  if (toDelete.length) {
    const { error } = await supabase.from('class_leaders').delete().in('id', toDelete)
    if (error) return { success: false, error: error.message }
  }
  return { success: true, error: null, inserted: toInsert.length, deleted: toDelete.length }
}
