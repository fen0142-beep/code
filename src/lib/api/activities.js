// 活動介紹頁（公開）
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase, CANARY_EVENT_ID } from './client'

// ─── 活動介紹頁（公開） ─────────────────────────────────────

/** 取得所有顯示在 /activities 頁的活動（依開始日期排序） */
export async function getPublicActivities() {
  const today = new Date().toISOString().slice(0, 10)
  const { data, error } = await supabase
    .from('events')
    .select('event_id, name, date_start, date_end, location, location_tag, status, locked, volunteer_open, offline_registration, cover_image_url, cover_image_position, description, related_links, show_on_activities, needs_mountain_approval, approval_rejected_text')
    .eq('show_on_activities', true)
    .neq('event_id', CANARY_EVENT_ID) // 排除 canary 監控假活動，防呆（canary 目前預設不會勾 show_on_activities，但保險起見一併排除）
    .or(`date_end.is.null,date_end.gte.${today}`)
    .is('archived_at', null) // 已封存的活動不出現在公開活動頁（2026-12-07）
    .order('date_start', { ascending: true })
  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

/** 取得單一公開活動詳情 */
export async function getPublicActivity(eventId) {
  const { data, error } = await supabase
    .from('events')
    .select('event_id, name, date_start, date_end, location, location_tag, status, locked, volunteer_open, offline_registration, cover_image_url, cover_image_position, description, related_links, needs_mountain_approval, approval_rejected_text')
    .eq('event_id', eventId)
    .single()
  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

/** 上傳活動封面圖片到 Supabase Storage，回傳公開 URL */
export async function uploadEventCoverImage(eventId, file) {
  const ext = file.name.split('.').pop()
  const path = `${eventId}/cover.${ext}`
  const { error: upErr } = await supabase.storage
    .from('event-covers')
    .upload(path, file, { upsert: true, contentType: file.type })
  if (upErr) return { url: null, error: upErr.message }
  const { data } = supabase.storage.from('event-covers').getPublicUrl(path)
  const url = `${data.publicUrl}?t=${Date.now()}`
  return { url, error: null }
}
