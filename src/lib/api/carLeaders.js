// 總領隊、小車領隊
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

/**
 * 取得活動的總領隊（type = 'all'）
 */
export async function getHeadLeader(eventId) {
  const { data, error } = await supabase
    .from('head_leader')
    .select('registration_id, access_token')
    .eq('event_id', eventId)
    .eq('type', 'all')
    .single()

  if (error) {
    if (error.code === 'PGRST116') return { headLeader: null, error: null }
    return { headLeader: null, error: error.message }
  }
  return { headLeader: data, error: null }
}

/**
 * 取得活動的小車領隊（type = 'small_car'）— 回第一位（向後相容）
 * 多領隊請改用 getSmallCarLeaders
 */
export async function getSmallCarLeader(eventId) {
  const { headLeaders } = await getSmallCarLeaders(eventId)
  if (!headLeaders || headLeaders.length === 0) return { headLeader: null, error: null }
  return { headLeader: headLeaders[0], error: null }
}

/**
 * 取得活動的所有小車領隊（多選版）
 */
export async function getSmallCarLeaders(eventId) {
  const { data, error } = await supabase
    .from('head_leader')
    .select('registration_id, access_token, service_date')
    .eq('event_id', eventId)
    .eq('type', 'small_car')
  if (error) return { headLeaders: [], error: error.message }
  return { headLeaders: data || [], error: null }
}

/**
 * 設定（或更新）活動的總領隊
 *
 * 注意：5/13 Phase 2 補強後，head_leader 的 unique 從 (event_id,type)
 * 改成 (event_id,type,registration_id)（為了讓小車多領隊）。
 * 舊的 upsert + onConflict:'event_id,type' 會撞「no unique constraint matching ON CONFLICT」。
 * 改成「先刪後插」維持「同活動只能有一位總領隊」的語意。
 */
export async function setHeadLeader(eventId, registrationId) {
  if (!eventId) return { success: false, error: 'eventId required' }

  // 先刪掉此活動所有 type='all' 的紀錄（同活動只會有一位總領隊）
  const { error: delErr } = await supabase
    .from('head_leader')
    .delete()
    .eq('event_id', eventId)
    .eq('type', 'all')
  if (delErr) return { success: false, error: delErr.message }

  // 清空就結束（沒指定總領隊）
  if (!registrationId) return { success: true, error: null }

  const { error: insErr } = await supabase
    .from('head_leader')
    .insert({ event_id: eventId, registration_id: registrationId, type: 'all' })
  if (insErr) return { success: false, error: insErr.message }
  return { success: true, error: null }
}

/**
 * 設定（或更新）活動的小車領隊（單一向後相容包裝）
 */
export async function setSmallCarLeader(eventId, registrationId) {
  if (!registrationId) return setSmallCarLeaders(eventId, [])
  return setSmallCarLeaders(eventId, [{ registration_id: registrationId, service_date: null }])
}

/**
 * 全量替換活動的小車領隊清單（多選版）
 * @param {string} eventId
 * @param {{registration_id: string, service_date: (string|null)}[]} leaders
 *   registration_id 必填；service_date 選填（'YYYY-MM-DD'），null/未填＝不限定日期（原本行為）
 */
export async function setSmallCarLeaders(eventId, leaders = []) {
  // 全量替換：先刪後插
  const { error: delErr } = await supabase
    .from('head_leader')
    .delete()
    .eq('event_id', eventId)
    .eq('type', 'small_car')
  if (delErr) return { success: false, error: delErr.message }

  if (!leaders || leaders.length === 0) {
    return { success: true, error: null }
  }

  // 去重（同一人只留一筆）
  const seen = new Set()
  const rows = []
  for (const l of leaders) {
    const rid = l?.registration_id
    if (!rid || seen.has(rid)) continue
    seen.add(rid)
    rows.push({
      event_id: eventId,
      registration_id: rid,
      type: 'small_car',
      service_date: l.service_date || null,
    })
  }
  if (rows.length === 0) return { success: true, error: null }

  const { error: insErr } = await supabase
    .from('head_leader')
    .insert(rows)
  if (insErr) return { success: false, error: insErr.message }
  return { success: true, error: null }
}
