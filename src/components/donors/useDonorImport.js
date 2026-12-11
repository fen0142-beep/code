// 功德主 Excel 匯入流程 hook：選檔解析、預覽調整、覆蓋前刪除確認、確認匯入、同名處理
import { useEffect, useMemo, useState } from 'react'
import * as XLSX from '@e965/xlsx'
import {
  bulkUpsertEventDonors,
  findStaleEventDonors,
  deleteEventDonorsByIds,
  getRegistrationsWithStudents,
} from '../../lib/supabase'
import {
  buildColAliases,
  mapRow,
  matchToStudents,
  buildRegistrationLookup,
  checkNoRegistration,
} from '../../lib/donors/donorImportLogic'

// registrations：有傳就直接用；沒傳（undefined）則在選檔時即時抓本場報名紀錄（精舍版原行為）
// onImported：匯入／同名處理寫入後呼叫（頁面重新 load）；onMessage：頁面的提示訊息（flash）
export default function useDonorImport({
  eventId,
  fields,
  students,
  registrations,
  allowKeepUnregistered = true,
  onImported,
  onMessage,
}) {
  const id = eventId
  const load = async () => { if (onImported) await onImported() }
  const flash = (text) => { if (onMessage) onMessage(text) }

  // 匯入流程
  const [parseError, setParseError] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewRows, setPreviewRows] = useState([])
  const [importing, setImporting]     = useState(false)
  const [importResult, setImportResult] = useState(null)
  // 匯入模式：replace＝覆蓋（匯入後刪除「新檔案沒有」的舊功德主，預設）；merge＝合併（只新增／更新）
  const [importMode, setImportMode] = useState('replace')
  const [staleInfo, setStaleInfo] = useState({ loading: false, stale: [], error: '' })
  const [confirmDelete, setConfirmDelete] = useState(false)
  // 勾選後，查無本場報名紀錄的功德主也會匯入（刷卡／手動搜尋時才補報名並出單）
  const [keepUnregisteredRaw, setKeepUnregistered] = useState(false)
  const keepUnregistered = allowKeepUnregistered && keepUnregisteredRaw
  const [regLookup, setRegLookup] = useState({ studentIds: new Set(), guestNames: new Set() })
  // 匯入撞名處理：nameConflicts 為 null 代表 modal 關閉，否則是 bulkUpsertEventDonors
  // 回傳的 conflicts 陣列（同一批訪客型資料裡姓名重複、無法自動判斷是否同一人）
  const [nameConflicts, setNameConflicts] = useState(null)
  const [resolvingConflicts, setResolvingConflicts] = useState(false)
  const [conflictResult, setConflictResult] = useState(null)

  // ── 匯入：選檔解析 ─────────────────────────────────────────
  async function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setParseError('')
    setImportResult(null)

    try {
      const [buffer, regRes] = await Promise.all([
        file.arrayBuffer(),
        registrations !== undefined
          ? Promise.resolve({ registrations })
          : getRegistrationsWithStudents(id),
      ])
      const wb    = XLSX.read(buffer, { type: 'array' })
      const sheet = wb.Sheets[wb.SheetNames[0]]
      const raw   = XLSX.utils.sheet_to_json(sheet, { defval: '' })
      if (raw.length === 0) { setParseError('檔案是空的，請確認格式正確'); e.target.value = ''; return }

      const colAliases = buildColAliases(fields)
      const rows = raw.map(r => mapRow(r, colAliases)).filter(r => r.name) // 必須有姓名
      if (rows.length === 0) {
        setParseError('找不到有效資料，請確認有「姓名」欄位（學員編號可空白）')
        e.target.value = ''
        return
      }

      setRegLookup(buildRegistrationLookup(regRes.registrations || []))
      const matched = matchToStudents(rows, students, fields)
      setPreviewRows(matched)
      setPreviewOpen(true)
    } catch (err) {
      setParseError(`解析失敗：${err.message}`)
    }
    e.target.value = ''
  }

  // ── 匯入：在 preview 中修改單筆比對結果 ─────────────────────
  function updatePreviewRow(idx, patch) {
    setPreviewRows(rows => rows.map(r => r.idx === idx ? { ...r, ...patch } : r))
  }

  // 「同名待選」項：師父挑哪一位
  function pickCandidate(idx, studentId) {
    updatePreviewRow(idx, {
      resolvedStudentId: studentId || null,
      matchType: studentId ? 'student' : 'guest',
    })
  }

  // 「編號找不到」項：選擇放棄編號改為訪客
  function fallbackToGuest(idx) {
    updatePreviewRow(idx, {
      resolvedStudentId: null,
      student_id_input: '',
      matchType: 'guest',
    })
  }

  // 全部「同名待選」一鍵改為訪客
  function allAmbiguousToGuest() {
    setPreviewRows(rows => rows.map(r =>
      (r.matchType === 'ambiguous' || r.matchType === 'unknown_id')
        ? { ...r, matchType: 'guest', resolvedStudentId: null, student_id_input: '' }
        : r
    ))
  }

  // 這次真正會寫入的資料（查無本場法會報名紀錄的列排除）
  const importPayload = useMemo(() =>
    previewRows
      .filter(r => keepUnregistered || !checkNoRegistration(r, regLookup))
      .map(r => ({
        student_id: r.matchType === 'student' ? r.resolvedStudentId : null,
        name:       r.name,
        answers:    r.answers,
      })),
    [previewRows, regLookup, keepUnregistered])

  // 覆蓋模式：預先算出「會被刪除」的名單，給師父在預覽畫面確認
  useEffect(() => {
    setConfirmDelete(false)
    if (!previewOpen || importMode !== 'replace') {
      setStaleInfo({ loading: false, stale: [], error: '' })
      return
    }
    if (importPayload.length === 0) {
      setStaleInfo({ loading: false, stale: [], error: '沒有可匯入的資料，無法使用覆蓋匯入' })
      return
    }
    let cancelled = false
    setStaleInfo(s => ({ ...s, loading: true, error: '' }))
    findStaleEventDonors(id, importPayload).then(({ stale, error }) => {
      if (cancelled) return
      setStaleInfo({ loading: false, stale: stale || [], error: error || '' })
    })
    return () => { cancelled = true }
  }, [previewOpen, importMode, importPayload, id])

  // ── 匯入：執行 ───────────────────────────────────────────
  async function handleConfirmImport() {
    setImporting(true)
    // 查無本場法會報名紀錄的列直接排除，不寫入
    const skipped   = keepUnregistered ? [] : previewRows.filter(r => checkNoRegistration(r, regLookup))
    const payload   = importPayload
    // 覆蓋模式：先記下師父在畫面上看過、確認要刪的名單
    const staleIds = importMode === 'replace' ? staleInfo.stale.map(d => d.donor_id) : []
    const res = await bulkUpsertEventDonors(id, payload)
    // 先匯入、成功後才刪舊的：萬一匯入失敗，名單只會「多」不會「空」
    let deleteMsg = ''
    if (importMode === 'replace' && (res.errors || []).length === 0 && staleIds.length > 0) {
      const { stale: stillStale } = await findStaleEventDonors(id, payload)
      const stillSet = new Set((stillStale || []).map(d => d.donor_id))
      const toDelete = staleIds.filter(x => stillSet.has(x))
      const del = await deleteEventDonorsByIds(id, toDelete)
      deleteMsg = del.error
        ? `，但刪除舊名單失敗：${del.error}`
        : `，並刪除舊名單 ${del.deleted} 位（新檔案沒有的人）`
    }
    setImporting(false)
    setImportResult(res)
    await load()
    if (res.conflicts && res.conflicts.length > 0) {
      // 有姓名重複、無法自動判斷是否同一人，其餘沒問題的資料已經正常匯入了，
      // 關閉預覽 modal、改開撞名處理 modal 讓師父逐一確認
      setPreviewOpen(false)
      setNameConflicts(res.conflicts)
      if (deleteMsg) flash(`✅ 已匯入${deleteMsg.replace(/^，/, '')}`)
      return
    }
    if (res.success) {
      setPreviewOpen(false)
      const base = `✅ 已匯入 ${payload.length} 筆${deleteMsg}`
      const skipMsg = skipped.length > 0
        ? `，${skipped.length} 筆因查無本場法會報名紀錄未匯入：${skipped.map(r => r.name).join('、')}⋯請先幫他們完成報名後再重新匯入這幾筆。`
        : ''
      flash(base + skipMsg)
    }
  }

  // ── 撞名處理：師父逐一選完之後，重新送出這批已經改好名字／挑好合併對象的資料 ──
  async function handleResolveConflicts(resolvedPayload) {
    setResolvingConflicts(true)
    const res = await bulkUpsertEventDonors(id, resolvedPayload)
    setResolvingConflicts(false)
    setConflictResult(res)
    await load()
    if (res.conflicts && res.conflicts.length > 0) {
      // 理論上少見（例如改的新名字又剛好跟另一組撞到），照樣跳出來讓師父再選一次
      setNameConflicts(res.conflicts)
      return
    }
    if (res.success) {
      setNameConflicts(null)
      setConflictResult(null)
      flash(`✅ 已處理姓名重複，共匯入 ${resolvedPayload.length} 筆`)
    }
  }

  // 直接展開給 <ImportPreviewModal {...previewModalProps} />
  const previewModalProps = {
    allowKeepUnregistered,
    rows: previewRows,
    fields,
    regLookup,
    importing,
    importResult,
    importMode,
    onModeChange: setImportMode,
    staleInfo,
    keepUnregistered,
    onKeepUnregisteredChange: setKeepUnregistered,
    confirmDelete,
    onConfirmDeleteChange: setConfirmDelete,
    onClose: () => { setPreviewOpen(false); setImportResult(null) },
    onPick: pickCandidate,
    onFallback: fallbackToGuest,
    onAllToGuest: allAmbiguousToGuest,
    onConfirm: handleConfirmImport,
  }

  // 直接展開給 <NameConflictModal {...conflictModalProps} />
  const conflictModalProps = {
    conflicts: nameConflicts,
    fields,
    resolving: resolvingConflicts,
    result: conflictResult,
    onClose: () => { setNameConflicts(null); setConflictResult(null) },
    onConfirm: handleResolveConflicts,
  }

  return {
    parseError,
    previewOpen,
    nameConflicts,
    handleFileChange,
    updatePreviewRow,
    pickCandidate,
    fallbackToGuest,
    allAmbiguousToGuest,
    handleConfirmImport,
    handleResolveConflicts,
    previewModalProps,
    conflictModalProps,
  }
}
