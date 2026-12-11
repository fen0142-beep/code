// 職責：「複製成新年度活動」：把一場活動的設定複製成全新的一場（不含報名等個資）。
// （全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'
import { syncAttendDatesField, syncTimeSlotFields, cleanupOppositeMultiDayFields } from './events'
import { buildCopiedEventRow, stripChildRow, shiftDate, daysBetween, remapSessionRefs, buildCopiedCtisSettings } from '../eventCopyHelpers'

/**
 * 複製來源活動成新活動。
 * 複製：events（排除清單以外全部欄位）、event_fields、event_sessions（日期平移）、
 *       event_session_fields（場次 id 換新）、event_donor_fields、volunteer_event_access、
 *       event_ctis_settings（CTIS 匯出設定，時間設定裡的日期平移）。
 * 不複製：報名、異動紀錄、功德主名單、排車、坡務、總領隊、統計快照、清除紀錄、CTIS 手改格。
 * 任何一步失敗就刪掉剛建立的新活動（子資料 CASCADE 一起刪），來源活動不會被改動。
 * @returns {{ success: boolean, newEventId: string|null, droppedRefs: Array<{field_key, session_id}>, error: string|null }}
 */
export async function copyEventAsNew(sourceEventId, { name, date_start, date_end }) {
  const fail = error => ({ success: false, newEventId: null, droppedRefs: [], error })
  if (!name || !name.trim()) return fail('請輸入新活動名稱')

  // ── 1. 先把來源資料全部讀齊（讀失敗就什麼都不建）──
  const [evRes, fRes, sRes, sfRes, dfRes, vRes, ctisRes] = await Promise.all([
    supabase.from('events').select('*').eq('event_id', sourceEventId).single(),
    supabase.from('event_fields').select('*').eq('event_id', sourceEventId).order('sort_order', { ascending: true }),
    supabase.from('event_sessions').select('*').eq('event_id', sourceEventId).order('sort_order', { ascending: true }),
    supabase.from('event_session_fields').select('*').eq('event_id', sourceEventId).order('sort_order', { ascending: true }),
    supabase.from('event_donor_fields').select('*').eq('event_id', sourceEventId).order('field_order', { ascending: true }),
    supabase.from('volunteer_event_access').select('volunteer_id').eq('event_id', sourceEventId),
    supabase.from('event_ctis_settings').select('template_name, columns, time_settings, include_rejected').eq('event_id', sourceEventId).maybeSingle(),
  ])
  const readErr = [evRes, fRes, sRes, sfRes, dfRes, vRes, ctisRes].find(r => r.error)
  if (readErr) return fail(`讀取原活動資料失敗：${readErr.error.message}`)
  const source = evRes.data
  if (!source) return fail('找不到原活動')

  // ── 2. 建新活動 ──
  const newRow = buildCopiedEventRow(source, { name: name.trim(), date_start, date_end })
  const { data: created, error: insErr } = await supabase
    .from('events')
    .insert(newRow)
    .select('event_id')
    .single()
  if (insErr || !created) return fail(`建立新活動失敗：${insErr?.message || '沒有回傳新活動'}`)
  const newId = created.event_id

  // 之後任何一步失敗：刪掉新活動，回傳白話錯誤
  async function rollback(step, message) {
    await supabase.from('events').delete().eq('event_id', newId)
    return fail(`複製「${step}」時失敗，已取消建立新活動：${message}`)
  }

  // ── 3. 動態欄位 ──
  const fields = (fRes.data || []).map(f => stripChildRow(f, newId))
  if (fields.length > 0) {
    const { error } = await supabase.from('event_fields').insert(fields)
    if (error) return rollback('報名欄位', error.message)
  }

  // ── 4. 場次（日期平移）＋舊→新 session_id 對照表 ──
  const shiftDays = daysBetween(source.date_start, date_start)
  const idMap = {}
  const sessions = (sRes.data || []).map(s => {
    const newSid = crypto.randomUUID()
    idMap[s.session_id] = newSid
    return { ...stripChildRow(s, newId), session_id: newSid, date: shiftDate(s.date, shiftDays) }
  })
  if (sessions.length > 0) {
    const { error } = await supabase.from('event_sessions').insert(sessions)
    if (error) return rollback('場次', error.message)
  }

  // ── 5. 場次共用子欄位（場次 id 換新，換不到的移除）──
  const droppedRefs = []
  const sessionFields = (sfRes.data || []).map(f => {
    const { field, dropped } = remapSessionRefs(stripChildRow(f, newId), idMap)
    dropped.forEach(sid => droppedRefs.push({ field_key: f.field_key, session_id: sid }))
    return field
  })
  if (sessionFields.length > 0) {
    const { error } = await supabase.from('event_session_fields').insert(sessionFields)
    if (error) return rollback('場次子欄位', error.message)
  }

  // ── 6. 功德主欄位 ──
  const donorFields = (dfRes.data || []).map(f => stripChildRow(f, newId))
  if (donorFields.length > 0) {
    const { error } = await supabase.from('event_donor_fields').insert(donorFields)
    if (error) return rollback('功德主欄位', error.message)
  }

  // ── 7. 義工存取設定 ──
  const access = (vRes.data || []).map(v => ({ volunteer_id: v.volunteer_id, event_id: newId }))
  if (access.length > 0) {
    const { error } = await supabase.from('volunteer_event_access').insert(access)
    if (error) return rollback('開放義工帳號設定', error.message)
  }

  // ── 7-1. CTIS 匯出設定（時間設定裡的日期平移；不複製手改格）──
  const ctisRow = buildCopiedCtisSettings(ctisRes.data, newId, shiftDays)
  if (ctisRow) {
    const { error } = await supabase.from('event_ctis_settings').insert(ctisRow)
    if (error) return rollback('CTIS 批次報名設定', error.message)
  }

  // ── 8. 日期相關動態欄位依新日期重新產生（與 EventDetailPage 儲存設定流程相同）──
  if (newRow.multi_day_transport && date_start && date_end) {
    const c = await cleanupOppositeMultiDayFields(newId, newRow.multi_slot_transport)
    if (!c.success) return rollback('多日欄位整理', c.error)
    const s = newRow.multi_slot_transport
      ? await syncTimeSlotFields(newId, date_start, date_end, newRow.up_slot_options, newRow.down_slot_options)
      : await syncAttendDatesField(newId, date_start, date_end)
    if (!s.success) return rollback('參加日期／時段欄位', s.error)
  }

  return { success: true, newEventId: newId, droppedRefs, error: null }
}
