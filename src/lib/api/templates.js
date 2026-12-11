// 欄位模板、定期活動範本
// （由 src/lib/supabase.js 拆出；全站請照舊從 src/lib/supabase.js import）
import { supabase } from './client'
import { saveEventFields } from './events'
import { setEventVolunteers } from './volunteers'

// ─── 模板管理 ─────────────────────────────────────────────

export async function getTemplates() {
  const { data, error } = await supabase
    .from('event_templates')
    .select('*')
    .order('sort_order', { ascending: true })
  if (error) return { templates: [], error: error.message }
  return { templates: data, error: null }
}

export async function createTemplate(name, fields, sessionFields = [], ctisColumns) {
  const row = { name, fields, session_fields: sessionFields }
  // CTIS 欄位對應（本活動有 CTIS 設定才會傳；只存 columns，不存時間設定）
  if (ctisColumns !== undefined) row.ctis_columns = ctisColumns
  const { data, error } = await supabase
    .from('event_templates')
    .insert(row)
    .select()
    .single()
  if (error) return { template: null, error: error.message }
  return { template: data, error: null }
}

export async function updateTemplate(templateId, { name, fields, session_fields, ctis_columns }) {
  const patch = { name, fields }
  if (session_fields !== undefined) patch.session_fields = session_fields
  if (ctis_columns !== undefined) patch.ctis_columns = ctis_columns
  const { error } = await supabase
    .from('event_templates')
    .update(patch)
    .eq('template_id', templateId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

export async function deleteTemplate(templateId) {
  const { error } = await supabase
    .from('event_templates')
    .delete()
    .eq('template_id', templateId)
  if (error) return { success: false, error: error.message }
  return { success: true, error: null }
}

// ── 定期活動範本 CRUD ─────────────────────────────────────────────────────

export async function getRecurringTemplates() {
  const { data, error } = await supabase
    .from('recurring_templates')
    .select('*')
    .order('created_at', { ascending: true })
  if (error) return { templates: [], error: error.message }
  return { templates: data || [], error: null }
}

export async function createRecurringTemplate(payload) {
  const { data, error } = await supabase
    .from('recurring_templates')
    .insert(payload)
    .select()
    .single()
  if (error) return { template: null, error: error.message }
  return { template: data, error: null }
}

export async function updateRecurringTemplate(templateId, payload) {
  const { data, error } = await supabase
    .from('recurring_templates')
    .update(payload)
    .eq('template_id', templateId)
    .select()
    .single()
  if (error) return { template: null, error: error.message }
  return { template: data, error: null }
}

export async function deleteRecurringTemplate(templateId) {
  const { error } = await supabase
    .from('recurring_templates')
    .delete()
    .eq('template_id', templateId)
  if (error) return { error: error.message }
  return { error: null }
}

/**
 * 從範本建立單一活動（指定日期）
 * @param {object} tmpl  - recurring_templates 行
 * @param {string} date  - 'YYYY-MM-DD'
 * @returns {{ event_id, error }}
 */
export async function createEventFromTemplate(tmpl, date) {
  const name = tmpl.prepend_date
    ? `${date.replace(/-/g, '/')} ${tmpl.name}`
    : tmpl.name
  const { data, error } = await supabase
    .from('events')
    .insert({
      name,
      date_start: date,
      date_end: date,
      location: tmpl.location || '',
      location_tag: tmpl.location_tag || 'puyi',
      event_type: tmpl.event_type || 'temple',
      status: 'active',
      walkin_mode: tmpl.walkin_mode ?? false,
      kiosk_open: tmpl.kiosk_open ?? true,
      offline_registration: tmpl.offline_registration ?? false,
      show_on_activities: tmpl.show_on_activities ?? false,
      is_recurring: true,
      template_id: tmpl.template_id,
    })
    .select('event_id')
    .single()
  if (error) return { event_id: null, error: error.message }

  // 若範本有預設動態欄位，自動複製到新活動
  if (tmpl.fields?.length > 0) {
    await saveEventFields(data.event_id, tmpl.fields)
  }

  // 若範本有義工存取設定，自動套用
  if (tmpl.volunteer_ids?.length > 0) {
    await setEventVolunteers(data.event_id, tmpl.volunteer_ids)
  }

  return { event_id: data.event_id, error: null }
}

/**
 * 查詢某範本在指定日期是否已建立活動
 * @param {string} templateId
 * @param {string[]} dates  - ['YYYY-MM-DD', ...]
 * @returns {Set<string>}   - 已存在的日期集合
 */
export async function getExistingTemplateDates(templateId, dates) {
  if (!dates.length) return new Set()
  const { data } = await supabase
    .from('events')
    .select('date_start')
    .eq('template_id', templateId)
    .in('date_start', dates)
  return new Set((data || []).map(r => r.date_start))
}
