import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AdminLayout from '../../components/AdminLayout'
import { supabase, getAllEvents, createEvent, getMyEvents, saveEventFields, saveEventSessionFields, getRecurringTemplates, createRecurringTemplate, updateRecurringTemplate, deleteRecurringTemplate, createEventFromTemplate, getExistingTemplateDates, getVolunteers, syncAttendDatesField, syncTimeSlotFields } from '../../lib/supabase'
import { DEFAULT_TEMPLATES } from '../../lib/defaultEventTemplates'
import FieldRow from '../../components/FieldRow'
import { useFieldListEditor } from '../../components/fields/useFieldListEditor'
import { useAuth } from '../../lib/auth'
import ArchivedEventsList from '../../components/events/ArchivedEventsList'
import { isArchived } from '../../lib/eventRetention'
import { normalizeDonorFlags, donorFlagClearedNote } from '../../lib/donors/donorPageMode'
import DonorFlagCheckboxes from '../../components/events/DonorFlagCheckboxes'

const STATUS_LABEL = { draft: '草稿', active: '進行中', closed: '已關閉' }
const STATUS_COLOR = {
  draft:  'bg-gray-100 text-gray-600',
  active: 'bg-green-100 text-green-700',
  closed: 'bg-red-100 text-red-600',
}

export default function EventsPage() {
  const navigate = useNavigate()
  const { isAdmin, user } = useAuth()
  const [events, setEvents] = useState([])
  const [archivedEvents, setArchivedEvents] = useState([]) // 已封存活動（只在「已封存」分頁顯示）
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [donorFlagNote, setDonorFlagNote] = useState('') // 切換活動類型時自動取消勾選的提醒
  const [form, setForm] = useState({ name: '', date_start: '', date_end: '', location: '', status: 'active', event_type: 'mountain', is_dharma: false, has_donor_notify: false, multi_session: false, multi_day_transport: false, multi_slot_transport: false, show_on_activities: true })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  // V7 export
  const [showExportModal, setShowExportModal] = useState(false)
  const [exportCandidates, setExportCandidates] = useState([])
  const [exporting, setExporting] = useState(false)
  // V7 import
  const [showImportModal, setShowImportModal] = useState(false)
  const [importData, setImportData] = useState(null)
  const [importing, setImporting] = useState(false)
  const [importSelected, setImportSelected] = useState([]) // indices of selected events
  const [importResult, setImportResult] = useState('')
  // V7b built-in templates
  const [showBuiltinModal, setShowBuiltinModal] = useState(false)
  const [builtinSelected, setBuiltinSelected] = useState([]) // indices of selected templates
  const [importingBuiltin, setImportingBuiltin] = useState(false)
  // 篩選 tab（主頁籤：地點；子頁籤：時間）
  const [activeTab, setActiveTab] = useState('zhongtai')
  const [activeTimeTab, setActiveTimeTab] = useState('ongoing')
  // 定期活動批次刪除
  const [selectedRecurring, setSelectedRecurring] = useState(new Set())
  const [deletingRecurring, setDeletingRecurring] = useState(false)
  // 定期範本管理
  const [recurringTemplates, setRecurringTemplates] = useState([])
  const [volunteers, setVolunteers] = useState([])
  const [showTemplateModal, setShowTemplateModal] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState(null)
  const TMPL_DEFAULT = { name: '', prepend_date: true, frequency: 'weekly', day_of_week: 6, day_of_month: 1, location: '', location_tag: 'puyi', event_type: 'temple', walkin_mode: false, kiosk_open: true, offline_registration: false, show_on_activities: false, auto_create: false, fields: [], volunteer_ids: [] }
  const [templateForm, setTemplateForm] = useState(TMPL_DEFAULT)
  // 定期活動範本的「預設報名題目」：一次展開一題、新增自動展開、拖曳排序（見 useFieldListEditor）
  const tmplFieldList = useFieldListEditor(
    templateForm.fields || [],
    updater => setTemplateForm(f => ({
      ...f,
      fields: typeof updater === 'function' ? updater(f.fields || []) : updater,
    })),
    () => ({
      field_key: '', field_label: '', field_type: 'radio',
      options: [], show_if: null, required: true,
      dashboard_role: null, option_meta: null,
    }),
  )
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [deletingTemplate, setDeletingTemplate] = useState(null)
  // 區間手動產生
  const [generateTarget, setGenerateTarget] = useState(null)
  const [generateRange, setGenerateRange] = useState({ start: '', end: '' })
  const [generatePreview, setGeneratePreview] = useState([]) // [{date, exists}]
  const [generating, setGenerating] = useState(false)

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    if (isAdmin) {
      const [{ events }, { templates }, { volunteers: vols }] = await Promise.all([getAllEvents({ excludeCanary: true }), getRecurringTemplates(), getVolunteers()])
      setEvents((events || []).filter(e => !isArchived(e)))
      setArchivedEvents((events || []).filter(isArchived))
      setRecurringTemplates(templates || [])
      setVolunteers(vols || [])
    } else {
      // 義工只能看到師父指定的活動
      const { events } = await getMyEvents(user?.id)
      setEvents((events || []).filter(e => !isArchived(e))) // 已封存的活動不給義工看
    }
    setLoading(false)
  }

  async function handleDeleteRecurring() {
    if (selectedRecurring.size === 0) return
    if (!window.confirm(`確定要刪除選取的 ${selectedRecurring.size} 筆定期活動嗎？此動作無法復原。`)) return
    setDeletingRecurring(true)
    const ids = [...selectedRecurring]
    // 2026-12-07：有報名紀錄的定期活動不刪（與 deleteEvent 防呆一致），只刪 0 筆報名的
    const { data: regRows, error: regErr } = await supabase
      .from('registrations').select('event_id').in('event_id', ids)
    if (regErr) { setDeletingRecurring(false); alert('無法確認報名紀錄，已取消刪除，請稍後再試。'); console.warn('[handleDeleteRecurring]', regErr.message); return }
    const hasRegs = new Set((regRows || []).map(r => r.event_id))
    const deletable = ids.filter(id => !hasRegs.has(id))
    let error = null
    if (deletable.length > 0) {
      ({ error } = await supabase.from('events').delete().in('event_id', deletable))
    }
    setDeletingRecurring(false)
    if (error) { alert('刪除失敗，請稍後再試。'); console.warn('[handleDeleteRecurring]', error.message); return }
    if (hasRegs.size > 0) {
      alert(`已刪除 ${deletable.length} 筆。\n另有 ${hasRegs.size} 筆有報名紀錄，沒有刪除：報名個資會在活動結束 3 個月後自動清除；若不想在清單看到，可進入活動按「封存活動」。`)
    }
    setSelectedRecurring(new Set())
    load()
  }

  function openNewTemplate() {
    setEditingTemplate(null)
    setTemplateForm(TMPL_DEFAULT)
    tmplFieldList.collapseAll()
    setShowTemplateModal(true)
  }
  function openEditTemplate(tmpl) {
    setEditingTemplate(tmpl)
    setTemplateForm({ ...TMPL_DEFAULT, ...tmpl })
    tmplFieldList.collapseAll()
    setShowTemplateModal(true)
  }
  async function handleSaveTemplate(e) {
    e.preventDefault()
    setSavingTemplate(true)
    const payload = {
      name: templateForm.name.trim(),
      prepend_date: templateForm.prepend_date,
      frequency: templateForm.frequency,
      day_of_week: templateForm.frequency === 'weekly' ? Number(templateForm.day_of_week) : null,
      day_of_month: templateForm.frequency === 'monthly' ? Number(templateForm.day_of_month) : null,
      location: templateForm.location,
      location_tag: templateForm.location_tag,
      event_type: templateForm.event_type,
      walkin_mode: templateForm.walkin_mode,
      kiosk_open: templateForm.kiosk_open,
      offline_registration: templateForm.offline_registration,
      show_on_activities: templateForm.show_on_activities,
      auto_create: templateForm.auto_create,
      fields: templateForm.fields || [],
      volunteer_ids: templateForm.volunteer_ids || [],
    }
    if (editingTemplate) {
      const { error } = await updateRecurringTemplate(editingTemplate.template_id, payload)
      if (error) { alert('儲存失敗：' + error); setSavingTemplate(false); return }
    } else {
      const { error } = await createRecurringTemplate(payload)
      if (error) { alert('新增失敗：' + error); setSavingTemplate(false); return }
    }
    setSavingTemplate(false)
    setShowTemplateModal(false)
    const { templates } = await getRecurringTemplates()
    setRecurringTemplates(templates || [])
  }
  async function handleDeleteTemplate(tmpl) {
    if (!window.confirm('確定刪除範本「' + tmpl.name + '」？')) return
    setDeletingTemplate(tmpl.template_id)
    await deleteRecurringTemplate(tmpl.template_id)
    setDeletingTemplate(null)
    const { templates } = await getRecurringTemplates()
    setRecurringTemplates(templates || [])
  }

  // ── 區間手動產生 ────────────────────────────────────────────────
  /** 計算範本在 [start, end] 內符合週期的所有日期（字串陣列，上限 52）
   *  注意：cur.getDay()/getDate() 是用本地時區判斷星期幾/幾號，所以組字串時也要用本地時區的
   *  getFullYear/getMonth/getDate，不能用 toISOString()（那是轉成 UTC）——不然在 UTC+8
   *  環境下，字串會跟判斷週期用的星期幾/幾號對不上，甚至整組日期少一天
   *  （2026-08-05 發現同源 bug，見 attendDateHelpers.js 的 eachDateInRange） */
  function computeTemplateDates(tmpl, start, end) {
    if (!start || !end || start > end) return []
    const dates = []
    let cur = new Date(start + 'T00:00:00')
    const last = new Date(end + 'T00:00:00')
    while (cur <= last && dates.length < 52) {
      const dow = cur.getDay()           // 0=日
      const dom = cur.getDate()          // 1-31
      if (
        (tmpl.frequency === 'weekly'  && dow === Number(tmpl.day_of_week)) ||
        (tmpl.frequency === 'monthly' && dom === Number(tmpl.day_of_month))
      ) {
        const y = cur.getFullYear()
        const m = String(cur.getMonth() + 1).padStart(2, '0')
        const d = String(cur.getDate()).padStart(2, '0')
        dates.push(`${y}-${m}-${d}`)
      }
      cur.setDate(cur.getDate() + 1)
    }
    return dates
  }

  async function openGenerateModal(tmpl) {
    // 預設：今天起往後 30 天
    const today = new Date().toISOString().slice(0, 10)
    const endDate = new Date(); endDate.setDate(endDate.getDate() + 30)
    const end = endDate.toISOString().slice(0, 10)
    setGenerateTarget(tmpl)
    setGenerateRange({ start: today, end })
    const dates = computeTemplateDates(tmpl, today, end)
    const existing = await getExistingTemplateDates(tmpl.template_id, dates)
    setGeneratePreview(dates.map(d => ({ date: d, exists: existing.has(d) })))
  }

  async function refreshGeneratePreview(tmpl, start, end) {
    const dates = computeTemplateDates(tmpl, start, end)
    const existing = await getExistingTemplateDates(tmpl.template_id, dates)
    setGeneratePreview(dates.map(d => ({ date: d, exists: existing.has(d) })))
  }

  async function handleGenerate() {
    const toCreate = generatePreview.filter(p => !p.exists)
    if (toCreate.length === 0) return
    setGenerating(true)
    let failed = 0
    for (const { date } of toCreate) {
      const { error } = await createEventFromTemplate(generateTarget, date)
      if (error) failed++
    }
    setGenerating(false)
    if (failed > 0) alert(`產生完成，${failed} 筆失敗，請重試。`)
    setGenerateTarget(null)
    load()
  }

  async function handleCreate(e) {
    e.preventDefault()
    setFormError('')
    // 依活動類型清掉另一種功德主勾選
    const donorFlags = normalizeDonorFlags({ event_type: form.event_type, is_dharma: form.is_dharma, has_donor_notify: form.has_donor_notify })
    setSaving(true)

    const { event, error } = await createEvent({
      name: form.name,
      date_start: form.date_start || null,
      date_end: form.date_end || null,
      location: form.location,
      status: form.status,
      event_type: form.event_type,
      is_dharma: donorFlags.is_dharma,
      has_donor_notify: donorFlags.has_donor_notify,
      multi_session: form.multi_session,
      multi_day_transport: form.multi_day_transport,
      multi_slot_transport: form.multi_slot_transport,
    })

    setSaving(false)

    if (error) {
      setFormError(error)
      return
    }

    if (form.multi_day_transport) {
      if (form.multi_slot_transport) {
        await syncTimeSlotFields(event.event_id, form.date_start, form.date_end)
      } else {
        await syncAttendDatesField(event.event_id, form.date_start, form.date_end)
      }
    }

    setShowForm(false)
    setDonorFlagNote('')
    setForm({ name: '', date_start: '', date_end: '', location: '', status: 'draft', event_type: 'mountain', is_dharma: false, has_donor_notify: false, multi_session: false, multi_day_transport: false, multi_slot_transport: false, show_on_activities: true })
    navigate(`/admin/events/${event.event_id}`)
  }

  // ── V7 Export ────────────────────────────────────────────────────────────
  async function openExportModal() {
    setExporting(true)
    const { events: allEvents } = await getAllEvents({ excludeCanary: true })
    const zhongtaiEvents = (allEvents || []).filter(e => e.location_tag === 'zhongtai')
    setExportCandidates(zhongtaiEvents.map(e => ({ event_id: e.event_id, name: e.name, status: e.status, checked: true })))
    setExporting(false)
    setShowExportModal(true)
  }

  async function handleConfirmExport() {
    const selected = exportCandidates.filter(c => c.checked)
    if (selected.length === 0) return
    setExporting(true)

    const selectedIds = selected.map(c => c.event_id)

    const { data: eventsData } = await supabase
      .from('events')
      .select('*')
      .in('event_id', selectedIds)

    const { data: allFields } = await supabase
      .from('event_fields')
      .select('*')
      .in('event_id', selectedIds)
      .order('sort_order')

    const { data: allSessionFields } = await supabase
      .from('event_session_fields')
      .select('*')
      .in('event_id', selectedIds)
      .order('sort_order')

    const evMap = {}
    for (const e of (eventsData || [])) evMap[e.event_id] = e

    const templatesArr = selected.map(sel => {
      const ev = evMap[sel.event_id] || {}
      return {
        name: ev.name || sel.name,
        description: ev.description || '',
        location: ev.location || '',
        location_tag: ev.location_tag || 'puyi',
        event_type: ev.event_type || 'temple',
        is_dharma: !!ev.is_dharma,
        multi_session: !!ev.multi_session,
        offline_registration: !!ev.offline_registration,
        cover_image_url: ev.cover_image_url || '',
        related_links: ev.related_links || [],
        fields: (allFields || [])
          .filter(f => f.event_id === sel.event_id)
          .map(f => ({
            field_key: f.field_key, field_label: f.field_label,
            field_type: f.field_type, options: f.options || [],
            show_if: f.show_if || null, sort_order: f.sort_order,
            required: f.required, dashboard_role: f.dashboard_role || null,
            option_meta: f.option_meta || null,
          })),
        session_fields: (allSessionFields || [])
          .filter(f => f.event_id === sel.event_id)
          .map(f => ({
            field_key: f.field_key, field_label: f.field_label,
            field_type: f.field_type, options: f.options || [],
            show_if_period: f.show_if_period || [], sort_order: f.sort_order,
            required: f.required, dashboard_role: f.dashboard_role || null,
            option_meta: f.option_meta || null,
          })),
      }
    })

    const today = new Date().toISOString().slice(0, 10)
    const output = {
      _template_version: '1',
      _source: import.meta.env.VITE_TEMPLE_NAME,
      _exported_at: today,
      _count: templatesArr.length,
      events: templatesArr,
    }

    const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `活動模板_${import.meta.env.VITE_TEMPLE_NAME}_${today}.json`
    a.click()
    URL.revokeObjectURL(url)

    setExporting(false)
    setShowExportModal(false)
  }

  // ── V7 Import ─────────────────────────────────────────────────────────────
  function handleImportFileSelect(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = evt => {
      try {
        const json = JSON.parse(evt.target.result)
        if (!json.events || !Array.isArray(json.events)) {
          alert('檔案格式不正確，請選擇正確的活動模板 JSON 檔')
          return
        }
        setImportData(json)
        setImportSelected(json.events.map((_, i) => i))
        setImportResult('')
        setShowImportModal(true)
      } catch {
        alert('無法解析 JSON 檔，請確認檔案內容')
      }
    }
    reader.readAsText(file, 'UTF-8')
    e.target.value = ''
  }

  async function handleConfirmImport() {
    if (!importData) return
    setImporting(true)
    let successCount = 0

    const selectedEvents = importData.events.filter((_, i) => importSelected.includes(i))
    for (const tmpl of selectedEvents) {
      const { event, error: evErr } = await createEvent({
        name: tmpl.name,
        description: tmpl.description,
        location: tmpl.location,
        location_tag: tmpl.location_tag,
        event_type: tmpl.event_type,
        is_dharma: normalizeDonorFlags({ event_type: tmpl.event_type, is_dharma: tmpl.is_dharma }).is_dharma,
        multi_session: tmpl.multi_session,
        multi_day_transport: tmpl.multi_day_transport || false,
        multi_slot_transport: tmpl.multi_slot_transport || false,
        offline_registration: tmpl.offline_registration,
        related_links: tmpl.related_links || [],
        status: 'draft',
      })

      if (evErr || !event) continue

      if (tmpl.fields?.length > 0) {
        await saveEventFields(event.event_id, tmpl.fields)
      }
      if (tmpl.session_fields?.length > 0) {
        await saveEventSessionFields(event.event_id, tmpl.session_fields)
      }
      successCount++
    }

    await load()
    setImporting(false)
    setShowImportModal(false)
    setImportData(null)
    setImportSelected([])
    setImportResult(`✅ 已匯入 ${successCount} 個活動，請逐一補填日期與封面圖`)
  }

  // ── V7b Built-in templates ───────────────────────────────────────────────
  async function handleConfirmBuiltinImport() {
    const selected = DEFAULT_TEMPLATES.filter((_, i) => builtinSelected.includes(i))
    if (selected.length === 0) return
    setImportingBuiltin(true)
    let successCount = 0

    for (const tmpl of selected) {
      const { event, error: evErr } = await createEvent({
        name: tmpl.name,
        description: tmpl.description,
        location: tmpl.location,
        location_tag: tmpl.location_tag,
        event_type: tmpl.event_type,
        is_dharma: normalizeDonorFlags({ event_type: tmpl.event_type, is_dharma: tmpl.is_dharma }).is_dharma,
        multi_session: tmpl.multi_session,
        multi_day_transport: tmpl.multi_day_transport || false,
        multi_slot_transport: tmpl.multi_slot_transport || false,
        offline_registration: tmpl.offline_registration,
        related_links: tmpl.related_links || [],
        status: 'draft',
      })
      if (evErr || !event) continue
      if (tmpl.fields?.length > 0) await saveEventFields(event.event_id, tmpl.fields)
      if (tmpl.session_fields?.length > 0) await saveEventSessionFields(event.event_id, tmpl.session_fields)
      successCount++
    }

    await load()
    setImportingBuiltin(false)
    setShowBuiltinModal(false)
    setBuiltinSelected([])
    setImportResult(`✅ 已匯入 ${successCount} 個活動，請逐一補填日期與封面圖`)
  }

  return (
    <AdminLayout>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-gray-800">活動管理</h2>
        {isAdmin && (
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => setShowForm(v => !v)}
              className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              ＋ 新增活動
            </button>
            <button
              onClick={openExportModal}
              className="bg-white border border-gray-300 hover:border-amber-400 text-gray-600 hover:text-gray-800 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              📤 匯出模板
            </button>
            <label className="bg-white border border-gray-300 hover:border-amber-400 text-gray-600 hover:text-gray-800 text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer">
              📥 匯入模板
              <input type="file" accept=".json" className="hidden" onChange={handleImportFileSelect} />
            </label>
            <button
              onClick={() => { setBuiltinSelected(DEFAULT_TEMPLATES.map((_, i) => i)); setShowBuiltinModal(true) }}
              className="bg-white border border-gray-300 hover:border-amber-400 text-gray-600 hover:text-gray-800 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              📋 內建模板
            </button>
          </div>
        )}
      </div>

      {/* 新增活動表單 */}
      {showForm && (
        <div className="bg-white border border-amber-200 rounded-xl p-6 mb-6 shadow-sm">
          <h3 className="font-semibold text-gray-700 mb-4">新增活動</h3>
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-600 mb-1">活動名稱 *</label>
              <input
                required
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                placeholder="例：2026 祖忌法會"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">開始日期</label>
              <input
                type="date"
                value={form.date_start}
                onChange={e => setForm(f => ({ ...f, date_start: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">結束日期</label>
              <input
                type="date"
                value={form.date_end}
                onChange={e => setForm(f => ({ ...f, date_end: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">地點</label>
              <input
                value={form.location}
                onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                placeholder="例：普宜精舍大殿"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">活動類型 *</label>
              <select
                value={form.event_type}
                onChange={e => {
                  const v = e.target.value
                  setDonorFlagNote(donorFlagClearedNote(form, normalizeDonorFlags({ ...form, event_type: v })))
                  setForm(f => normalizeDonorFlags({ ...f, event_type: v }))
                }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                <option value="mountain">外出活動（看板顯示交通資訊）</option>
                <option value="temple">精舍活動（看板顯示午齋／停車）</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-600 mb-1">狀態</label>
              <select
                value={form.status}
                onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                <option value="draft">草稿</option>
                <option value="active">進行中</option>
                <option value="closed">已關閉</option>
              </select>
            </div>
            <DonorFlagCheckboxes form={form} setForm={setForm} note={donorFlagNote} />
            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.multi_session}
                  onChange={e => setForm(f => ({ ...f, multi_session: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>
                  多場次報名
                  <span className="text-xs text-gray-500 ml-1">（梁皇寶懺等多日法會用；學員可一次勾選多場）</span>
                </span>
              </label>
            </div>
            {form.date_start && form.date_end && form.date_start !== form.date_end && (
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.multi_day_transport}
                    onChange={e => setForm(f => ({ ...f, multi_day_transport: e.target.checked }))}
                    className="w-4 h-4 accent-teal-600"
                  />
                  <span>
                    多日交通安排
                    <span className="text-xs text-gray-500 ml-1">（開啟後報名表單會要求填參加日期與是否掛單，排車頁可依日期分別安排）</span>
                  </span>
                </label>
                {form.multi_day_transport && (
                  <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none mt-2 ml-6">
                    <input
                      type="checkbox"
                      checked={form.multi_slot_transport}
                      onChange={e => setForm(f => ({ ...f, multi_slot_transport: e.target.checked }))}
                      className="w-4 h-4 accent-teal-600"
                    />
                    分時段（同一天可能有不同出發/回程時段，例如上午/中午梯次）
                  </label>
                )}
              </div>
            )}

            {formError && (
              <p className="sm:col-span-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
                {formError}
              </p>
            )}

            <div className="sm:col-span-2 flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-sm text-gray-500 hover:text-gray-700 px-4 py-2"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                {saving ? '儲存中…' : '建立活動'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 主頁籤：地點分類 */}
      {!loading && (() => {
        const today = new Date().toISOString().slice(0, 10)
        const nonRecurring = events.filter(e => !e.is_recurring)
        const byTab = {
          zhongtai: nonRecurring.filter(e => e.location_tag === 'zhongtai'),
          puyi:     nonRecurring.filter(e => e.location_tag === 'puyi'),
          recurring: events.filter(e => e.is_recurring),
          other:    nonRecurring.filter(e => !e.location_tag || (e.location_tag !== 'zhongtai' && e.location_tag !== 'puyi')),
          archived: archivedEvents,
        }
        return (
          <div className="flex gap-1 mb-0 border-b border-gray-200">
            {[
              { key: 'zhongtai', label: '中台', color: 'text-blue-700' },
              { key: 'puyi',     label: '精舍', color: 'text-amber-700' },
              { key: 'recurring',label: '定期', color: 'text-teal-700' },
              { key: 'other',    label: '其他', color: 'text-gray-600' },
              ...(isAdmin ? [{ key: 'archived', label: '已封存', color: 'text-gray-500' }] : []),
            ].map(tab => (
              <button
                key={tab.key}
                onClick={() => { setActiveTab(tab.key); setSelectedRecurring(new Set()) }}
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab.key
                    ? `border-amber-600 ${tab.color}`
                    : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}
              >
                {tab.label}
                <span className="ml-1.5 text-xs bg-gray-100 text-gray-500 rounded-full px-1.5 py-0.5">
                  {byTab[tab.key].length}
                </span>
              </button>
            ))}
          </div>
        )
      })()}

      {/* 子頁籤：時間分類（定期除外） */}
      {!loading && activeTab !== 'recurring' && activeTab !== 'archived' && (
        <div className="flex gap-1 mb-4 bg-gray-50 px-3 pt-2 pb-0 border-b border-gray-200">
          {[
            { key: 'ongoing', label: '進行中' },
            { key: 'ended',   label: '已結束' },
          ].map(t => (
            <button
              key={t.key}
              onClick={() => setActiveTimeTab(t.key)}
              className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${
                activeTimeTab === t.key
                  ? 'border-amber-500 text-amber-700'
                  : 'border-transparent text-gray-400 hover:text-gray-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* 活動列表 */}
      {loading ? (
        <p className="text-gray-400 text-sm py-8 text-center">載入中…</p>
      ) : activeTab === 'archived' ? (
        <ArchivedEventsList events={archivedEvents} onChanged={load} />
      ) : events.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-4xl mb-3">📋</p>
          {isAdmin
            ? <p className="text-sm">尚無活動，點上方按鈕新增第一場</p>
            : <p className="text-sm">尚未被指定任何活動，請聯絡師父設定</p>
          }
        </div>
      ) : (() => {
        // 定期活動 tab：範本管理 + 已建立活動
        if (activeTab === 'recurring') {
          const recurringEvents = events
            .filter(e => e.is_recurring)
            .slice()
            .sort((a, b) => (b.date_start || '').localeCompare(a.date_start || ''))
          const allSelected = recurringEvents.length > 0 && recurringEvents.every(e => selectedRecurring.has(e.event_id))
          const DOW = ['日','一','二','三','四','五','六']
          return (
            <div className="space-y-6">
              {/* ── 範本管理 ── */}
              <div className="bg-teal-50 border border-teal-200 rounded-xl px-5 py-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-teal-800">🔁 定期範本</h3>
                  {isAdmin && (
                    <button onClick={openNewTemplate}
                      className="text-xs px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-medium transition-colors">
                      ＋ 新增範本
                    </button>
                  )}
                </div>
                {recurringTemplates.length === 0 ? (
                  <p className="text-xs text-teal-600 text-center py-3">尚未設定任何定期範本</p>
                ) : (
                  <div className="space-y-2">
                    {recurringTemplates.map(tmpl => (
                      <div key={tmpl.template_id} className="flex items-center justify-between bg-white rounded-lg border border-teal-100 px-4 py-2.5">
                        <div>
                          <p className="text-sm font-medium text-gray-800">
                            {tmpl.prepend_date && <span className="text-xs text-gray-400 mr-1">日期＋</span>}
                            {tmpl.name}
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {tmpl.frequency === 'weekly' ? `每週${DOW[tmpl.day_of_week]}` : `每月${tmpl.day_of_month}日`}
                            {tmpl.auto_create
                              ? <span className="ml-2 text-teal-600">● 自動建立</span>
                              : <span className="ml-2 text-gray-400">手動建立</span>}
                          </p>
                        </div>
                        {isAdmin && (
                          <div className="flex gap-2 shrink-0 ml-3">
                            <button onClick={() => openGenerateModal(tmpl)}
                              className="text-xs px-2.5 py-1 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md transition-colors font-medium">
                              ▶ 產生
                            </button>
                            <button onClick={() => openEditTemplate(tmpl)}
                              className="text-xs px-2.5 py-1 text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors">
                              編輯
                            </button>
                            <button onClick={() => handleDeleteTemplate(tmpl)}
                              disabled={deletingTemplate === tmpl.template_id}
                              className="text-xs px-2.5 py-1 text-red-600 bg-red-50 hover:bg-red-100 rounded-md transition-colors disabled:opacity-50">
                              {deletingTemplate === tmpl.template_id ? '…' : '刪除'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ── 已建立的定期活動 ── */}
              <div>
                <p className="text-sm font-semibold text-gray-600 mb-2">🗓 已建立的定期活動（{recurringEvents.length} 筆）</p>
                {recurringEvents.length === 0 ? (
                  <p className="text-center text-sm text-gray-400 py-6">尚無定期活動</p>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
                        <input type="checkbox" checked={allSelected}
                          onChange={e => {
                            if (e.target.checked) setSelectedRecurring(new Set(recurringEvents.map(e => e.event_id)))
                            else setSelectedRecurring(new Set())
                          }}
                          className="w-4 h-4 accent-teal-600" />
                        全選（{recurringEvents.length} 筆）
                      </label>
                      {selectedRecurring.size > 0 && (
                        <button onClick={handleDeleteRecurring} disabled={deletingRecurring}
                          className="px-4 py-1.5 text-sm font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors disabled:opacity-50">
                          {deletingRecurring ? '刪除中…' : `刪除選取（${selectedRecurring.size}）`}
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {recurringEvents.map(ev => (
                        <div key={ev.event_id} className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3 hover:border-teal-300 transition-all">
                          <input type="checkbox" checked={selectedRecurring.has(ev.event_id)}
                            onChange={e => {
                              const s = new Set(selectedRecurring)
                              e.target.checked ? s.add(ev.event_id) : s.delete(ev.event_id)
                              setSelectedRecurring(s)
                            }}
                            className="w-4 h-4 accent-teal-600 shrink-0" />
                          <Link to={`/admin/events/${ev.event_id}`}
                            className="flex-1 flex items-center justify-between min-w-0"
                            onClick={e => e.stopPropagation()}>
                            <div className="min-w-0">
                              <p className="font-medium text-gray-800 truncate">{ev.name}</p>
                              <p className="text-xs text-gray-500 mt-0.5">{ev.date_start || '日期未設定'}</p>
                            </div>
                            <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ml-3 ${STATUS_COLOR[ev.status]}`}>
                              {STATUS_LABEL[ev.status]}
                            </span>
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        }

        // 一般 tab：依地點 + 時間過濾
        const today = new Date().toISOString().slice(0, 10)
        const nonRecurring = events.filter(e => !e.is_recurring)
        const byLocation = activeTab === 'zhongtai' ? nonRecurring.filter(e => e.location_tag === 'zhongtai')
          : activeTab === 'puyi' ? nonRecurring.filter(e => e.location_tag === 'puyi')
          : nonRecurring.filter(e => !e.location_tag || (e.location_tag !== 'zhongtai' && e.location_tag !== 'puyi'))
        const filtered = byLocation
          .filter(e => activeTimeTab === 'ongoing'
            ? (e.status !== 'closed' && (!e.date_end || e.date_end >= today))
            : (e.status === 'closed' || (e.date_end && e.date_end < today))
          )
          .slice()
          .sort((a, b) => {
            if (activeTimeTab === 'ended') return (b.date_start || '').localeCompare(a.date_start || '') // 已結束：新的在上
            if (!a.date_start && !b.date_start) return 0
            if (!a.date_start) return 1
            if (!b.date_start) return -1
            return a.date_start.localeCompare(b.date_start)
          })
        return filtered.length === 0 ? (
          <p className="text-center text-sm text-gray-400 py-12">此分類目前沒有活動</p>
        ) : (
          <div className="space-y-3">
            {filtered.map(ev => (
              <Link
                key={ev.event_id}
                to={`/admin/events/${ev.event_id}`}
                className={`block rounded-xl border px-5 py-4 hover:shadow-sm transition-all ${activeTimeTab === 'ended' ? 'bg-gray-50 border-gray-100 hover:border-gray-300 opacity-75' : 'bg-white border-gray-200 hover:border-amber-300'}`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-gray-800">{ev.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {ev.date_start || '日期未設定'}
                      {ev.date_end && ev.date_end !== ev.date_start ? ` ～ ${ev.date_end}` : ''}
                      {ev.location ? `　${ev.location}` : ''}
                    </p>
                  </div>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_COLOR[ev.status]}`}>
                    {STATUS_LABEL[ev.status]}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )
      })()}

      {/* 匯入成功提示 */}
      {importResult && (
        <div className="mt-4 bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm text-green-700 flex items-center justify-between">
          <span>{importResult}</span>
          <button onClick={() => setImportResult('')} className="text-green-500 hover:text-green-700 ml-4 text-base">✕</button>
        </div>
      )}

      {/* 匯出選擇 Modal */}
      {showExportModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-800">📤 選擇要匯出的活動模板</h3>
            </div>
            <div className="px-6 py-4 max-h-80 overflow-y-auto space-y-1">
              {exporting ? (
                <p className="text-sm text-gray-400 text-center py-6">載入中…</p>
              ) : exportCandidates.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-6">目前沒有中台活動</p>
              ) : exportCandidates.map(c => (
                <label key={c.event_id} className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 rounded px-2 py-1.5">
                  <input
                    type="checkbox"
                    checked={c.checked}
                    onChange={ev => setExportCandidates(prev =>
                      prev.map(x => x.event_id === c.event_id ? { ...x, checked: ev.target.checked } : x)
                    )}
                    className="w-4 h-4 accent-amber-600 flex-shrink-0"
                  />
                  <span className="text-sm text-gray-700">{c.name}</span>
                  {c.status === 'draft' && <span className="text-xs text-gray-400 ml-1">（草稿）</span>}
                  {c.status === 'closed' && <span className="text-xs text-gray-400 ml-1">（已結束）</span>}
                </label>
              ))}
            </div>
            <div className="px-6 py-3 border-t border-gray-100 bg-gray-50 rounded-b-2xl flex items-center justify-between">
              <span className="text-xs text-gray-500">
                已選 {exportCandidates.filter(c => c.checked).length} 個活動
              </span>
              <div className="flex gap-2">
                <button onClick={() => setShowExportModal(false)} className="text-sm text-gray-500 hover:text-gray-700 px-4 py-2">取消</button>
                <button
                  onClick={handleConfirmExport}
                  disabled={exporting || exportCandidates.filter(c => c.checked).length === 0}
                  className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50"
                >
                  {exporting ? '匯出中…' : '確認匯出'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 匯入預覽 Modal */}
      {showImportModal && importData && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-800">📥 匯入活動模板</h3>
            </div>
            <div className="px-6 py-4 max-h-72 overflow-y-auto">
              <p className="text-xs text-gray-500 mb-3">
                來源：{importData._source}（{importData._exported_at} 匯出）
                ，共 {importData._count ?? importData.events.length} 個活動：
              </p>
              <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 rounded px-2 py-1 mb-2 border-b pb-2">
                <input
                  type="checkbox"
                  checked={importSelected.length === importData.events.length}
                  onChange={e => setImportSelected(e.target.checked ? importData.events.map((_, i) => i) : [])}
                  className="w-4 h-4 accent-amber-600 flex-shrink-0"
                />
                <span className="text-sm font-medium text-gray-700">全選 / 全不選</span>
              </label>
              <ul className="space-y-1 mb-4">
                {importData.events.map((ev, i) => (
                  <li key={i}>
                    <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 rounded px-2 py-1.5">
                      <input
                        type="checkbox"
                        checked={importSelected.includes(i)}
                        onChange={e => setImportSelected(prev =>
                          e.target.checked ? [...prev, i] : prev.filter(x => x !== i)
                        )}
                        className="w-4 h-4 accent-amber-600 flex-shrink-0"
                      />
                      <span className="text-sm text-gray-700">
                        {ev.name}
                        <span className="text-gray-400 ml-1">（{ev.location || '地點未填'}，{ev.fields?.length ?? 0} 個欄位）</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 text-xs text-amber-700 space-y-1">
                <p>⚠️ 所有活動日期未設定，匯入後請逐一補填</p>
                <p>⚠️ 封面圖需重新上傳</p>
              </div>
            </div>
            <div className="px-6 py-3 border-t border-gray-100 bg-gray-50 rounded-b-2xl flex justify-end gap-2">
              <button
                onClick={() => { setShowImportModal(false); setImportData(null); setImportSelected([]) }}
                className="text-sm text-gray-500 hover:text-gray-700 px-4 py-2"
              >
                取消
              </button>
              <span className="text-xs text-gray-400 mr-2">已選 {importSelected.length} 個</span>
              <button
                onClick={handleConfirmImport}
                disabled={importing || importSelected.length === 0}
                className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                {importing ? '匯入中…' : '確認匯入'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 內建模板 Modal */}
      {showBuiltinModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-800">📋 選擇內建活動模板</h3>
              <p className="text-xs text-gray-400 mt-1">來源：普宜精舍（共 {DEFAULT_TEMPLATES.length} 個通用活動）</p>
            </div>
            <div className="px-6 py-4 max-h-96 overflow-y-auto space-y-1">
              <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 rounded px-2 py-1.5 mb-2 border-b pb-2">
                <input
                  type="checkbox"
                  checked={builtinSelected.length === DEFAULT_TEMPLATES.length}
                  onChange={e => setBuiltinSelected(e.target.checked ? DEFAULT_TEMPLATES.map((_, i) => i) : [])}
                  className="w-4 h-4 accent-amber-600 flex-shrink-0"
                />
                <span className="text-sm font-medium text-gray-700">全選 / 全不選</span>
              </label>
              {DEFAULT_TEMPLATES.map((tmpl, i) => (
                <label key={i} className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 rounded px-2 py-1.5">
                  <input
                    type="checkbox"
                    checked={builtinSelected.includes(i)}
                    onChange={e => setBuiltinSelected(prev =>
                      e.target.checked ? [...prev, i] : prev.filter(x => x !== i)
                    )}
                    className="w-4 h-4 accent-amber-600 flex-shrink-0"
                  />
                  <div className="min-w-0">
                    <span className="text-sm text-gray-700">{tmpl.name}</span>
                    <span className="text-xs text-gray-400 ml-2">{tmpl.fields?.length ?? 0} 個欄位</span>
                  </div>
                </label>
              ))}
            </div>
            <div className="px-6 py-3 border-t border-gray-100 bg-amber-50 rounded-b-2xl">
              <p className="text-xs text-amber-700 mb-2">⚠️ 匯入後為草稿狀態，請逐一補填日期與封面圖</p>
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-500">已選 {builtinSelected.length} 個活動</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => { setShowBuiltinModal(false); setBuiltinSelected([]) }}
                    className="text-sm text-gray-500 hover:text-gray-700 px-4 py-2"
                  >取消</button>
                  <button
                    onClick={handleConfirmBuiltinImport}
                    disabled={importingBuiltin || builtinSelected.length === 0}
                    className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {importingBuiltin ? '匯入中…' : '確認匯入'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 區間手動產生 Modal */}
      {generateTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-gray-800">▶ 產生定期活動</h3>
                <p className="text-xs text-gray-500 mt-0.5">{generateTarget.name}</p>
              </div>
              <button onClick={() => setGenerateTarget(null)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
            </div>
            <div className="px-6 py-4 space-y-4 overflow-y-auto flex-1">
              {/* 日期範圍 */}
              <div className="flex gap-3 items-end">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-gray-600 mb-1">起始日</label>
                  <input type="date" value={generateRange.start}
                    onChange={async e => {
                      const v = e.target.value
                      setGenerateRange(r => ({ ...r, start: v }))
                      await refreshGeneratePreview(generateTarget, v, generateRange.end)
                    }}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400" />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-medium text-gray-600 mb-1">結束日</label>
                  <input type="date" value={generateRange.end}
                    onChange={async e => {
                      const v = e.target.value
                      setGenerateRange(r => ({ ...r, end: v }))
                      await refreshGeneratePreview(generateTarget, generateRange.start, v)
                    }}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400" />
                </div>
              </div>

              {/* 預覽清單 */}
              <div>
                <p className="text-xs font-medium text-gray-600 mb-2">
                  預覽（{generatePreview.length} 筆，上限 52 筆）
                  {generatePreview.filter(p => !p.exists).length > 0 &&
                    <span className="ml-2 text-indigo-600 font-semibold">
                      ＋{generatePreview.filter(p => !p.exists).length} 筆將新建
                    </span>
                  }
                  {generatePreview.filter(p => p.exists).length > 0 &&
                    <span className="ml-2 text-gray-400">
                      （{generatePreview.filter(p => p.exists).length} 筆已存在，略過）
                    </span>
                  }
                </p>
                {generatePreview.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-4">此區間內無符合週期的日期</p>
                ) : (
                  <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                    {generatePreview.map(({ date, exists }) => (
                      <div key={date}
                        className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-sm ${exists ? 'bg-gray-50 text-gray-400' : 'bg-indigo-50 text-indigo-800'}`}>
                        <span>{date}</span>
                        {exists
                          ? <span className="text-xs text-gray-400">已存在</span>
                          : <span className="text-xs text-indigo-500 font-medium">新建</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
              <button onClick={() => setGenerateTarget(null)}
                className="text-sm text-gray-500 hover:text-gray-700 px-4 py-2">取消</button>
              <button
                onClick={handleGenerate}
                disabled={generating || generatePreview.filter(p => !p.exists).length === 0}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50">
                {generating ? '產生中…' : `確認產生 ${generatePreview.filter(p => !p.exists).length} 筆`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 定期範本 新增/編輯 Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-base font-semibold text-gray-800">{editingTemplate ? '✏️ 編輯定期範本' : '➕ 新增定期範本'}</h3>
            </div>
            <form onSubmit={handleSaveTemplate} className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">活動名稱 <span className="text-red-500">*</span></label>
                <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer mb-1">
                  <input type="checkbox" checked={templateForm.prepend_date}
                    onChange={e => setTemplateForm(f => ({ ...f, prepend_date: e.target.checked }))}
                    className="accent-teal-600" />
                  自動加日期前綴
                </label>
                <input type="text" required value={templateForm.name}
                  onChange={e => setTemplateForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="例：周六晚間共修"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
                {templateForm.prepend_date && templateForm.name && (
                  <p className="text-xs text-gray-400 mt-1">預覽：YYYY/MM/DD {templateForm.name}</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">週期</label>
                <select value={templateForm.frequency}
                  onChange={e => setTemplateForm(f => ({ ...f, frequency: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                  <option value="weekly">每週</option>
                  <option value="monthly">每月</option>
                </select>
              </div>
              {templateForm.frequency === 'weekly' ? (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">星期幾</label>
                  <select value={templateForm.day_of_week}
                    onChange={e => setTemplateForm(f => ({ ...f, day_of_week: Number(e.target.value) }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                    {['日','一','二','三','四','五','六'].map((d, i) => (
                      <option key={i} value={i}>星期{d}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">每月幾號</label>
                  <input type="number" min="1" max="31" value={templateForm.day_of_month}
                    onChange={e => setTemplateForm(f => ({ ...f, day_of_month: Number(e.target.value) }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">地點</label>
                <input type="text" value={templateForm.location}
                  onChange={e => setTemplateForm(f => ({ ...f, location: e.target.value }))}
                  placeholder="例：普宜精舍"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">活動類型</label>
                <select value={templateForm.event_type}
                  onChange={e => setTemplateForm(f => ({ ...f, event_type: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                  <option value="temple">精舍活動</option>
                  <option value="mountain">外出活動</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">報名方式</label>
                <select
                  value={templateForm.walkin_mode ? 'walkin' : templateForm.offline_registration ? 'offline' : templateForm.kiosk_open ? 'kiosk' : 'none'}
                  onChange={e => {
                    const mode = e.target.value
                    setTemplateForm(f => ({
                      ...f,
                      kiosk_open: mode === 'kiosk' || mode === 'walkin',
                      walkin_mode: mode === 'walkin',
                      offline_registration: mode === 'offline',
                    }))
                  }}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400">
                  <option value="kiosk">線上刷卡報名（一般活動）</option>
                  <option value="walkin">自由刷卡參加（無需填表）</option>
                  <option value="offline">洽詢精舍報名（電話／現場）</option>
                  <option value="none">暫不開放報名</option>
                </select>
              </div>
              <div>
                <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                  <input type="checkbox" checked={templateForm.show_on_activities}
                    onChange={e => setTemplateForm(f => ({ ...f, show_on_activities: e.target.checked }))}
                    className="w-4 h-4 accent-teal-600" />
                  顯示在活動介紹頁
                </label>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                <label className="flex items-center gap-2 text-sm text-amber-800 cursor-pointer font-medium">
                  <input type="checkbox" checked={templateForm.auto_create}
                    onChange={e => setTemplateForm(f => ({ ...f, auto_create: e.target.checked }))}
                    className="w-4 h-4 accent-amber-600" />
                  🤖 自動建立（時間到自動產生活動）
                </label>
                <p className="text-xs text-amber-600 mt-1">啟用後每天 07:00 自動建立未來 14 天的活動</p>
              </div>
              {/* 義工存取設定 */}
              {volunteers.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">👤 開放義工帳號</label>
                  <p className="text-xs text-gray-400 mb-2">勾選的義工，每次自動建立活動後即可直接登入後台協助刷卡。</p>
                  <div className="space-y-1 border border-gray-200 rounded-lg px-3 py-2 max-h-32 overflow-y-auto">
                    {volunteers.map(v => (
                      <label key={v.id} className="flex items-center gap-2 cursor-pointer text-sm text-gray-700 py-0.5">
                        <input
                          type="checkbox"
                          checked={(templateForm.volunteer_ids || []).includes(v.id)}
                          onChange={e => setTemplateForm(f => ({
                            ...f,
                            volunteer_ids: e.target.checked
                              ? [...(f.volunteer_ids || []), v.id]
                              : (f.volunteer_ids || []).filter(id => id !== v.id)
                          }))}
                          className="w-4 h-4 accent-amber-600"
                        />
                        <span>{v.display_name && v.display_name !== v.email ? v.display_name : v.email}</span>
                        {v.display_name && v.display_name !== v.email && (
                          <span className="text-xs text-gray-400">{v.email}</span>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* 預設動態欄位 */}
              <details className="border border-gray-200 rounded-lg overflow-hidden">
                <summary className="flex items-center justify-between px-3 py-2.5 bg-gray-50 cursor-pointer text-sm font-medium text-gray-700 select-none">
                  <span>📋 預設報名欄位（{(templateForm.fields || []).length} 個）</span>
                  <span className="text-gray-400 text-xs">點開設定</span>
                </summary>
                <div className="px-3 py-3 space-y-2">
                  <p className="text-xs text-gray-400">每次自動或手動建立活動時，這些欄位會自動帶入。</p>
                  {(templateForm.fields || []).map((field, i) => (
                    <FieldRow
                      key={i}
                      field={field}
                      allFields={templateForm.fields}
                      {...tmplFieldList.rowProps(i)}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={tmplFieldList.addField}
                    className="text-sm text-teal-600 hover:text-teal-800 font-medium px-2 py-1 border border-dashed border-teal-300 rounded-lg w-full transition-colors">
                    ＋ 新增欄位
                  </button>
                </div>
              </details>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowTemplateModal(false)}
                  className="text-sm text-gray-500 hover:text-gray-700 px-4 py-2">取消</button>
                <button type="submit" disabled={savingTemplate}
                  className="bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50">
                  {savingTemplate ? '儲存中…' : editingTemplate ? '儲存變更' : '新增範本'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}