// 多場次報名：場次、場次共用子欄位
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'

// ─── Phase 5：多場次報名 ───────────────────────────────────

export async function getEventSessions(eventId) {
  const { data, error } = await supabase
    .from('event_sessions')
    .select('*')
    .eq('event_id', eventId)
    .order('sort_order', { ascending: true })
  if (error) return { sessions: [], error: error.message }
  return { sessions: data || [], error: null }
}

/**
 * 保留既有 session_id（避免報名紀錄裡的 session_id 失效）
 * - 有 session_id 的：UPDATE（保留 UUID）
 * - 沒有 session_id 的：INSERT（新場次）
 * - 原本有、現在移除的：DELETE
 */
export async function saveEventSessions(eventId, sessions) {
  // 區分新舊
  const existingSessions = sessions.filter(s => s.session_id)
  const newSessions      = sessions.filter(s => !s.session_id)
  const keepIds          = new Set(existingSessions.map(s => s.session_id))

  // 1. 刪除被移除的場次
  const { data: dbRows } = await supabase
    .from('event_sessions').select('session_id').eq('event_id', eventId)
  const toDelete = (dbRows || []).map(r => r.session_id).filter(id => !keepIds.has(id))
  if (toDelete.length > 0) {
    const { error: delErr } = await supabase
      .from('event_sessions').delete().in('session_id', toDelete)
    if (delErr) return { success: false, error: delErr.message }
  }

  // 2. UPDATE 既有場次（含 sort_order）
  for (const s of existingSessions) {
    const idx = sessions.indexOf(s)
    const { error: upErr } = await supabase
      .from('event_sessions')
      .update({
        date: s.date, time_period: s.time_period,
        dharma_name: s.dharma_name || null,
        time_start: s.time_start || null,
        time_end: s.time_end || null,
        sort_order: idx,
      })
      .eq('session_id', s.session_id)
    if (upErr) return { success: false, error: upErr.message }
  }

  // 3. INSERT 新場次
  if (newSessions.length > 0) {
    const rows = newSessions.map(s => ({
      event_id: eventId,
      date: s.date, time_period: s.time_period,
      dharma_name: s.dharma_name || null,
      time_start: s.time_start || null,
      time_end: s.time_end || null,
      sort_order: sessions.indexOf(s),
    }))
    const { error: insErr } = await supabase.from('event_sessions').insert(rows)
    if (insErr) return { success: false, error: insErr.message }
  }

  return { success: true }
}

// ─── Phase 5：場次共用子欄位（event_session_fields）───────
// 多場次活動每場下方共用的子欄位（例：午齋、停車…）

export async function getEventSessionFields(eventId) {
  const { data, error } = await supabase
    .from('event_session_fields')
    .select('*')
    .eq('event_id', eventId)
    .order('sort_order', { ascending: true })
  if (error) return { fields: [], error: error.message }
  return { fields: data || [], error: null }
}

/**
 * 全量覆蓋儲存（先 delete 再 insert，沿用 event_fields pattern）
 * field 結構：{ field_key, field_label, field_type, options, show_if_period, required }
 * show_if_period：array，空 = 所有時段都顯示
 */
export async function saveEventSessionFields(eventId, fields) {
  const { error: delErr } = await supabase
    .from('event_session_fields')
    .delete()
    .eq('event_id', eventId)
  if (delErr) return { success: false, error: delErr.message }

  if (!fields || fields.length === 0) return { success: true, error: null }

  const rows = fields.map((f, i) => ({
    event_id: eventId,
    field_key: f.field_key,
    field_label: f.field_label,
    field_type: f.field_type || 'radio',
    options: f.options || [],
    show_if_period: f.show_if_period || [],
    show_if_session_ids: f.show_if_session_ids || [],
    sort_order: i + 1,
    required: f.required ?? true,
    dashboard_role: f.dashboard_role || null,
    option_meta: f.option_meta || null,
  }))
  const { error: insErr } = await supabase
    .from('event_session_fields')
    .insert(rows)
  if (insErr) return { success: false, error: insErr.message }
  return { success: true, error: null }
}
