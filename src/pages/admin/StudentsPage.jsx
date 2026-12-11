import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import * as XLSX from '@e965/xlsx'
import { QRCodeSVG } from 'qrcode.react'
import AdminLayout from '../../components/AdminLayout'
import { getAllStudents, importStudents, setStudentActive, refreshClassRoster, deactivateStudentsByIds, getClassLeaders } from '../../lib/supabase'
import { getBindingUrl } from '../../lib/lineBinding'
import { getStaleClassSummary, removeStaleClasses, getMissingActiveStudents, deactivateStudents } from '../../lib/rosterCleanup'
import RosterCleanupPanel from '../../components/RosterCleanupPanel'
import AddStudentModal from '../../components/students/AddStudentModal'
import EditStudentModal from '../../components/students/EditStudentModal'
import ClassLeadersModal from '../../components/students/ClassLeadersModal'
import { leaderBadgesByStudent } from '../../lib/classLeaders'

// ── 下載模板 ─────────────────────────────────────────────────
function downloadTemplate() {
  const ws = XLSX.utils.aoa_to_sheet([
    ['學員編號', '姓名', '班級', '組別', '電話'],
    ['115005662', '王大明', '初級日間班', '1 組', '0912345678'],
    ['115005663', '李小華', '中級夜間班', '', ''],
  ])
  ws['!cols'] = [{ wch: 14 }, { wch: 10 }, { wch: 16 }, { wch: 10 }, { wch: 14 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '學員名單')
  XLSX.writeFile(wb, '學員匯入模板.xlsx')
}

// ── 欄位映射：支援多種中文表頭名稱 ────────────────────────────
const COL_ALIASES = {
  student_id: ['學員編號', '編號', 'student_id', 'StudentID'],
  name: ['姓名', 'name', 'Name'],
  class_name: ['班級', '班別', 'class_name', 'ClassName'],
  group_name: ['組別', 'group_name', 'GroupName'],
  phone: ['電話', 'phone', '行動電話', '手機', 'Phone'],
}

function mapRow(rawRow) {
  const keys = Object.keys(rawRow)
  const row = {}
  for (const [field, aliases] of Object.entries(COL_ALIASES)) {
    const key = keys.find(k => aliases.includes(k.trim()))
    row[field] = key ? String(rawRow[key] ?? '').trim() : ''
  }
  return row
}

// ── 中台格式解析 helpers ──────────────────────────────────────

function deriveClassName(fileName) {
  const base = fileName.replace(/\.[^.]+$/, '')
  const parts = base.split('_')
  if (parts.length < 2) return ''
  const seg = parts[1]
  if (seg.length < 2) return seg
  const timeChar = seg[1]
  const expanded = timeChar === '日' ? '日間' : timeChar === '夜' ? '夜間' : timeChar
  return expanded + seg.slice(2)
}

function parseZhongtaiSheet(workbook, fileName) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

  // Find header row: first row that contains "學員編號"
  let headerIdx = -1
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const row = rows[i]
    if (row.some(cell => String(cell).replace(/\s|\n/g, '').includes('學員編號'))) {
      headerIdx = i
      break
    }
  }
  if (headerIdx === -1) return { students: [], error: '找不到表頭列（含「學員編號」）' }

  const headers = rows[headerIdx].map(c => String(c).replace(/\s|\n/g, ''))

  const colIdx = {
    student_id: headers.findIndex(h => h.includes('學員編號')),
    name:       headers.findIndex(h => h.includes('姓名')),
    gender:     headers.findIndex(h => h.includes('性別')),
    group:      headers.findIndex(h => h.includes('組別') && !h.includes('組號')),
  }

  if (colIdx.student_id === -1 || colIdx.name === -1) {
    return { students: [], error: '表頭缺少必要欄位（學員編號/姓名）' }
  }

  const students = []
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i]
    const id   = String(row[colIdx.student_id] ?? '').trim()
    const name = String(row[colIdx.name] ?? '').trim()
    if (!id || !name) continue
    if (name.includes('範例') || name.includes('上傳前請刪除')) continue

    const gender  = colIdx.gender !== -1 ? String(row[colIdx.gender] ?? '').trim() : ''
    const groupRaw = colIdx.group !== -1  ? String(row[colIdx.group] ?? '').trim()  : ''
    let group_name = null
    if (groupRaw && groupRaw !== '0' && gender) {
      group_name = `${gender}${groupRaw}組`
    }

    students.push({ student_id: id, name, group_name })
  }

  return { students, error: null }
}

// ── 匯出名單 ─────────────────────────────────────────────────
async function exportStudents() {
  const { students: all } = await getAllStudents('')
  const active = all.filter(s => s.active !== false)
  active.sort((a, b) => String(a.student_id).localeCompare(String(b.student_id)))

  const rows = [['學員編號', '姓名', '班級', '組別', '電話']]
  for (const s of active) {
    if (s.student_classes && s.student_classes.length > 0) {
      for (const c of s.student_classes) {
        rows.push([s.student_id, s.name, c.class_name || '', c.group_name || '', s.phone || ''])
      }
    } else {
      rows.push([s.student_id, s.name, '', '', s.phone || ''])
    }
  }

  const today = new Date()
  const ymd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!cols'] = [{ wch: 14 }, { wch: 10 }, { wch: 16 }, { wch: 10 }, { wch: 14 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '學員主檔')
  XLSX.writeFile(wb, `學員主檔_匯出_${ymd}.xlsx`)
}

// ── 主頁面 ──────────────────────────────────────────────────
export default function StudentsPage() {
  const [students, setStudents] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [showInactive, setShowInactive] = useState(false)

  // 匯入狀態
  const [importModal, setImportModal] = useState(false)
  const [importRows, setImportRows] = useState([])
  const [parseError, setParseError] = useState('')
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState(null)
  const [classMode, setClassMode] = useState('replace')
  const [deactivateMissing, setDeactivateMissing] = useState(false)
  const fileInputRef = useRef(null)

  // 無班級標未在籍狀態
  const [noClassModal, setNoClassModal] = useState(false)
  const [noClassList, setNoClassList] = useState([])
  const [noClassLoading, setNoClassLoading] = useState(false)
  const [noClassWorking, setNoClassWorking] = useState(false)
  const [noClassResult, setNoClassResult] = useState(null)

  // LINE 綁定 QR code 批次產生狀態
  const [qrModalOpen, setQrModalOpen] = useState(false)

  // 中台上課紀錄匯入狀態
  const [rosterModal, setRosterModal] = useState(false)
  const [rosterItems, setRosterItems] = useState([])
  const [rosterImporting, setRosterImporting] = useState(false)
  const [rosterResult, setRosterResult] = useState(null)
  const [rosterError, setRosterError] = useState('')
  const rosterFileInputRef = useRef(null)
  // 完整學期清除（勾選、預覽、確認；清除結果）
  const [rosterFullTerm, setRosterFullTerm] = useState(false)
  const [rosterDeactivateMissing, setRosterDeactivateMissing] = useState(false)
  const [rosterPreview, setRosterPreview] = useState(null)
  const [rosterConfirmed, setRosterConfirmed] = useState(false)
  const [rosterCleanupResult, setRosterCleanupResult] = useState(null)

  // 單筆新增（視窗內容見 components/students/AddStudentModal.jsx）
  const [addModal, setAddModal] = useState(false)

  // 編輯學員（點學員姓名開啟；視窗內容見 components/students/EditStudentModal.jsx）
  const [editStudent, setEditStudent] = useState(null)
  // 刪除學員成功後，清單上方的提示
  const [deletedMsg, setDeletedMsg] = useState('')

  // 班級幹部（視窗見 components/students/ClassLeadersModal.jsx；姓名旁「班長／學長」標籤）
  const [leadersModal, setLeadersModal] = useState(false)
  const [classLeaders, setClassLeaders] = useState([])
  const loadLeaders = useCallback(async () => { const { leaders } = await getClassLeaders(); setClassLeaders(leaders) }, [])
  useEffect(() => { loadLeaders() }, [loadLeaders])
  const leaderBadges = useMemo(() => leaderBadgesByStudent(classLeaders, students), [classLeaders, students])

  const load = useCallback(async (q = '') => {
    setLoading(true)
    const { students: data } = await getAllStudents(q)
    setStudents(data)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const t = setTimeout(() => load(search), 300)
    return () => clearTimeout(t)
  }, [search, load])

  // ── 軟刪除操作 ──────────────────────────────────────────
  async function handleSetActive(student, active) {
    if (!active) {
      const ok = window.confirm(
        `確定將「${student.name}」標記為未在籍？\n資料會保留，QR 仍可查，只是不再列為在籍學員。`
      )
      if (!ok) return
    }
    await setStudentActive(student.student_id, active)
    await load(search)
  }

  // ── 無班級標未在籍 ─────────────────────────────────────────
  async function openNoClassModal() {
    setNoClassLoading(true)
    setNoClassResult(null)
    const { students: all } = await getAllStudents('')
    const noClass = all.filter(
      s => s.active !== false && (!s.student_classes || s.student_classes.length === 0)
    )
    setNoClassList(noClass)
    setNoClassLoading(false)
    setNoClassModal(true)
  }

  async function handleDeactivateNoClass() {
    setNoClassWorking(true)
    const ids = noClassList.map(s => s.student_id)
    const { success, count, error } = await deactivateStudentsByIds(ids)
    setNoClassWorking(false)
    if (!success) {
      alert(`標記失敗：${error}`)
      return
    }
    setNoClassResult(count)
    await load()
  }

  function closeNoClassModal() {
    setNoClassModal(false)
    setNoClassList([])
    setNoClassResult(null)
  }

  // 從已載入學員整理現有班級清單
  const existingClasses = useMemo(() => {
    const set = new Set()
    for (const s of students) {
      for (const c of s.student_classes || []) {
        if (c.class_name) set.add(c.class_name)
      }
    }
    return [...set].sort()
  }, [students])

  // ── 中台上課紀錄多檔匯入 ──────────────────────────────────
  function handleRosterFileChange(e) {
    const files = Array.from(e.target.files || [])
    if (!files.length) return
    setRosterError('')
    setRosterResult(null)

    const items = []
    let pending = files.length
    files.forEach((file, idx) => {
      const reader = new FileReader()
      reader.onload = (ev) => {
        let item
        try {
          const wb = XLSX.read(ev.target.result, { type: 'array' })
          const { students: parsed, error } = parseZhongtaiSheet(wb, file.name)
          const derived = deriveClassName(file.name)
          item = {
            id: idx,
            fileName: file.name,
            derived,
            className: derived,
            useCustom: false,
            customClass: '',
            students: parsed,
            parseError: error,
            expanded: false,
            removed: false,
          }
        } catch (err) {
          item = {
            id: idx,
            fileName: file.name,
            derived: '',
            className: '',
            useCustom: false,
            customClass: '',
            students: [],
            parseError: err.message,
            expanded: false,
            removed: false,
          }
        }
        items[idx] = item
        pending--
        if (pending === 0) {
          setRosterItems(items)
          setRosterModal(true)
        }
      }
      reader.readAsArrayBuffer(file)
    })
    e.target.value = ''
  }

  function updateRosterItem(id, patch) {
    setRosterItems(prev => prev.map(it => it.id === id ? { ...it, ...patch } : it))
    resetRosterPreview()
  }

  // 完整學期：檔案或勾選有變動，預覽就作廢，要重新預覽與確認
  function resetRosterPreview() {
    setRosterPreview(null)
    setRosterConfirmed(false)
  }

  // 本次要保留的班名（使用者可能改過的名稱）、各班人數、出現過的學員編號
  function collectRosterKeep() {
    const perClass = new Map()
    const ids = new Set()
    for (const item of rosterItems.filter(it => !it.removed && !it.parseError)) {
      const cn = (item.useCustom ? item.customClass : item.className).trim()
      if (!cn) return { error: `「${item.fileName}」的班級名稱不可為空` }
      if (!perClass.has(cn)) perClass.set(cn, new Set())
      for (const s of item.students) {
        perClass.get(cn).add(s.student_id)
        ids.add(s.student_id)
      }
    }
    return {
      error: null,
      names: [...perClass.keys()],
      keep: [...perClass.entries()].map(([class_name, set]) => ({ class_name, count: set.size })),
      ids: [...ids],
    }
  }

  async function handleRosterPreview() {
    const c = collectRosterKeep()
    if (c.error) { setRosterError(c.error); return }
    if (c.names.length === 0) { setRosterError('保留清單是空的，無法執行清除'); return }
    setRosterError('')
    setRosterConfirmed(false)
    setRosterPreview({ loading: true })
    const summary = await getStaleClassSummary(c.names)
    if (!summary.success) { setRosterPreview({ error: summary.error }); return }
    let missing = []
    if (rosterDeactivateMissing) {
      const m = await getMissingActiveStudents(c.ids)
      if (!m.success) { setRosterPreview({ error: m.error }); return }
      missing = m.students
    }
    setRosterPreview({ keep: c.keep, stale: summary.stale, missing })
  }

  async function handleRosterImport() {
    const fullTerm = rosterFullTerm
    if (fullTerm && (!rosterConfirmed || !rosterPreview?.keep)) return
    setRosterImporting(true)
    setRosterError('')
    setRosterCleanupResult(null)
    const active = rosterItems.filter(it => !it.removed && !it.parseError)
    const results = []
    for (const item of active) {
      const cn = item.useCustom ? item.customClass.trim() : item.className.trim()
      if (!cn) {
        setRosterError(`「${item.fileName}」的班級名稱不可為空`)
        setRosterImporting(false)
        return
      }
      const { success, imported, error } = await refreshClassRoster(cn, item.students)
      results.push({ fileName: item.fileName, className: cn, success, imported, error })
    }
    if (fullTerm) setRosterCleanupResult(await runRosterCleanup(results))
    setRosterImporting(false)
    setRosterResult(results)
    await load()
  }

  // 完整學期：全部檔案成功才清除舊班級，再（選擇性）標記未在籍；任何一步失敗就停
  async function runRosterCleanup(results) {
    const badFile = results.some(r => !r.success) || rosterItems.some(it => !it.removed && it.parseError)
    if (badFile) return { skipped: '因為有檔案失敗，舊班級沒有清除' + (rosterDeactivateMissing ? '，也沒有標記未在籍' : '') }
    const keepNames = results.map(r => r.className)
    const rm = await removeStaleClasses(keepNames)
    if (!rm.success) return { error: `清除舊班級失敗：${rm.error}` + (rosterDeactivateMissing ? '（未標記未在籍）' : '') }
    const out = { removedClasses: rm.removedClasses, removedRows: rm.removedRows, deactivated: null }
    if (rosterDeactivateMissing) {
      const ids = (rosterPreview?.missing || []).map(m => m.student_id)
      const d = await deactivateStudents(ids)
      if (!d.success) return { ...out, error: `標記未在籍失敗：${d.error}` }
      out.deactivated = d.count
    }
    return out
  }

  function closeRosterModal() {
    setRosterModal(false)
    setRosterItems([])
    setRosterResult(null)
    setRosterError('')
    setRosterFullTerm(false)
    setRosterDeactivateMissing(false)
    setRosterCleanupResult(null)
    resetRosterPreview()
  }

  // ── 選檔後解析 ──────────────────────────────────────────
  function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setParseError('')
    setImportResult(null)
    setClassMode('replace')
    setDeactivateMissing(false)

    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const workbook = XLSX.read(ev.target.result, { type: 'array' })
        const sheet = workbook.Sheets[workbook.SheetNames[0]]
        const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' })

        if (raw.length === 0) {
          setParseError('檔案是空的，請確認格式正確')
          return
        }

        const rows = raw.map(mapRow).filter(r => r.student_id && r.name)

        if (rows.length === 0) {
          setParseError('找不到有效資料，請確認有「學員編號」和「姓名」欄位')
          return
        }

        setImportRows(rows)
        setImportModal(true)
      } catch (err) {
        setParseError(`解析失敗：${err.message}`)
      }
    }
    reader.readAsArrayBuffer(file)
    e.target.value = ''
  }

  // ── 確認匯入 ────────────────────────────────────────────
  async function handleImport() {
    setImporting(true)
    const { success, imported, error } = await importStudents(importRows, { classMode, deactivateMissing })
    setImporting(false)

    if (!success) {
      setParseError(`匯入失敗：${error}`)
      return
    }

    setImportResult({ imported })
    await load()
  }

  function closeImportModal() {
    setImportModal(false)
    setImportRows([])
    setParseError('')
    setImportResult(null)
    setClassMode('replace')
    setDeactivateMissing(false)
  }


  // 計算匯入預覽中有幾位學員原本已有班級
  const importedIds = new Set(importRows.map(r => r.student_id))
  const conflictCount = students.filter(
    s => importedIds.has(s.student_id) && s.student_classes && s.student_classes.length > 0
  ).length
  const uniqueStudentCount = importedIds.size

  // 依 showInactive 過濾列表
  const visibleStudents = showInactive ? students : students.filter(s => s.active !== false)

  return (
    <AdminLayout>
      {/* ── 單筆新增 Modal ── */}
      {leadersModal && <ClassLeadersModal onClose={() => setLeadersModal(false)} onSaved={loadLeaders} />}
      {addModal && <AddStudentModal onClose={() => setAddModal(false)} onSaved={() => load()} />}

      {/* ── 編輯學員 Modal ── */}
      {editStudent && (
        <EditStudentModal
          student={editStudent}
          onClose={() => setEditStudent(null)}
          onSaved={() => load(search)}
          onDeleted={async ({ name, studentId }) => {
            setDeletedMsg(`已刪除 ${name}（${studentId}）`)
            await load(search)
          }}
        />
      )}

      {/* ── 無班級標未在籍 Modal ── */}
      {noClassModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 max-h-[80vh] flex flex-col">
            {noClassResult !== null ? (
              <div className="text-center py-8">
                <div className="text-5xl mb-4">✅</div>
                <p className="text-xl font-bold text-gray-800 mb-2">完成</p>
                <p className="text-gray-500">
                  已將 <span className="font-bold text-red-600">{noClassResult}</span> 位學員標記為未在籍
                </p>
                <button onClick={closeNoClassModal} className="mt-8 bg-amber-700 hover:bg-amber-800 text-white font-medium px-10 py-2.5 rounded-xl transition-colors">
                  關閉
                </button>
              </div>
            ) : (
              <>
                <h3 className="text-lg font-bold text-gray-800 mb-1">以下在籍學員目前沒有任何班級</h3>
                {noClassList.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-10 text-gray-400">
                    <div className="text-4xl mb-3">🎉</div>
                    <p className="text-sm">沒有無班級的在籍學員</p>
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-gray-500 mb-3">
                      共 <span className="font-bold text-red-600">{noClassList.length}</span> 位，確認後將標記為未在籍（可用「恢復在籍」還原）
                    </p>
                    <div className="flex-1 overflow-auto border border-gray-200 rounded-xl mb-4 min-h-0">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-gray-50">
                          <tr className="border-b border-gray-100">
                            <th className="text-left px-3 py-2 font-medium text-gray-600">學員編號</th>
                            <th className="text-left px-3 py-2 font-medium text-gray-600">姓名</th>
                          </tr>
                        </thead>
                        <tbody>
                          {noClassList.map(s => (
                            <tr key={s.student_id} className="border-b border-gray-50 hover:bg-red-50/30">
                              <td className="px-3 py-2 font-mono text-gray-400">{s.student_id}</td>
                              <td className="px-3 py-2 font-medium text-gray-700">{s.name}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
                <div className="flex gap-3">
                  <button onClick={closeNoClassModal} className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2.5 rounded-xl transition-colors">
                    {noClassList.length === 0 ? '關閉' : '取消'}
                  </button>
                  {noClassList.length > 0 && (
                    <button
                      onClick={handleDeactivateNoClass}
                      disabled={noClassWorking}
                      className="flex-1 bg-red-500 hover:bg-red-600 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
                    >
                      {noClassWorking ? '處理中…' : '確認標記未在籍'}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── 中台上課紀錄匯入 Modal ── */}
      {rosterModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl p-6 max-h-[90vh] flex flex-col">
            {rosterResult ? (
              <div className="text-center py-8">
                <div className="text-5xl mb-4">✅</div>
                <p className="text-xl font-bold text-gray-800 mb-4">匯入完成</p>
                <div className="text-left space-y-2 mb-6">
                  {rosterResult.map((r, i) => (
                    <div key={i} className={`text-sm px-3 py-2 rounded-lg ${r.success ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
                      {r.success
                        ? `✓ ${r.className}：匯入 ${r.imported} 位學員`
                        : `✗ ${r.className}（${r.fileName}）：${r.error}`}
                    </div>
                  ))}
                  {rosterCleanupResult?.skipped && (
                    <div className="text-sm px-3 py-2 rounded-lg bg-red-50 text-red-700">⚠ {rosterCleanupResult.skipped}</div>
                  )}
                  {rosterCleanupResult && !rosterCleanupResult.skipped && rosterCleanupResult.removedClasses !== undefined && (
                    <div className="text-sm px-3 py-2 rounded-lg bg-orange-50 text-orange-800">
                      {rosterCleanupResult.removedClasses > 0
                        ? `已清除 ${rosterCleanupResult.removedClasses} 個舊班級（${rosterCleanupResult.removedRows} 筆）`
                        : '沒有需要清除的舊班級'}
                      {rosterCleanupResult.deactivated !== null && rosterCleanupResult.deactivated !== undefined && `；已將 ${rosterCleanupResult.deactivated} 位學員標為未在籍`}
                    </div>
                  )}
                  {rosterCleanupResult?.error && (
                    <div className="text-sm px-3 py-2 rounded-lg bg-red-50 text-red-700">⚠ {rosterCleanupResult.error}</div>
                  )}
                </div>
                <button onClick={closeRosterModal} className="bg-amber-700 hover:bg-amber-800 text-white font-medium px-10 py-2.5 rounded-xl transition-colors">
                  關閉
                </button>
              </div>
            ) : (
              <>
                <h3 className="text-lg font-bold text-gray-800 mb-1">確認匯入（上課紀錄格式）</h3>
                <p className="text-xs text-gray-400 mb-3">每班只覆蓋自己的成員，其他班不受影響。請確認班級名稱正確。</p>

                {rosterError && (
                  <p className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{rosterError}</p>
                )}

                <div className="flex-1 overflow-auto space-y-3 mb-4 min-h-0">
                  {rosterItems.map(item => (
                    <div key={item.id} className={`border rounded-xl px-4 py-3 ${item.removed ? 'opacity-40' : 'border-gray-200'}`}>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-gray-400 truncate">{item.fileName}</p>
                          {item.parseError ? (
                            <p className="text-xs text-red-500 mt-1">⚠ {item.parseError}</p>
                          ) : (
                            <p className="text-xs text-gray-500 mt-0.5">{item.students.length} 位學員</p>
                          )}
                        </div>
                        {!item.removed && (
                          <button
                            onClick={() => updateRosterItem(item.id, { removed: true })}
                            className="text-xs text-red-400 hover:text-red-600 whitespace-nowrap mt-0.5"
                          >
                            移除此檔
                          </button>
                        )}
                        {item.removed && (
                          <button
                            onClick={() => updateRosterItem(item.id, { removed: false })}
                            className="text-xs text-gray-400 hover:text-gray-600 whitespace-nowrap mt-0.5"
                          >
                            還原
                          </button>
                        )}
                      </div>

                      {!item.removed && !item.parseError && (
                        <>
                          <div className="flex items-center gap-2 mb-2">
                            <label className="text-xs font-medium text-gray-600 whitespace-nowrap">班級：</label>
                            {item.useCustom ? (
                              <input
                                type="text"
                                value={item.customClass}
                                onChange={e => updateRosterItem(item.id, { customClass: e.target.value })}
                                placeholder="輸入新班級名稱"
                                className="flex-1 border border-amber-400 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                              />
                            ) : (
                              <select
                                value={item.className}
                                onChange={e => {
                                  if (e.target.value === '__custom__') {
                                    updateRosterItem(item.id, { useCustom: true, customClass: item.derived })
                                  } else {
                                    updateRosterItem(item.id, { className: e.target.value })
                                  }
                                }}
                                className="flex-1 border border-gray-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                              >
                                {existingClasses.map(cn => (
                                  <option key={cn} value={cn}>{cn}</option>
                                ))}
                                {!existingClasses.includes(item.className) && item.className && (
                                  <option value={item.className}>{item.className}（自動換算，未找到對應）</option>
                                )}
                                <option value="__custom__">＋ 自訂新班級…</option>
                              </select>
                            )}
                            {item.useCustom && (
                              <button
                                onClick={() => updateRosterItem(item.id, { useCustom: false, className: item.derived })}
                                className="text-xs text-gray-400 hover:text-gray-600"
                              >
                                取消
                              </button>
                            )}
                          </div>

                          {item.students.length > 0 && (
                            <div>
                              <button
                                onClick={() => updateRosterItem(item.id, { expanded: !item.expanded })}
                                className="text-xs text-amber-700 hover:underline"
                              >
                                {item.expanded ? '收起預覽' : `展開預覽前 5 筆`}
                              </button>
                              {item.expanded && (
                                <div className="mt-1 border border-gray-100 rounded-lg overflow-hidden">
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="bg-gray-50">
                                        <th className="text-left px-2 py-1 text-gray-500 font-medium">學員編號</th>
                                        <th className="text-left px-2 py-1 text-gray-500 font-medium">姓名</th>
                                        <th className="text-left px-2 py-1 text-gray-500 font-medium">組別</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {item.students.slice(0, 5).map((s, i) => (
                                        <tr key={i} className="border-t border-gray-50">
                                          <td className="px-2 py-1 font-mono text-gray-400">{s.student_id}</td>
                                          <td className="px-2 py-1 text-gray-700">{s.name}</td>
                                          <td className="px-2 py-1 text-gray-500">{s.group_name || <span className="text-gray-300">—</span>}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  {item.students.length > 5 && (
                                    <p className="text-center text-gray-400 py-1">…共 {item.students.length} 筆</p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>

                <RosterCleanupPanel
                  fullTerm={rosterFullTerm}
                  onFullTermChange={v => { setRosterFullTerm(v); if (!v) setRosterDeactivateMissing(false); resetRosterPreview() }}
                  deactivateMissing={rosterDeactivateMissing}
                  onDeactivateMissingChange={v => { setRosterDeactivateMissing(v); resetRosterPreview() }}
                  preview={rosterPreview}
                  confirmed={rosterConfirmed}
                  onConfirmedChange={setRosterConfirmed}
                  hasBadFile={rosterItems.some(it => !it.removed && it.parseError)}
                  disabled={rosterImporting}
                />

                <div className="flex gap-3">
                  <button onClick={closeRosterModal} className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2.5 rounded-xl transition-colors">
                    取消
                  </button>
                  {rosterFullTerm && !rosterPreview?.keep ? (
                    <button
                      onClick={handleRosterPreview}
                      disabled={rosterImporting || rosterPreview?.loading || rosterItems.every(it => it.removed || it.parseError)}
                      className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
                    >
                      {rosterPreview?.loading ? '計算中…' : '預覽要清除的內容'}
                    </button>
                  ) : (
                    <button
                      onClick={handleRosterImport}
                      disabled={rosterImporting || rosterItems.every(it => it.removed || it.parseError) || (rosterFullTerm && !rosterConfirmed)}
                      className="flex-1 bg-amber-700 hover:bg-amber-800 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
                    >
                      {rosterImporting ? '匯入中…' : '確認匯入'}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── 匯入 Modal ── */}
      {importModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl p-6 max-h-[88vh] flex flex-col">

            {importResult ? (
              /* ── 匯入完成畫面 ── */
              <div className="text-center py-10">
                <div className="text-5xl mb-4">✅</div>
                <p className="text-xl font-bold text-gray-800 mb-2">匯入完成</p>
                <p className="text-gray-500">
                  成功更新 <span className="font-bold text-amber-700">{importResult.imported}</span> 位學員
                </p>
                <button
                  onClick={closeImportModal}
                  className="mt-8 bg-amber-700 hover:bg-amber-800 text-white font-medium px-10 py-2.5 rounded-xl transition-colors"
                >
                  關閉
                </button>
              </div>
            ) : (
              /* ── 預覽畫面 ── */
              <>
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-lg font-bold text-gray-800">確認匯入學員資料</h3>
                  <button
                    type="button"
                    onClick={downloadTemplate}
                    className="text-xs text-amber-700 hover:underline"
                  >
                    📋 還沒有範本？先下載空白 Excel
                  </button>
                </div>
                <p className="text-sm text-gray-500 mb-3">
                  解析到 <span className="font-bold text-amber-700">{uniqueStudentCount}</span> 位學員、
                  <span className="font-bold text-amber-700">{importRows.length}</span> 筆班別紀錄
                  <span className="text-gray-400">（同一學員多個班別算多筆）</span>
                  {conflictCount > 0 && (
                    <span className="ml-2 text-orange-600 font-medium">
                      ・其中 {conflictCount} 位學員原本已有班級紀錄
                    </span>
                  )}
                </p>

                {parseError && (
                  <p className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
                    {parseError}
                  </p>
                )}

                {/* 預覽表格 */}
                <div className="flex-1 overflow-auto border border-gray-200 rounded-xl mb-4 min-h-0">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0">
                      <tr className="bg-gray-50 border-b border-gray-100">
                        <th className="text-left px-3 py-2 font-medium text-gray-600">學員編號</th>
                        <th className="text-left px-3 py-2 font-medium text-gray-600">姓名</th>
                        <th className="text-left px-3 py-2 font-medium text-gray-600">班級</th>
                        <th className="text-left px-3 py-2 font-medium text-gray-600">組別</th>
                        <th className="text-left px-3 py-2 font-medium text-gray-600">電話</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importRows.slice(0, 100).map((r, i) => (
                        <tr key={i} className="border-b border-gray-50 hover:bg-amber-50/30">
                          <td className="px-3 py-2 font-mono text-gray-500">{r.student_id}</td>
                          <td className="px-3 py-2 font-medium text-gray-800">{r.name}</td>
                          <td className="px-3 py-2 text-gray-600">{r.class_name || <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 text-gray-500">{r.group_name || <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 text-gray-500">{r.phone || <span className="text-gray-300">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {importRows.length > 100 && (
                    <p className="text-xs text-gray-400 text-center py-2">僅顯示前 100 筆，共 {importRows.length} 筆</p>
                  )}
                </div>

                {/* C：班級處理方式 */}
                <div className="border border-gray-200 rounded-xl px-4 py-3 mb-3">
                  <p className="text-sm font-medium text-gray-700 mb-2">班級處理方式</p>
                  <div className="flex flex-col gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="classMode"
                        value="replace"
                        checked={classMode === 'replace'}
                        onChange={() => setClassMode('replace')}
                        className="accent-amber-700"
                      />
                      <span className="text-sm text-gray-700">覆蓋：以這份檔案為準，這些學員原本的班級會被換掉</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="classMode"
                        value="merge"
                        checked={classMode === 'merge'}
                        onChange={() => setClassMode('merge')}
                        className="accent-amber-700"
                      />
                      <span className="text-sm text-gray-700">合併：只新增，不刪除原本的班級（只想補電話時用）</span>
                    </label>
                  </div>
                  {classMode === 'replace' && importRows.some(r => !r.class_name) && (
                    <p className="text-xs text-red-500 mt-2">
                      ⚠️ 這份檔案有學員沒有填班級，若選「覆蓋」，這些學員原本的班級會被清空。
                      只是想更新少量學員的電話或姓名，建議改選「合併」，比較安全。
                    </p>
                  )}
                </div>

                {/* B：完整名單退場（收進「進階」，預設收起） */}
                <details className="border border-gray-200 rounded-xl px-4 py-3 mb-4" open={deactivateMissing || undefined}>
                  <summary className="text-sm font-medium text-gray-600 cursor-pointer select-none">進階</summary>
                  <div className="border border-orange-200 bg-orange-50 rounded-xl px-4 py-3 mt-2">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deactivateMissing}
                      onChange={e => setDeactivateMissing(e.target.checked)}
                      className="mt-0.5 accent-orange-600"
                    />
                    <div>
                      <span className="text-sm font-medium text-orange-800">
                        這是完整在籍名單 — 名單中未出現的學員自動標記為未在籍
                      </span>
                      <p className="text-xs text-orange-600 mt-0.5">
                        只有當這份檔案包含本學期所有在籍學員時才勾選。
                      </p>
                      <p className="text-xs text-orange-600 mt-0.5">
                        勾了之後，沒出現在這份檔案裡的人會變成未在籍，後台就找不到他們。
                      </p>
                    </div>
                  </label>
                  </div>
                </details>

                <div className="flex gap-3">
                  <button
                    onClick={closeImportModal}
                    className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2.5 rounded-xl transition-colors"
                  >
                    取消
                  </button>
                  <button
                    onClick={handleImport}
                    disabled={importing}
                    className="flex-1 bg-amber-700 hover:bg-amber-800 text-white font-medium py-2.5 rounded-xl transition-colors disabled:opacity-50"
                  >
                    {importing ? '匯入中…' : '確認匯入'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── 頁首 ── */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-xl font-bold text-gray-800">學員管理</h2>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setLeadersModal(true)} className="border border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-sm font-medium px-3 py-1.5 rounded-lg">👥 班級幹部</button>
          <span className="text-sm text-gray-400">{visibleStudents.length} 位</span>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-3 mb-6">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={handleFileChange}
        />
        <input
          ref={rosterFileInputRef}
          type="file"
          accept=".xlsx,.xls"
          multiple
          className="hidden"
          onChange={handleRosterFileChange}
        />
        <div className="flex flex-col items-center gap-1">
          <button
            onClick={exportStudents}
            className="border border-gray-300 text-gray-600 hover:bg-gray-50 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            📤 匯出名單
          </button>
          <span className="text-[11px] text-gray-400">偶爾備份</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="border border-amber-700 text-amber-700 hover:bg-amber-50 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            📥 匯入學員主檔
          </button>
          <span className="text-[11px] text-gray-400 text-center">自行填寫 Excel 更新學員（含班級、電話）</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <button
            onClick={() => rosterFileInputRef.current?.click()}
            className="border border-blue-600 text-blue-600 hover:bg-blue-50 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            📋 以上課紀錄匯入學員資料
          </button>
          <span className="text-[11px] text-gray-400 text-center">學期前匯入新班資料（可一次上傳多班）</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <button
            onClick={openNoClassModal}
            disabled={noClassLoading}
            className="border border-red-400 text-red-500 hover:bg-red-50 text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
          >
            {noClassLoading ? '讀取中…' : '🚫 標記無班級為未在籍'}
          </button>
        </div>
        <div className="flex flex-col items-center gap-1">
          <button
            onClick={() => setQrModalOpen(true)}
            className="border border-green-600 text-green-700 hover:bg-green-50 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            📱 產生綁定 QR code
          </button>
        </div>
        <div className="flex flex-col items-center gap-1">
          <button
            onClick={() => setAddModal(true)}
            className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            ＋ 新增學員
          </button>
        </div>
      </div>

      {/* 刪除學員成功提示 */}
      {deletedMsg && (
        <div className="flex items-center justify-between gap-3 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-4">
          <span>✓ {deletedMsg}</span>
          <button onClick={() => setDeletedMsg('')} className="text-green-600 hover:text-green-800" title="關閉">✕</button>
        </div>
      )}

      {/* 解析失敗提示（modal 外） */}
      {parseError && !importModal && (
        <p className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">
          {parseError}
        </p>
      )}

      {/* 匯入格式說明 */}
      <p className="text-xs text-gray-400 bg-gray-50 rounded-lg px-3 py-2 mb-4">
        支援 Excel（.xlsx / .xls）及 CSV。需包含欄位：<span className="font-medium text-gray-500">學員編號、姓名</span>；班級、組別、電話為選填。同學員多個班別請用多列。只是要更新少量學員的電話，可以只做一份含「學員編號、姓名、電話」三欄的小檔案，班級處理方式記得選「合併」。
      </p>

      {/* 搜尋 + 顯示未在籍開關 */}
      <div className="flex items-center gap-4 mb-4">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="搜尋姓名…"
          className="w-full sm:w-72 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        <label className="flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={e => setShowInactive(e.target.checked)}
            className="accent-amber-700"
          />
          <span className="text-sm text-gray-500">顯示未在籍</span>
        </label>
      </div>

      {/* 學員列表 */}
      {loading ? (
        <p className="text-gray-400 text-sm text-center py-12">載入中…</p>
      ) : visibleStudents.length === 0 ? (
        <p className="text-gray-400 text-sm text-center py-12">找不到學員</p>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-4 py-3 font-medium text-gray-600">學員編號</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">姓名</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">班別</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">電話</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">狀態</th>
              </tr>
            </thead>
            <tbody>
              {visibleStudents.map(s => {
                const inactive = s.active === false
                return (
                  <tr
                    key={s.student_id}
                    className={`border-b border-gray-50 ${inactive ? 'bg-gray-50' : 'hover:bg-amber-50/30'}`}
                  >
                    <td className={`px-4 py-3 font-mono text-xs ${inactive ? 'text-gray-300' : 'text-gray-500'}`}>
                      {s.student_id}
                    </td>
                    <td className={`px-4 py-3 font-medium ${inactive ? 'text-gray-400' : 'text-gray-800'}`}>
                      <button
                        type="button"
                        onClick={() => { setDeletedMsg(''); setEditStudent(s) }}
                        className="inline-flex items-center gap-1.5 hover:underline decoration-amber-400 decoration-2 underline-offset-2 text-left"
                        title="點一下編輯這位學員"
                      >
                        {s.name}
                        {(leaderBadges[s.student_id] || []).map(b => (
                          <span key={b} className="text-xs bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-full px-1.5 shrink-0">{b}</span>
                        ))}
                        <span className="text-gray-300 text-xs">✏️</span>
                        {s.line_user_id ? (
                          <span className="text-xs bg-green-100 text-green-700 border border-green-200 rounded-full px-1.5 shrink-0">LINE 已綁定 ✅</span>
                        ) : (
                          <span className="text-xs bg-gray-100 text-gray-400 border border-gray-200 rounded-full px-1.5 shrink-0">未綁定 ⬜</span>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {s.student_classes && s.student_classes.length > 0
                        ? s.student_classes.map((c, i) => (
                            <span
                              key={i}
                              className={`inline-block text-xs px-2 py-0.5 rounded mr-1 mb-0.5 ${
                                inactive
                                  ? 'bg-gray-100 text-gray-400'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {c.class_name}{c.group_name ? `・${c.group_name}` : ''}
                            </span>
                          ))
                        : <span className="text-gray-300">—</span>
                      }
                    </td>
                    <td className={`px-4 py-3 ${inactive ? 'text-gray-300' : 'text-gray-600'}`}>
                      {s.phone || <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {inactive ? (
                          <>
                            <span className="text-gray-400 text-xs">未在籍</span>
                            <button
                              onClick={() => handleSetActive(s, true)}
                              className="text-xs text-green-600 border border-green-300 hover:bg-green-50 px-2 py-0.5 rounded transition-colors"
                            >
                              恢復在籍
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="text-green-600 text-xs font-medium">在籍</span>
                            <button
                              onClick={() => handleSetActive(s, false)}
                              className="text-xs text-gray-400 border border-gray-300 hover:bg-red-50 hover:text-red-500 hover:border-red-300 px-2 py-0.5 rounded transition-colors"
                            >
                              標記未在籍
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {qrModalOpen && (
        <QrBindingModal students={students} onClose={() => setQrModalOpen(false)} />
      )}
    </AdminLayout>
  )
}

// ── LINE 綁定 QR code 批次產生 modal ──────────────────────────
// QR code 內容對所有人都一樣（只是加好友連結，見 lineBinding.js 說明）；
// 真正的綁定靠學員自己在聊天室輸入學員編號，所以卡片上的學員編號文字才是重點
function QrBindingModal({ students, onClose }) {
  const activeStudents = useMemo(() => students.filter(s => s.active !== false), [students])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(() => new Set(activeStudents.filter(s => !s.line_user_id).map(s => s.student_id)))
  const [step, setStep] = useState('select') // 'select' | 'print'

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return activeStudents
    return activeStudents.filter(s => s.name.toLowerCase().includes(q) || s.student_id.includes(q))
  }, [activeStudents, query])

  const allFilteredSelected = filtered.length > 0 && filtered.every(s => selected.has(s.student_id))

  function toggle(studentId) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(studentId)) next.delete(studentId)
      else next.add(studentId)
      return next
    })
  }

  function toggleAllFiltered() {
    setSelected(prev => {
      const next = new Set(prev)
      if (allFilteredSelected) filtered.forEach(s => next.delete(s.student_id))
      else filtered.forEach(s => next.add(s.student_id))
      return next
    })
  }

  const selectedStudents = activeStudents.filter(s => selected.has(s.student_id))

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .qr-print-area, .qr-print-area * { visibility: visible; }
          .qr-print-area { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-xl flex flex-col max-h-[90vh]">
        <div className="px-5 pt-5 pb-3 border-b flex items-center justify-between gap-3 print:hidden">
          <h3 className="text-lg font-bold text-gray-800">📱 產生 LINE 綁定 QR code</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl leading-none">×</button>
        </div>

        {step === 'select' ? (
          <>
            <div className="px-5 pt-3 pb-2 flex items-center gap-3 flex-wrap">
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="搜尋姓名或學員編號…"
                className="flex-1 min-w-[10rem] border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                onClick={toggleAllFiltered}
                className="text-xs text-blue-600 border border-blue-300 hover:bg-blue-50 px-3 py-1.5 rounded transition-colors"
              >
                {allFilteredSelected ? '取消全選' : '全選'}
              </button>
              <span className="text-xs text-gray-400">已選 {selected.size} 位</span>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-3 divide-y">
              {filtered.map(s => (
                <label key={s.student_id} className="flex items-center gap-3 py-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={selected.has(s.student_id)}
                    onChange={() => toggle(s.student_id)}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span className="font-mono text-xs text-gray-500 w-24 shrink-0">{s.student_id}</span>
                  <span className="text-sm text-gray-800">{s.name}</span>
                  {s.line_user_id ? (
                    <span className="ml-auto text-xs bg-green-100 text-green-700 border border-green-200 rounded-full px-1.5">已綁定</span>
                  ) : (
                    <span className="ml-auto text-xs bg-gray-100 text-gray-400 border border-gray-200 rounded-full px-1.5">未綁定</span>
                  )}
                </label>
              ))}
              {filtered.length === 0 && (
                <p className="text-center text-gray-400 text-sm py-8">找不到學員</p>
              )}
            </div>
            <div className="px-5 py-4 border-t flex justify-end gap-3">
              <button
                onClick={onClose}
                className="px-4 py-2 text-sm border border-gray-300 text-gray-600 hover:bg-gray-50 rounded-lg transition-colors"
              >
                取消
              </button>
              <button
                onClick={() => setStep('print')}
                disabled={selected.size === 0}
                className="px-5 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-colors disabled:opacity-50"
              >
                產生卡片（{selected.size} 張）
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <div className="qr-print-area grid grid-cols-2 sm:grid-cols-3 gap-4">
                {selectedStudents.map(s => (
                  <div key={s.student_id} className="border border-gray-300 rounded-xl p-4 flex flex-col items-center text-center break-inside-avoid">
                    <QRCodeSVG value={getBindingUrl(s.student_id)} size={140} level="M" includeMargin />
                    <p className="mt-2 font-semibold text-gray-800">{s.name}</p>
                    <p className="text-xs text-gray-500 mt-1">加好友後請輸入您的學員編號：{s.student_id}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-5 py-4 border-t flex justify-end gap-3 print:hidden">
              <button
                onClick={() => setStep('select')}
                className="px-4 py-2 text-sm border border-gray-300 text-gray-600 hover:bg-gray-50 rounded-lg transition-colors"
              >
                返回選擇
              </button>
              <button
                onClick={() => window.print()}
                className="px-5 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-colors"
              >
                🖨 列印
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2 text-sm border border-gray-300 text-gray-600 hover:bg-gray-50 rounded-lg transition-colors"
              >
                關閉
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
