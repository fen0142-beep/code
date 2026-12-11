// 後台活動管理、動態欄位、天數／時段欄位同步
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase, CANARY_EVENT_ID } from './client'
import { eachDateInRange, formatDateWithWeekday } from '../attendDateHelpers'
import { slotsForDirection } from '../carSlotHelpers'

// ─── 活動管理（後台）────────────────────────────────────────

/**
 * 取得所有活動
 * excludeCanary: true 時排除 canary 假活動，只給「活動管理」列表用
 */
export async function getAllEvents({ excludeCanary = false } = {}) {
  let query = supabase
    .from('events')
    .select('*')
    .order('date_start', { ascending: false })

  if (excludeCanary) query = query.neq('event_id', CANARY_EVENT_ID)

  const { data, error } = await query

  if (error) return { events: [], error: error.message }
  return { events: data || [], error: null }
}

/**
 * 建立新活動
 */
export async function createEvent(payload) {
  const { data, error } = await supabase
    .from('events')
    .insert(payload)
    .select()
    .single()

  if (error) return { event: null, error: error.message }
  return { event: data, error: null }
}

/**
 * 更新活動
 */
export async function updateEvent(eventId, payload) {
  const { error } = await supabase
    .from('events')
    .update(payload)
    .eq('event_id', eventId)

  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 刪除活動（含所有報名紀錄、欄位設定、異動紀錄）
 * 警告：此動作不可復原
 */
export async function deleteEvent(eventId) {
  // 防呆：有任何報名就不准永久刪除（請改用封存）
  const { count, error: cntErr } = await supabase
    .from('registrations')
    .select('registration_id', { count: 'exact', head: true })
    .eq('event_id', eventId)
  if (cntErr) return { success: false, error: `確認報名筆數失敗：${cntErr.message}` }
  if ((count || 0) > 0) {
    return { success: false, error: `此活動還有 ${count} 筆報名，不能永久刪除，請改用「封存活動」` }
  }

  // 依序刪除關聯資料，避免 FK 約束
  const steps = [
    { table: 'registration_changes', col: 'event_id' },
    { table: 'registrations',        col: 'event_id' },
    { table: 'event_fields',         col: 'event_id' },
    { table: 'events',               col: 'event_id' },
  ]
  for (const { table, col } of steps) {
    const { error } = await supabase.from(table).delete().eq(col, eventId)
    if (error) return { success: false, error: `刪除 ${table} 失敗：${error.message}` }
  }
  return { success: true, error: null }
}

/**
 * 封存活動：清單與報名頁隱藏，資料全部保留，可取消封存。
 * 記下封存前的 status，並把 status 設成 closed（前台刷卡／公開活動頁因此自動隱藏）。
 */
export async function archiveEvent(eventId) {
  const { data: ev, error: getErr } = await supabase
    .from('events')
    .select('status, archived_at')
    .eq('event_id', eventId)
    .single()
  if (getErr) return { success: false, error: getErr.message }
  if (ev?.archived_at) return { success: true, error: null }

  const { error } = await supabase
    .from('events')
    .update({
      archived_prev_status: ev?.status || null,
      status: 'closed',
      archived_at: new Date().toISOString(),
    })
    .eq('event_id', eventId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 取消封存：status 還原成封存前的狀態（沒有紀錄就用 closed），清空兩個封存欄位。
 */
export async function unarchiveEvent(eventId) {
  const { data: ev, error: getErr } = await supabase
    .from('events')
    .select('archived_prev_status')
    .eq('event_id', eventId)
    .single()
  if (getErr) return { success: false, error: getErr.message }

  const { error } = await supabase
    .from('events')
    .update({
      status: ev?.archived_prev_status || 'closed',
      archived_at: null,
      archived_prev_status: null,
    })
    .eq('event_id', eventId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 切換活動鎖定狀態（停止／開放異動）
 */
export async function toggleEventLock(eventId, locked) {
  // 手動鎖定時一併清空「自動停止異動時間」，避免之後手動解除又被排程鎖回去
  const { error } = await supabase
    .from('events')
    .update(locked ? { locked, auto_lock_at: null } : { locked })
    .eq('event_id', eventId)

  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

/**
 * 取得活動的動態欄位
 */
export async function getEventFields(eventId) {
  const { data, error } = await supabase
    .from('event_fields')
    .select('*')
    .eq('event_id', eventId)
    .order('sort_order', { ascending: true })

  if (error) return { fields: [], error: error.message }
  return { fields: data || [], error: null }
}

/**
 * 儲存活動動態欄位（先刪全部再插入）
 */
export async function saveEventFields(eventId, fields) {
  const { error: delErr } = await supabase
    .from('event_fields')
    .delete()
    .eq('event_id', eventId)

  if (delErr) return { success: false, error: delErr.message }

  if (fields.length === 0) return { success: true, error: null }

  const rows = fields.map((f, i) => ({
    event_id: eventId,
    field_key: f.field_key,
    field_label: f.field_label,
    field_type: f.field_type,
    options: f.options || [],
    show_if: f.show_if || null,
    sort_order: i + 1,
    required: f.required ?? true,
    placeholder: f.placeholder || null,
    dashboard_role: f.dashboard_role || null,
    option_meta: f.option_meta || null,
  }))

  const { error: insertErr } = await supabase
    .from('event_fields')
    .insert(rows)

  if (insertErr) return { success: false, error: insertErr.message }
  return { success: true, error: null }
}

/**
 * 多日交通安排：確保 attend_dates（checkbox）這個動態欄位存在，且 options 跟活動目前的
 * date_start~date_end 同步；「是否掛單」欄位視情況決定要不要另外加 is_lodging：
 * - 活動已經有 stay_overnight（回山模板既有、給山上資料匯入/寮房比對用的「是否掛單」）時，
 *   不再另外新增 is_lodging，直接讓排車邏輯 fallback 讀 stay_overnight（見
 *   attendDateHelpers.resolveAttendSlots），避免同一件事問學員兩次
 * - 沒有 stay_overnight 的活動（例如手動新增、非回山模板來源），才自動加 is_lodging
 * 只在 events.multi_day_transport 開啟時，於活動存檔流程呼叫。
 * options 用 ISO 日期字串（YYYY-MM-DD），跟 attendDateHelpers.resolveAttendSlots 的排序/比對邏輯一致。
 */
export async function syncAttendDatesField(eventId, dateStart, dateEnd) {
  if (!eventId || !dateStart || !dateEnd) return { success: true, error: null }

  const { data: existing, error: selErr } = await supabase
    .from('event_fields')
    .select('field_id, field_key')
    .eq('event_id', eventId)
    .in('field_key', ['attend_dates', 'is_lodging', 'stay_overnight'])

  if (selErr) return { success: false, error: selErr.message }

  const options = eachDateInRange(dateStart, dateEnd)
  const attendDatesRow   = (existing || []).find(f => f.field_key === 'attend_dates')
  const isLodgingRow     = (existing || []).find(f => f.field_key === 'is_lodging')
  const stayOvernightRow = (existing || []).find(f => f.field_key === 'stay_overnight')

  if (attendDatesRow) {
    const { error } = await supabase
      .from('event_fields')
      .update({ options })
      .eq('field_id', attendDatesRow.field_id)
    if (error) return { success: false, error: error.message }
  } else {
    const { error } = await supabase.from('event_fields').insert({
      event_id: eventId,
      field_key: 'attend_dates',
      field_label: '參加日期',
      field_type: 'checkbox',
      options,
      required: true,
      sort_order: -2,   // 排在最前面，不動既有欄位的 sort_order
    })
    if (error) return { success: false, error: error.message }
  }

  if (!isLodgingRow && !stayOvernightRow) {
    const { error } = await supabase.from('event_fields').insert({
      event_id: eventId,
      field_key: 'is_lodging',
      field_label: '是否掛單（中間留宿）',
      field_type: 'boolean',
      options: [],
      required: true,
      sort_order: -1,
    })
    if (error) return { success: false, error: error.message }
  }

  return { success: true, error: null }
}

/**
 * 分時段（events.multi_slot_transport）：確保每一天的「去程時段」「回程時段」兩個動態欄位
 * （field_key = slot_up_YYYY-MM-DD／slot_down_YYYY-MM-DD，field_type: radio）存在且跟活動目前
 * 的 date_start~date_end 同步，取代 attend_dates。「是否掛單」欄位邏輯與 syncAttendDatesField
 * 相同（已有 stay_overnight 就不新增 is_lodging）。只在 multi_day_transport ＋ multi_slot_transport
 * 都開啟時，於活動存檔流程呼叫（見 EventDetailPage 存檔流程的分支判斷）。
 * @param {string[]|null} upSlotOptions   去程時段選項（後台可勾選），未設定/長度<=1 時沿用舊預設且不出題
 * @param {string[]|null} downSlotOptions 回程時段選項（後台可勾選），未設定/長度<=1 時沿用舊預設且不出題
 */
export async function syncTimeSlotFields(eventId, dateStart, dateEnd, upSlotOptions = null, downSlotOptions = null) {
  if (!eventId || !dateStart || !dateEnd) return { success: true, error: null }

  const dates = eachDateInRange(dateStart, dateEnd)
  const validDateSet = new Set(dates)
  const slotFieldRe = /^slot_(up|down)_(\d{4}-\d{2}-\d{2})$/
  const upOptions   = slotsForDirection('up',   { up_slot_options: upSlotOptions })
  const downOptions = slotsForDirection('down', { down_slot_options: downSlotOptions })

  const { data: allFields, error: selErr } = await supabase
    .from('event_fields')
    .select('field_id, field_key')
    .eq('event_id', eventId)

  if (selErr) return { success: false, error: selErr.message }

  const existingByKey = Object.fromEntries((allFields || []).map(f => [f.field_key, f]))

  let sortOrder = -100
  for (const d of dates) {
    const label = formatDateWithWeekday(d)
    const slotSpecs = [
      { key: `slot_up_${d}`,   label: `${label} 去程時段`, options: upOptions,   skip: upOptions.length <= 1 },
      { key: `slot_down_${d}`, label: `${label} 回程時段`, options: downOptions, skip: downOptions.length <= 1 },
    ]
    for (const spec of slotSpecs) {
      const row = existingByKey[spec.key]
      if (spec.skip) {
        if (row) {
          const { error } = await supabase.from('event_fields').delete().eq('field_id', row.field_id)
          if (error) return { success: false, error: error.message }
        }
        continue
      }
      if (row) {
        const { error } = await supabase.from('event_fields')
          .update({ field_label: spec.label, options: spec.options })
          .eq('field_id', row.field_id)
        if (error) return { success: false, error: error.message }
      } else {
        const { error } = await supabase.from('event_fields').insert({
          event_id: eventId,
          field_key: spec.key,
          field_label: spec.label,
          field_type: 'radio',
          options: spec.options,
          required: false,
          show_if: null,
          sort_order: sortOrder++,
        })
        if (error) return { success: false, error: error.message }
      }
    }
  }

  const isLodgingRow     = existingByKey['is_lodging']
  const stayOvernightRow = existingByKey['stay_overnight']
  if (!isLodgingRow && !stayOvernightRow) {
    const { error } = await supabase.from('event_fields').insert({
      event_id: eventId,
      field_key: 'is_lodging',
      field_label: '是否掛單（中間留宿）',
      field_type: 'boolean',
      options: [],
      required: true,
      sort_order: -1,
    })
    if (error) return { success: false, error: error.message }
  }

  // 清掉超出目前活動日期範圍的舊 slot 欄位（活動日期縮短時要清理）
  const staleIds = (allFields || [])
    .filter(f => {
      const m = f.field_key.match(slotFieldRe)
      return m && !validDateSet.has(m[2])
    })
    .map(f => f.field_id)
  if (staleIds.length > 0) {
    const { error } = await supabase.from('event_fields').delete().in('field_id', staleIds)
    if (error) return { success: false, error: error.message }
  }

  return { success: true, error: null }
}

/**
 * 切換多日回山活動的模式（attend_dates ↔ 分時段）前，先清掉舊模式留下的動態欄位，
 * 避免兩套動態欄位同時存在。useSlotMode=true（切到分時段）清掉 attend_dates；
 * useSlotMode=false（切回一般多日模式）清掉 slot_up_xxx／slot_down_xxx。
 * 在活動存檔流程呼叫 syncAttendDatesField／syncTimeSlotFields 之前先呼叫。
 */
export async function cleanupOppositeMultiDayFields(eventId, useSlotMode) {
  if (!eventId) return { success: true, error: null }

  if (useSlotMode) {
    const { error } = await supabase
      .from('event_fields')
      .delete()
      .eq('event_id', eventId)
      .eq('field_key', 'attend_dates')
    if (error) return { success: false, error: error.message }
    return { success: true, error: null }
  }

  const { data: allFields, error: selErr } = await supabase
    .from('event_fields')
    .select('field_id, field_key')
    .eq('event_id', eventId)
  if (selErr) return { success: false, error: selErr.message }

  const slotFieldRe = /^slot_(up|down)_\d{4}-\d{2}-\d{2}$/
  const staleIds = (allFields || []).filter(f => slotFieldRe.test(f.field_key)).map(f => f.field_id)
  if (staleIds.length > 0) {
    const { error } = await supabase.from('event_fields').delete().in('field_id', staleIds)
    if (error) return { success: false, error: error.message }
  }
  return { success: true, error: null }
}
