// 職責：活動設定各區塊「收起時的一行摘要」與「有沒有改過還沒儲存」的判斷（純函式，不碰畫面、不碰資料庫）。
// 單元測試：test/unit_settings_summary.mjs

/** 區塊順序（畫面、快速跳到都照這個） */
export const SECTION_ORDER = ['basic', 'registration', 'transport', 'dharma', 'intro', 'target', 'chore', 'volunteers', 'archive']

export const SECTION_TITLES = {
  basic: '基本資料',
  registration: '報名方式與截止',
  transport: '交通與住宿',
  dharma: '法會與功德主',
  intro: '活動介紹頁',
  target: '推動看板目標',
  chore: '福慧出坡',
  volunteers: '開放義工帳號',
  archive: '封存與刪除',
}

/** 預設打開的區塊（其他收起來） */
export const DEFAULT_OPEN = ['basic', 'registration']

/**
 * 每區塊自己管的 form 欄位（判斷「有修改未儲存」用）。
 * 開放義工帳號另外比對義工名單；封存與刪除都是按下立即生效，沒有要儲存的欄位。
 */
export const SECTION_KEYS = {
  basic: ['name', 'date_start', 'date_end', 'location', 'event_type', 'status'],
  registration: ['kiosk_open', 'walkin_mode', 'offline_registration', 'needs_mountain_approval', 'approval_rejected_text', 'auto_lock_at', 'volunteer_open'],
  transport: ['multi_day_transport', 'multi_slot_transport', 'up_slot_options', 'down_slot_options', 'show_transport_to_public', 'has_dormitory', 'show_dormitory_to_public', 'default_notice_text'],
  dharma: ['is_dharma', 'has_donor_notify', 'multi_session'],
  intro: ['show_on_activities', 'location_tag', 'description', 'cover_image_url', 'cover_image_position', 'related_links'],
  target: ['target_count', 'volunteer_ratio', 'compare_event_id'],
  chore: ['is_chore_event', 'chore_am_work_time', 'chore_am_checkin_time', 'chore_pm_work_time', 'chore_pm_checkin_time'],
  volunteers: [],
  archive: [],
}

// ── 比對用的值整理：'' / null / undefined / false / [] 都當「沒填」；數字與字串 '300' 視為相同 ──
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (v && typeof v === 'object') return Object.keys(v).sort().reduce((o, k) => { o[k] = sortKeys(v[k]); return o }, {})
  return v
}
export function normalizeValue(v) {
  if (v === null || v === undefined || v === '' || v === false) return ''
  if (Array.isArray(v)) return v.length === 0 ? '' : JSON.stringify(sortKeys(v))
  if (typeof v === 'object') return JSON.stringify(sortKeys(v))
  if (v === true) return 'true'
  return String(v)
}

/** 某一區有沒有改過（值改回原值就不算） */
export function isSectionDirty(section, form, savedForm) {
  if (!savedForm) return false
  return (SECTION_KEYS[section] || []).some(k => normalizeValue(form?.[k]) !== normalizeValue(savedForm[k]))
}

/** 義工名單有沒有改過（比對內容，不管順序） */
export function isVolunteerSetDirty(current, saved) {
  if (!saved) return false
  const a = new Set(current || [])
  const b = new Set(saved || [])
  if (a.size !== b.size) return true
  for (const x of a) if (!b.has(x)) return true
  return false
}

/** 每區 dirty：{ basic: bool, … } */
export function sectionDirtyMap(form, savedForm, volunteerIds, savedVolunteerIds) {
  const out = {}
  for (const s of SECTION_ORDER) out[s] = isSectionDirty(s, form, savedForm)
  out.volunteers = isVolunteerSetDirty(volunteerIds, savedVolunteerIds)
  return out
}

// ── 摘要 ──
const STATUS_LABEL = { draft: '草稿', active: '進行中', closed: '已關閉' }
const REG_MODE_LABEL = { kiosk: '線上刷卡報名', walkin: '自由刷卡參加', offline: '洽詢精舍報名', none: '暫不開放報名' }
const SP = '　'

/** 跟 RegistrationModeField 同一套推算 */
export function registrationMode(form) {
  return form?.walkin_mode ? 'walkin'
    : form?.offline_registration ? 'offline'
    : form?.kiosk_open ? 'kiosk'
    : 'none'
}

function dateText(start, end) {
  if (!start && !end) return '未填日期'
  if (!end || start === end) return start || end
  if (!start) return end
  return `${start}～${end}`
}

/** datetime-local 值 'YYYY-MM-DDTHH:mm' → 'YYYY-MM-DD HH:mm' */
function lockTimeText(v) {
  return v ? String(v).replace('T', ' ') : '未設定'
}

function isMultiDay(form) {
  return !!(form?.date_start && form?.date_end && form.date_start !== form.date_end)
}

/**
 * 各區一行摘要。
 * extras：{ locked, archived, isRecurring, sessionCount, volunteerCount, compareEventName }
 */
export function sectionSummaries(form = {}, extras = {}) {
  const f = form || {}
  const out = {}

  out.basic = [dateText(f.date_start, f.date_end), f.location || '未填地點', STATUS_LABEL[f.status] || f.status || ''].filter(Boolean).join(SP)

  out.registration = [
    REG_MODE_LABEL[registrationMode(f)],
    extras.locked ? '已停止異動' : '報名開放中',
    `自動停止：${lockTimeText(f.auto_lock_at)}`,
    f.needs_mountain_approval ? '需山上審核' : '',
  ].filter(Boolean).join(SP)

  const transport = []
  if (isMultiDay(f) && f.multi_day_transport) transport.push(f.multi_slot_transport ? '多日交通：開（分時段）' : '多日交通：開')
  transport.push(`排車資訊：${f.show_transport_to_public ? '已公開' : '未公開'}`)
  transport.push(`住宿安排：${f.has_dormitory ? '需要' : '不需要'}`)
  transport.push(`寮號：${f.show_dormitory_to_public ? '已公開' : '未公開'}`)
  transport.push(`乘車通知範本：${String(f.default_notice_text ?? '').trim() ? '已填' : '未填'}`)
  out.transport = transport.join(SP)

  const dharma = [f.event_type === 'temple'
    ? `精舍法會：${f.is_dharma ? '是' : '否'}`
    : `含功德主通知：${f.has_donor_notify ? '是' : '否'}`]
  if (f.event_type === 'temple' && f.multi_session) dharma.push(`多場次：${extras.sessionCount ?? 0} 場`)
  out.dharma = dharma.join(SP)

  const links = (f.related_links || []).filter(l => l?.title && l?.url).length
  out.intro = [
    f.show_on_activities ? '已公開在活動介紹頁' : '未公開',
    f.cover_image_url ? '有封面圖' : '沒有封面',
    `相關連結 ${links} 個`,
  ].join(SP)

  const target = []
  if (String(f.target_count ?? '').trim()) target.push(`目標 ${String(f.target_count).trim()} 人`)
  if (String(f.volunteer_ratio ?? '').trim()) target.push(`義工配比 ${String(f.volunteer_ratio).trim()}：1`)
  if (f.compare_event_id) target.push(`去年對照：${extras.compareEventName || '已設定'}`)
  out.target = target.length ? target.join(SP) : '尚未設定（選填）'

  if (!f.is_chore_event) out.chore = '未啟用'
  else if (!f.chore_am_work_time && !f.chore_pm_work_time) out.chore = '已啟用（出坡時間未填）'
  else out.chore = [f.chore_am_work_time ? `上午 ${f.chore_am_work_time}` : '', f.chore_pm_work_time ? `下午 ${f.chore_pm_work_time}` : ''].filter(Boolean).join(SP)

  const n = extras.volunteerCount ?? 0
  out.volunteers = n > 0 ? `已開放給 ${n} 個義工帳號` : '還沒開放給任何義工帳號'

  out.archive = `目前狀態：${extras.archived ? '已封存' : '未封存'}`

  return out
}

/** 目前要顯示哪些區塊（整區都沒有內容才不顯示；目前只有定期活動沒有「推動看板目標」） */
export function visibleSections(extras = {}) {
  return SECTION_ORDER.filter(s => !(s === 'target' && extras.isRecurring))
}
