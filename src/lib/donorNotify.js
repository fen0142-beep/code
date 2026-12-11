// 功德主通知：組訊息文字 + 呼叫 send-donor-notification Edge Function
import { supabase } from './supabase'

// 個人通知組字（純函式）放在 donors/donorMessage.js，這裡轉出，既有 import 不用改
export { buildDonorMessage, buildExtraFieldLines } from './donors/donorMessage'

/**
 * 桌長專屬：全桌名單（含桌長自己）
 * 開頭明講「您是本桌桌長」，避免收到的人不知道自己被指定為桌長
 */
export function buildTableRosterMessage({ eventName, lunchTable, names }) {
  return `【${eventName}】您是 ${lunchTable} 桌桌長\n本桌名單：${names.join('、')}（共 ${names.length} 位）`
}

/**
 * 呼叫 Edge Function 發送功德主通知
 * @param {{ eventId: string, items: Array<{ donor_id: string, student_id: string|null, name: string, message_text: string }> }} params
 *   items：一位功德主可能出現兩筆（個人通知 + 桌長額外的全桌名單通知）
 * @returns {{ success: boolean, results: Array<{ donor_id: string, name: string, sent: boolean, skipped: boolean, failed: boolean }>, error: string|null }}
 */
export async function sendDonorNotifications({ eventId, items }) {
  const { data, error } = await supabase.functions.invoke('send-donor-notification', {
    body: { event_id: eventId, items },
  })
  if (error) return { success: false, results: [], error: error.message }
  return { success: true, results: data?.results ?? [], error: null }
}
