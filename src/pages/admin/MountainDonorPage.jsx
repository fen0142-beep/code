// 回山活動（勾「此活動含功德主通知」）專用的功德主管理頁：欄位、匯入（只收已報名者）、名單（含車次／LINE）、先發一次通知
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useParams, Link, Navigate } from 'react-router-dom'
import AdminLayout from '../../components/AdminLayout'
import {
  getAllEvents,
  getAllStudents,
  deleteEventDonor,
  listEventDonorFields,
  saveEventDonorFields,
  listEventDonorsForDayOf,
  getRegistrationsWithStudents,
} from '../../lib/supabase'
import { buildDonorMessage, buildExtraFieldLines, sendDonorNotifications } from '../../lib/donorNotify'
import { MOUNTAIN_DEFAULT_DONOR_FIELDS, MOUNTAIN_SYSTEM_KEYS } from '../../config/donorFields'
import { downloadTemplate } from '../../lib/donors/donorImportLogic'
import { getDonorPageMode } from '../../lib/donors/donorPageMode'
import ImportPreviewModal from '../../components/donors/ImportPreviewModal'
import NameConflictModal from '../../components/donors/NameConflictModal'
import DonorFormModal from '../../components/donors/DonorFormModal'
import SendNotifyModal from '../../components/donors/SendNotifyModal'
import DonorFieldSettings from '../../components/donors/DonorFieldSettings'
import DonorListTable from '../../components/donors/DonorListTable'
import useDonorImport from '../../components/donors/useDonorImport'
import useDonorFieldDrafts from '../../components/donors/useDonorFieldDrafts'

function eventDateLabel(ev) {
  if (!ev?.date_start) return ''
  if (ev.date_end && ev.date_end !== ev.date_start) return `${ev.date_start} ～ ${ev.date_end}`
  return ev.date_start
}

// 名單表格額外欄：車次、LINE 綁定
const EXTRA_COLUMNS = [
  { header: '車次', render: d => d.carName || <span className="text-gray-400">尚未排車</span> },
  { header: 'LINE', render: d => (d.lineBound ? '✅ 已綁定' : <span className="text-gray-300">—</span>) },
]

export default function MountainDonorPage() {
  const { id } = useParams()
  const [event, setEvent]         = useState(null)
  const [eventLoaded, setEventLoaded] = useState(false)
  const [donors, setDonors]       = useState([]) // listEventDonorsForDayOf（含 carName、lineBound）
  const [students, setStudents]   = useState([])
  const [registrations, setRegistrations] = useState([])
  const [fields, setFields]       = useState([])
  const [loading, setLoading]     = useState(true)
  const [msg, setMsg]             = useState('')
  const fileInputRef = useRef(null)

  const [formOpen, setFormOpen]   = useState(false)
  const [editingDonor, setEditingDonor] = useState(null)
  const { cleanedDrafts, resetDrafts, draftProps } = useDonorFieldDrafts()
  const [savingFields, setSavingFields] = useState(false)

  // 先發一次通知
  const [sendModalOpen, setSendModalOpen] = useState(false)
  const [sendLoading, setSendLoading] = useState(false)
  const [sendCandidates, setSendCandidates] = useState([])
  const [sendChecked, setSendChecked] = useState(new Set())
  const [sending, setSending] = useState(false)
  const [sendResult, setSendResult] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const [eventsRes, donorsRes, studentsRes, fieldsRes, regRes] = await Promise.all([
      getAllEvents({ excludeCanary: true }),
      listEventDonorsForDayOf(id),
      getAllStudents(''),
      listEventDonorFields(id),
      getRegistrationsWithStudents(id),
    ])
    const ev = (eventsRes.events || []).find(e => e.event_id === id) || null
    setEvent(ev)
    setEventLoaded(true)
    // 不是回山活動就不補建欄位（頁面會導走或顯示提示）
    if (getDonorPageMode(ev) !== 'mountain') { setLoading(false); return }

    setDonors(donorsRes.donors || [])
    setStudents(studentsRes.students || [])
    setRegistrations(regRes.registrations || [])
    let currentFields = fieldsRes.fields || []
    // 第一次打開且沒有欄位 → 寫入回山預設欄位（合影波次、備註）；已有欄位就照用
    if (currentFields.length === 0) {
      await saveEventDonorFields(id, MOUNTAIN_DEFAULT_DONOR_FIELDS)
      const refetched = await listEventDonorFields(id)
      currentFields = refetched.fields || []
    }
    setFields(currentFields)
    resetDrafts(currentFields)
    setLoading(false)
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  function flash(text) {
    setMsg(text)
    setTimeout(() => setMsg(''), 3000)
  }

  // 匯入：一律排除查無本場報名的人（沒有「保留查無報名」選項）
  const imp = useDonorImport({
    eventId: id, fields, students, allowKeepUnregistered: false, onImported: load, onMessage: flash,
  })

  async function handleSaveFields() {
    const cleaned = cleanedDrafts()
    if (cleaned.length === 0) { flash('❌ 至少需要一個欄位'); return }
    setSavingFields(true)
    const { success, error } = await saveEventDonorFields(id, cleaned)
    setSavingFields(false)
    if (!success) { flash(`❌ 儲存欄位失敗：${error}`); return }
    await load()
    flash('✅ 欄位設定已儲存')
  }

  function openEdit(donor) { setEditingDonor(donor); setFormOpen(true) }
  async function handleDeleteDonor(donor) {
    if (!confirm(`確定刪除「${donor.name}」的功德主紀錄？`)) return
    const { success, error } = await deleteEventDonor(donor.donor_id)
    if (!success) { flash(`❌ 刪除失敗：${error}`); return }
    await load()
    flash('✅ 已刪除')
  }

  // 單筆新增只能從本活動已報名的學員選（去重、不含訪客）
  const studentOptions = useMemo(() => {
    const seen = new Set()
    const opts = []
    for (const r of registrations) {
      if (!r.student_id || seen.has(r.student_id)) continue
      seen.add(r.student_id)
      const classes = r.students?.student_classes || []
      opts.push({
        value: r.student_id,
        label: r.students?.name || r.student_id,
        sublabel: r.student_id + (classes.length
          ? '・' + classes.map(c => c.class_name + (c.group_name ? ' ' + c.group_name : '')).join('／')
          : ''),
      })
    }
    return opts
  }, [registrations])

  // ── 先發一次通知 ────────────────────────────────────────────
  function messageFor(d) {
    return buildDonorMessage({
      eventName: event?.name || '',
      eventDateLabel: eventDateLabel(event),
      donorName: d.name,
      carName: d.carName,
      photoWave: d.answers?.photo_wave,
      note: d.answers?.donor_note,
      extraFields: buildExtraFieldLines(fields, d.answers),
    })
  }
  async function openSendModal() {
    setSendModalOpen(true)
    setSendResult(null)
    setSendLoading(true)
    const { donors: d } = await listEventDonorsForDayOf(id)
    const eligible = (d || []).filter(x => x.lineBound)
    setSendCandidates(eligible)
    setSendChecked(new Set(eligible.map(x => x.donor_id)))
    setSendLoading(false)
  }
  function toggleSendChecked(donorId) {
    setSendChecked(prev => {
      const next = new Set(prev)
      if (next.has(donorId)) next.delete(donorId)
      else next.add(donorId)
      return next
    })
  }
  async function handleSendNotifications() {
    setSending(true)
    const items = sendCandidates
      .filter(d => sendChecked.has(d.donor_id))
      .map(d => ({ donor_id: d.donor_id, student_id: d.student_id, name: d.name, message_text: messageFor(d) }))
    const res = await sendDonorNotifications({ eventId: id, items })
    setSending(false)
    setSendResult(res)
  }
  const firstChecked = sendCandidates.find(d => sendChecked.has(d.donor_id))
  const previewText = firstChecked ? messageFor(firstChecked) : ''

  // ── 依活動設定導向（不信任網址）──────────────────────────────
  const mode = getDonorPageMode(event)
  if (eventLoaded && mode === 'temple') {
    return <Navigate to={`/admin/events/${id}/donors`} replace />
  }
  if (eventLoaded && mode !== 'mountain') {
    return (
      <AdminLayout>
        <p className="text-gray-600 py-8">此活動未勾選功德主通知</p>
        <Link to={`/admin/events/${id}`} className="text-sm text-purple-700 hover:text-purple-900">← 返回活動</Link>
      </AdminLayout>
    )
  }

  return (
    <AdminLayout>
      {/* 麵包屑 */}
      <div className="flex items-center gap-2 text-sm text-gray-500 mb-4">
        <Link to="/admin/events" className="hover:text-purple-700">活動管理</Link>
        <span>/</span>
        <Link to={`/admin/events/${id}`} className="hover:text-purple-700">{event?.name || '活動'}</Link>
        <span>/</span>
        <span className="text-gray-800 font-medium">🪷 功德主管理</span>
      </div>

      {/* 標題列 */}
      <div className="flex flex-wrap items-center justify-between mb-5 gap-3">
        <h2 className="text-xl font-bold text-gray-800">🪷 功德主管理</h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={openSendModal}
            className="bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >📨 先發一次通知</button>
          <Link
            to={`/admin/events/${id}/donor-dayof`}
            className="bg-white border-2 border-orange-300 text-orange-700 hover:bg-orange-50 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >📅 前往當天資訊管理</Link>
          <Link to={`/admin/events/${id}`} className="text-sm text-gray-500 hover:text-purple-700">← 返回活動</Link>
        </div>
      </div>

      {msg && (
        <p className="text-sm mb-4 px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg">{msg}</p>
      )}

      {/* 欄位設定：合影波次、備註為系統欄位（可改名、可排序、不可刪除）；沒有出單機份數 */}
      <DonorFieldSettings
        {...draftProps}
        onSave={handleSaveFields}
        saving={savingFields}
        showTicketCopies={false}
        lockedKeys={MOUNTAIN_SYSTEM_KEYS}
      />

      {/* 操作區：模板下載 / 匯入 / 單筆新增 */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 mb-5">
        <p className="text-sm font-semibold text-gray-700 mb-3">📁 名單管理</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => downloadTemplate(fields)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border-2 border-purple-300 text-purple-700 rounded-lg text-sm font-medium hover:bg-purple-50 transition-colors"
          >📥 下載 Excel 模板</button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-medium transition-colors"
          >📤 上傳 Excel 匯入</button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={imp.handleFileChange}
          />
          <span className="text-gray-300">|</span>
          <button
            onClick={() => { setEditingDonor(null); setFormOpen(true) }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border-2 border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
          >＋ 單筆新增</button>
        </div>
        {imp.parseError && (
          <p className="text-sm text-red-600 mt-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2">❌ {imp.parseError}</p>
        )}
        <p className="text-xs text-gray-500 mt-3">
          欄位：學員編號（可空白）、姓名、{fields.map(f => f.field_label).join('、')} — 只有報名本活動的人才能匯入，查無報名者會自動排除
        </p>
      </div>

      <DonorListTable
        donors={donors}
        fields={fields}
        loading={loading}
        onEdit={openEdit}
        onDelete={handleDeleteDonor}
        extraColumns={EXTRA_COLUMNS}
      />

      {imp.previewOpen && <ImportPreviewModal {...imp.previewModalProps} allowKeepUnregistered={false} />}
      {imp.nameConflicts && <NameConflictModal {...imp.conflictModalProps} />}

      {sendModalOpen && (
        <SendNotifyModal
          loading={sendLoading}
          candidates={sendCandidates}
          checked={sendChecked}
          onToggle={toggleSendChecked}
          sending={sending}
          sendResult={sendResult}
          onClose={() => setSendModalOpen(false)}
          onConfirm={handleSendNotifications}
          previewText={previewText}
        />
      )}

      {formOpen && (
        <DonorFormModal
          eventId={id}
          fields={fields}
          editingDonor={editingDonor}
          studentOptions={studentOptions}
          onClose={() => setFormOpen(false)}
          onSaved={async () => { setFormOpen(false); await load(); flash('✅ 已儲存') }}
        />
      )}
    </AdminLayout>
  )
}
