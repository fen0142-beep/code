import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useParams, Link, Navigate } from 'react-router-dom'
import AdminLayout from '../../components/AdminLayout'
import {
  getAllEvents,
  getAllStudents,
  listEventDonors,
  deleteEventDonor,
  listEventDonorFields,
  saveEventDonorFields,
  updateEvent,
} from '../../lib/supabase'
import { TEMPLE_DEFAULT_DONOR_FIELDS } from '../../config/donorFields'
import { downloadTemplate } from '../../lib/donors/donorImportLogic'
import ImportPreviewModal from '../../components/donors/ImportPreviewModal'
import NameConflictModal from '../../components/donors/NameConflictModal'
import DonorFormModal from '../../components/donors/DonorFormModal'
import DonorFieldSettings from '../../components/donors/DonorFieldSettings'
import DonorListTable from '../../components/donors/DonorListTable'
import useDonorImport from '../../components/donors/useDonorImport'
import useDonorFieldDrafts from '../../components/donors/useDonorFieldDrafts'
import { getDonorPageMode } from '../../lib/donors/donorPageMode'

// ── 主頁面 ──────────────────────────────────────────────────
export default function DonorManagePage() {
  const { id } = useParams()
  const [eventName, setEventName] = useState('')
  const [eventInfo, setEventInfo] = useState(null) // 完整活動資料（判斷是否為回山活動、要導向回山頁）
  const [ticketCopies, setTicketCopies] = useState(1) // 出單機預設列印份數

  const [donors, setDonors]       = useState([])
  const [students, setStudents]   = useState([])
  const [fields, setFields]       = useState([]) // event_donor_fields（有序）
  const [loading, setLoading]     = useState(true)
  const [msg, setMsg]             = useState('')
  const fileInputRef = useRef(null)

  // 單筆新增 / 編輯
  const [formOpen, setFormOpen]   = useState(false)
  const [editingDonor, setEditingDonor] = useState(null)

  // 欄位設定
  const { cleanedDrafts, resetDrafts, draftProps } = useDonorFieldDrafts() // 編輯中的草稿
  const [savingFields, setSavingFields] = useState(false)

  // 載入
  const load = useCallback(async () => {
    setLoading(true)
    const [donorsRes, studentsRes, eventsRes, fieldsRes] = await Promise.all([
      listEventDonors(id),
      getAllStudents(''),
      getAllEvents({ excludeCanary: true }),
      listEventDonorFields(id),
    ])
    setDonors(donorsRes.donors || [])
    setStudents(studentsRes.students || [])
    const ev = (eventsRes.events || []).find(e => e.event_id === id)
    setEventName(ev?.name ?? '')
    setEventInfo(ev || null)
    setTicketCopies(ev?.donor_ticket_default_copies ?? 1)

    // 回山活動會被導到回山頁，不要在這裡替它補建精舍法會的預設欄位
    if (getDonorPageMode(ev) === 'mountain') { setLoading(false); return }

    let currentFields = fieldsRes.fields || []
    // 該活動從沒設定過欄位 → 自動補建 5 個預設欄位，確保任何法會第一次打開都有東西可用
    if (currentFields.length === 0) {
      await saveEventDonorFields(id, TEMPLE_DEFAULT_DONOR_FIELDS)
      const refetched = await listEventDonorFields(id)
      currentFields = refetched.fields || []
    }
    setFields(currentFields)
    resetDrafts(currentFields)
    setLoading(false)
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  // 顯示訊息（自動消失）
  function flash(text) {
    setMsg(text)
    setTimeout(() => setMsg(''), 3000)
  }

  // 匯入流程（選檔、預覽、同名、覆蓋前刪除確認）
  const imp = useDonorImport({ eventId: id, fields, students, onImported: load, onMessage: flash })

  // ── 欄位設定 ────────────────────────────────────────────────
  async function handleSaveFields() {
    const cleaned = cleanedDrafts()
    if (cleaned.length === 0) { flash('❌ 至少需要一個欄位'); return }
    setSavingFields(true)
    const { success, error } = await saveEventDonorFields(id, cleaned)
    await updateEvent(id, { donor_ticket_default_copies: ticketCopies })
    setSavingFields(false)
    if (!success) { flash(`❌ 儲存欄位失敗：${error}`); return }
    await load()
    flash('✅ 欄位設定已儲存')
  }

  // ── 單筆新增 / 編輯 ─────────────────────────────────────────
  function openCreate() {
    setEditingDonor(null)
    setFormOpen(true)
  }
  function openEdit(donor) {
    setEditingDonor(donor)
    setFormOpen(true)
  }
  async function handleDeleteDonor(donor) {
    if (!confirm(`確定刪除「${donor.name}」的功德主紀錄？`)) return
    const { success, error } = await deleteEventDonor(donor.donor_id)
    if (!success) { flash(`❌ 刪除失敗：${error}`); return }
    await load()
    flash('✅ 已刪除')
  }

  // ── students option（給單筆新增的下拉用）─────────────────────
  const studentOptions = useMemo(() => students.map(s => ({
    value: s.student_id,
    label: s.name,
    sublabel: s.student_id + (s.student_classes?.length
      ? '・' + s.student_classes.map(c => c.class_name + (c.group_name ? ' ' + c.group_name : '')).join('／')
      : ''),
  })), [students])

  // 舊書籤保護：回山活動（勾功德主通知）一律導到回山專用頁
  if (getDonorPageMode(eventInfo) === 'mountain') {
    return <Navigate to={`/admin/events/${id}/mountain-donors`} replace />
  }

  return (
    <AdminLayout>
      {/* 麵包屑 */}
      <div className="flex items-center gap-2 text-sm text-gray-500 mb-4">
        <Link to="/admin/events" className="hover:text-purple-700">活動管理</Link>
        <span>/</span>
        <Link to={`/admin/events/${id}`} className="hover:text-purple-700">{eventName || '活動'}</Link>
        <span>/</span>
        <span className="text-gray-800 font-medium">🪷 功德主管理</span>
      </div>

      {/* 標題列 */}
      <div className="flex items-center justify-between mb-5 gap-3">
        <h2 className="text-xl font-bold text-gray-800">🪷 功德主管理</h2>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to={`/admin/events/${id}`}
            className="text-sm text-gray-500 hover:text-purple-700"
          >← 返回活動</Link>
        </div>
      </div>

      {/* 訊息列 */}
      {msg && (
        <p className="text-sm mb-4 px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg">{msg}</p>
      )}

      {/* 欄位設定摺疊區塊 */}
      <DonorFieldSettings
        {...draftProps}
        onSave={handleSaveFields}
        saving={savingFields}
        ticketCopies={ticketCopies}
        onTicketCopiesChange={setTicketCopies}
      />

      {/* 操作區：模板下載 / 匯入 / 單筆新增 */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 mb-5">
        <p className="text-sm font-semibold text-gray-700 mb-3">📁 名單管理</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => downloadTemplate(fields)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border-2 border-purple-300 text-purple-700 rounded-lg text-sm font-medium hover:bg-purple-50 transition-colors"
          >
            📥 下載 Excel 模板
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-medium transition-colors"
          >
            📤 上傳 Excel 匯入
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={imp.handleFileChange}
          />
          <span className="text-gray-300">|</span>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border-2 border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            ＋ 單筆新增
          </button>
        </div>
        {imp.parseError && (
          <p className="text-sm text-red-600 mt-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            ❌ {imp.parseError}
          </p>
        )}
        <p className="text-xs text-gray-500 mt-3">
          欄位：學員編號（可空白）、姓名、{fields.map(f => f.field_label).join('、')} — 顯示時空白欄位不會出現
        </p>
      </div>

      {/* 功德主清單 */}
      <DonorListTable
        donors={donors}
        fields={fields}
        loading={loading}
        onEdit={openEdit}
        onDelete={handleDeleteDonor}
      />

      {/* 匯入 preview modal */}
      {imp.previewOpen && <ImportPreviewModal {...imp.previewModalProps} />}

      {/* 匯入撞名處理 modal */}
      {imp.nameConflicts && <NameConflictModal {...imp.conflictModalProps} />}

      {/* 單筆新增 / 編輯 modal */}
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
