import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { useParams, Link } from 'react-router-dom'
import AdminLayout from '../../components/AdminLayout'
import {
  getAllEvents, getRegistrationForCheckin, getGuestRegistrationForCheckin,
  checkIn, uncheckIn, getCheckinStats, getRegistrationsWithStudents, getDonorForRegistration, getDonorForGuestRegistration,
  getEventSessions, getSessionCheckinStats, getRegistrationForSessionCheckin,
  checkInSession, uncheckInSession,
  walkinRegister, walkinAddSession, getStudentById,
  listEventDonorFields, listEventDonors, createGuestRegistration, getAllStudents,
} from '../../lib/supabase'
import CameraScanner from '../../components/CameraScanner'
import { printDonorTicket } from '../../lib/printAgent'
import { isBlockedByApproval } from '../../lib/approvalApi'
import { normalizeScanInput } from '../../lib/studentIdHelpers'
import { getDonorPageMode } from '../../lib/donors/donorPageMode'

const IDLE_SECONDS = 5 // 成功/失敗畫面停留秒數

// ── 多場次 helper（與 EventDetailPage 同步）─────────────────
function timePeriodShort(tp)  { return { morning: '上', afternoon: '下', evening: '晚' }[tp] ?? tp }
function timePeriodLabel(tp)  { return { morning: '上午', afternoon: '下午', evening: '晚上' }[tp] ?? tp }
function formatSessionLabel(s) {
  if (!s?.date) return ''
  const [, mm, dd] = s.date.split('-')
  return `${parseInt(mm)}/${parseInt(dd)} ${timePeriodLabel(s.time_period)}`
}
// 場次選擇 localStorage key（同活動下次自動回到上次選的場次）
const sessionStorageKey = eventId => `puyi-checkin-session-${eventId}`

// 功德主紫色卡片：showDetail 決定顯示完整明細或精簡徽章
function DonorCard({ donor, donorFields, showDetail }) {
  if (!donor) return null
  if (!showDetail) {
    return (
      <div className="mt-6 mx-auto max-w-md bg-purple-50 border-2 border-purple-300 rounded-2xl px-5 py-3 text-center shadow-sm">
        <p className="text-base font-bold text-purple-800">
          🪷 法會功德主・已報到
        </p>
      </div>
    )
  }
  const fields = (donorFields || [])
    .map(f => ({ label: f.field_label, value: donor.answers?.[f.field_key] }))
    .filter(f => f.value && String(f.value).trim())
  if (fields.length === 0) return null
  return (
    <div className="mt-6 mx-auto max-w-md bg-purple-50 border-2 border-purple-300 rounded-2xl p-5 text-left shadow-sm">
      <p className="text-base font-bold text-purple-800 mb-3 flex items-center gap-2">
        🪷 法會功德主
      </p>
      <dl className="space-y-2 text-base">
        {fields.map(f => (
          <div key={f.label} className="grid grid-cols-[5.5rem,1fr] gap-2">
            <dt className="text-purple-600/80 font-medium">{f.label}</dt>
            <dd className="text-gray-800 font-semibold break-words">{f.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

// 親友報名遇到同名功德主、系統無法確定是誰時，讓工作人員點選正確的那位（2026-10-07）
function DonorChoicePanel({ choice, donorFields, onPick }) {
  if (!choice) return null
  return (
    <div className="mt-6 mx-auto max-w-md bg-amber-50 border-2 border-amber-400 rounded-2xl p-5 text-left shadow-sm">
      <p className="text-base font-bold text-amber-800 mb-1">
        ⚠️ 有同名功德主，請選擇「{choice.ticketName}」是哪一位
      </p>
      <p className="text-xs text-amber-700 mb-3">選了之後才會出單；如果都不是，按「立即重置」。</p>
      <div className="space-y-2">
        {choice.candidates.map(c => {
          const summary = (donorFields || [])
            .map(f => ({ label: f.field_label, value: c.answers?.[f.field_key] }))
            .filter(f => f.value && String(f.value).trim())
            .slice(0, 4)
            .map(f => `${f.label}：${f.value}`)
            .join('　')
          return (
            <button
              key={c.donor_id}
              onClick={() => onPick(c)}
              className="w-full text-left bg-white border border-amber-300 hover:bg-amber-100 active:scale-[0.99] rounded-xl px-4 py-3 transition-colors"
            >
              <span className="block text-base font-semibold text-gray-800 break-words">{summary || '（沒有其他資料）'}</span>
              <span className="block text-xs text-gray-500 mt-0.5">{c.student_id ? `學員編號 ${c.student_id}` : '訪客型功德主'}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function CheckinPage() {
  const { id } = useParams()
  const [event, setEvent]           = useState(null) // 活動完整資訊（含 multi_session）
  const [sessions, setSessions]     = useState([])   // 多場次：場次清單
  const [currentSessionId, setCurrentSessionId] = useState(null) // 多場次：當前報到場次
  const [sessionPickerOpen, setSessionPickerOpen] = useState(false)
  const [status, setStatus] = useState('idle') // idle | loading | success | already | not_found | not_in_session | not_approved | error
  const [result, setResult] = useState(null) // { name, checkedInAt, registrationId, regId }
  const [donor, setDonor]   = useState(null) // 功德主紀錄（紫色卡片）
  const [donorChoice, setDonorChoice] = useState(null) // 親友同名功德主待選：{ ticketName, candidates }
  const donorChoiceRef = useRef(null) // 給 startCountdown 判斷「有待選就先不要倒數重置」
  const [donorFields, setDonorFields] = useState([]) // 該活動的功德主動態欄位（有序）
  const [countdown, setCountdown] = useState(IDLE_SECONDS)
  const [todayCount, setTodayCount] = useState(0)
  const [printCopies, setPrintCopies] = useState(1) // 本次列印份數（只影響這次，不寫回資料庫）
  const [showDonorDetail, setShowDonorDetail] = useState(false) // 功德主卡片：預設精簡徽章

  const [cameraOpen, setCameraOpen] = useState(false)
  const [stats, setStats] = useState({ total: 0, checkedIn: 0, walkinCount: 0 })

  // 手動搜尋報到
  const [manualOpen, setManualOpen]     = useState(false)
  const [manualQuery, setManualQuery]   = useState('')
  const [allRegs, setAllRegs]           = useState([])
  const [allStudents, setAllStudents]   = useState([]) // 全部學員（手動搜尋時列出「尚未報名」的學員，忘記帶學員證用）
  const [allDonors, setAllDonors]       = useState([]) // 本場功德主名單（手動搜尋時列出「尚未報名」的功德主）

  const inputRef = useRef('')
  const countdownRef = useRef(null)

  const isMulti = !!event?.multi_session
  // 只有精舍法會才查功德主（紫色卡片＋出單）；回山等其他活動一律不查
  const donorCheckinOn = getDonorPageMode(event) === 'temple'
  const currentSession = useMemo(
    () => sessions.find(s => s.session_id === currentSessionId) || null,
    [sessions, currentSessionId]
  )

  // 取得活動完整資訊 + 多場次場次清單
  useEffect(() => {
    getAllEvents({ excludeCanary: true }).then(({ events }) => {
      const ev = events.find(e => e.event_id === id)
      if (ev) {
        setEvent(ev)
        setPrintCopies(ev.donor_ticket_default_copies || 1)
      }
    })
    listEventDonorFields(id).then(({ fields }) => setDonorFields(fields || []))
    // 多場次：載入場次清單（單場次活動取回空陣列也無妨）
    getEventSessions(id).then(({ sessions: ss }) => {
      const list = ss || []
      setSessions(list)
      // 預設場次：localStorage > 第一筆
      const saved = localStorage.getItem(sessionStorageKey(id))
      const valid = saved && list.some(s => s.session_id === saved)
      if (list.length > 0) {
        setCurrentSessionId(valid ? saved : list[0].session_id)
      }
    })
  }, [id])

  // 切換場次時記到 localStorage（下次回到同活動自動帶）
  useEffect(() => {
    if (currentSessionId) localStorage.setItem(sessionStorageKey(id), currentSessionId)
  }, [id, currentSessionId])

  // 取得報到統計（多場次依場次、單場次依活動）
  const refreshStats = useCallback(async () => {
    if (isMulti && currentSessionId) {
      const s = await getSessionCheckinStats(id, currentSessionId)
      setStats({ total: s.total, checkedIn: s.checkedIn, walkinCount: s.walkinCount || 0 })
    } else if (!isMulti) {
      const s = await getCheckinStats(id)
      setStats({ total: s.total, checkedIn: s.checkedIn, walkinCount: s.walkinCount || 0 })
    }
    // 同步刷新手動搜尋清單，反映最新報到狀態
    const { registrations } = await getRegistrationsWithStudents(id)
    setAllRegs(registrations || [])
  }, [id, isMulti, currentSessionId])

  useEffect(() => { refreshStats() }, [refreshStats])

  // ── 閒置時定期重載（確保程式碼與資料保持最新）──────────────
  useEffect(() => {
    const timer = setInterval(() => {
      if (status === 'idle') window.location.reload()
    }, 10 * 60 * 1000) // 閒置 10 分鐘自動重載
    return () => clearInterval(timer)
  }, [status])

  // 載入完整報名清單（給手動搜尋用）
  const loadAllRegs = useCallback(async () => {
    const { registrations } = await getRegistrationsWithStudents(id)
    setAllRegs(registrations || [])
  }, [id])

  useEffect(() => { loadAllRegs() }, [loadAllRegs])

  const loadAllDonors = useCallback(async () => {
    if (!donorCheckinOn) { setAllDonors([]); return }
    const { donors } = await listEventDonors(id)
    setAllDonors(donors || [])
  }, [id, donorCheckinOn])
  useEffect(() => { loadAllDonors() }, [loadAllDonors])
  // 每次打開手動搜尋都重抓，確保看到最新名單
  useEffect(() => { if (manualOpen) { loadAllRegs(); loadAllDonors() } }, [manualOpen]) // eslint-disable-line
  useEffect(() => {
    if (!manualOpen || allStudents.length > 0) return
    getAllStudents().then(({ students }) => setAllStudents(students || []))
  }, [manualOpen]) // eslint-disable-line

  // 手動搜尋：功德主名單中「這場還沒有報名紀錄」的人（學員型比 student_id、訪客型比姓名）
  const unregisteredDonors = useMemo(() => {
    const q = manualQuery.trim().toLowerCase()
    if (!q) return []
    const regStudentIds = new Set(allRegs.map(r => r.student_id).filter(Boolean))
    const regNames = new Set(allRegs.map(r => (r.students?.name ?? r.answers?.guest_name ?? '').trim()).filter(Boolean))
    return allDonors.filter(d => {
      const registered = d.student_id ? regStudentIds.has(d.student_id) : regNames.has((d.name || '').trim())
      if (registered) return false
      return `${d.name} ${d.student_id ?? ''}`.toLowerCase().includes(q)
    })
  }, [allDonors, allRegs, manualQuery])

  // 篩選清單
  const filteredRegs = useMemo(() => {
    const q = manualQuery.trim().toLowerCase()
    if (!q) return allRegs
    return allRegs.filter(r => {
      const name = r.students?.name ?? r.answers?.guest_name ?? ''
      const sid  = r.student_id ?? ''
      const cls  = (r.students?.student_classes ?? []).map(c => `${c.class_name}${c.group_name ?? ''}`).join(' ')
      return `${name} ${sid} ${cls}`.toLowerCase().includes(q)
    })
  }, [allRegs, manualQuery])

  // 尚未報名的功德主：學員型 → 走刷卡流程（自由刷卡自動補報名／紅卡按鈕）；
  // 非學員型 → 先建立訪客報名（多場次一併勾本場次），再走訪客報到流程，兩者都會出單
  async function pickUnregisteredDonor(d) {
    setManualOpen(false)
    setManualQuery('')
    if (d.student_id) { handleScan(d.student_id); return }
    setStatus('loading')
    const answers = isMulti && currentSessionId ? { sessions: [{ session_id: currentSessionId }] } : {}
    const { registrationId, error } = await createGuestRegistration(id, d.name, answers)
    if (error || !registrationId) {
      console.error('[pickUnregisteredDonor]', error)
      setStatus('error'); setResult(null); startCountdown()
      return
    }
    loadAllRegs()
    handleScan(registrationId)
  }

  // 尚未報名的學員（忘記帶學員證）：搜尋後最多列 20 位，點選走刷卡流程（自由刷卡自動補報名／紅卡按鈕）
  const unregisteredStudents = useMemo(() => {
    const q = manualQuery.trim().toLowerCase()
    if (!q) return []
    const regStudentIds = new Set(allRegs.map(r => r.student_id).filter(Boolean))
    const donorStudentIds = new Set(unregisteredDonors.map(d => d.student_id).filter(Boolean))
    return allStudents
      .filter(st => !regStudentIds.has(st.student_id) && !donorStudentIds.has(st.student_id))
      .filter(st => {
        const cls = (st.student_classes ?? []).map(c => `${c.class_name}${c.group_name ?? ''}`).join(' ')
        return `${st.name} ${st.student_id} ${cls}`.toLowerCase().includes(q)
      })
      .slice(0, 20)
  }, [allStudents, allRegs, unregisteredDonors, manualQuery])

  function pickManual(reg) {
    setManualOpen(false)
    setManualQuery('')
    // 學員用 student_id 走原流程，訪客用 registration_id（會落到 guest 分支）
    handleScan(reg.student_id ?? reg.registration_id)
  }

  // 監聽鍵盤輸入（掃描機模擬鍵盤）
  useEffect(() => {
    function onKey(e) {
      if (status === 'loading') return
      // 游標在輸入框（例如「手動搜尋報到」的搜尋框）裡時，交給輸入框自己處理，
      // 不攔截退格鍵、也不把打字內容當成刷卡（2026-10-05）
      const t = e.target
      // 勾選框／按鈕不算（點完「功德主明細」勾選框後游標會停在上面，刷卡仍要正常運作）
      const isTextInput = t && t.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(t.type)
      if (t && (isTextInput || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.key === 'Enter') {
        const val = inputRef.current.trim()
        inputRef.current = ''
        if (val) handleScan(val)
      } else if (e.key === 'Backspace') {
        // 部分掃描機／舊瀏覽器：Backspace 若不攔截，畫面沒有輸入框聚焦時
        // 瀏覽器會把它當成「上一頁」，導致刷卡途中被導離報到頁（IE、舊版瀏覽器常見）。
        // 攔截後順便當成「刪掉緩衝區最後一個字元」，掃描機送錯字元時還能自我修正。
        e.preventDefault()
        inputRef.current = inputRef.current.slice(0, -1)
      } else if (e.key.length === 1) {
        inputRef.current += e.key
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [status]) // eslint-disable-line

  const resetToIdle = useCallback(() => {
    clearInterval(countdownRef.current)
    setStatus('idle')
    setResult(null)
    setDonor(null)
    donorChoiceRef.current = null
    setDonorChoice(null)
    setCountdown(IDLE_SECONDS)
  }, [])

  function setChoice(v) {
    donorChoiceRef.current = v
    setDonorChoice(v)
  }

  // 套用功德主查詢結果：確定的 → 紫色卡片；同名分不出來的 → 跳選單（此時不出單）
  function applyDonorLookup(donorRec, candidates, ticketName) {
    setDonor(donorRec || null)
    setChoice(candidates && candidates.length > 1 ? { ticketName, candidates } : null)
  }

  // 工作人員在選單點選了正確的功德主 → 顯示紫色卡片並出單
  function handlePickDonor(c) {
    const ticketName = donorChoiceRef.current?.ticketName ?? ''
    setDonor(c)
    setChoice(null)
    printDonorTicket({ name: ticketName, donor: c, donorFields, eventName: event?.name, copies: printCopies })
    startCountdown()
  }

  function startCountdown() {
    setCountdown(IDLE_SECONDS)
    clearInterval(countdownRef.current)
    // 有同名功德主待選時先不倒數重置，等工作人員選完（或按「立即重置」）
    if (donorChoiceRef.current) return
    countdownRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(countdownRef.current)
          resetToIdle()
          return IDLE_SECONDS
        }
        return prev - 1
      })
    }, 1000)
  }

  // 查功德主：非精舍法會（donorCheckinOn=false）直接當作沒有，printDonorTicket 收到 null 會自己跳過
  async function lookupDonor(studentId, guestName, isGuest) {
    if (!donorCheckinOn) return { donor: null, candidates: [] }
    return isGuest
      ? getDonorForGuestRegistration(id, guestName)
      : getDonorForRegistration(id, studentId, null)
  }

  // 現場補報名（自由刷卡／紅卡按鈕）完成後：查功德主、有就出單
  async function donorTicketAfterWalkin(studentId, name) {
    const { donor: d, candidates } = await lookupDonor(studentId, null, false)
    applyDonorLookup(d, candidates, name)
    printDonorTicket({ name, donor: d, donorFields, eventName: event?.name, copies: printCopies })
  }

  async function handleScan(rawScanned) {
    // 小寫、空白、全形都先正規化（學員編號可能是字母開頭，例 A115001）；報名 QR 的 UUID 原樣保留
    const scanned = normalizeScanInput(rawScanned)
    if (!scanned) return
    // 活動資料尚未載入完（例如頁面剛重新載入）時 isMulti 會誤判為 false，
    // 導致多場次活動的報到被寫進舊的整體欄位。載入完成前一律不處理刷卡。（2026-10-13）
    if (!event) {
      clearInterval(countdownRef.current)
      setChoice(null)
      setStatus('error')
      setResult({ message: '頁面還在載入，請稍等幾秒後再刷一次' })
      startCountdown()
      return
    }
    setStatus('loading')
    clearInterval(countdownRef.current)
    setChoice(null)

    // ── 多場次活動：走 getRegistrationForSessionCheckin（三狀態 + 強制報到）──
    if (isMulti) {
      if (!currentSessionId) {
        setStatus('error')
        setResult(null)
        startCountdown()
        return
      }
      const res = await getRegistrationForSessionCheckin(id, scanned, currentSessionId)

      if (res.state === 'error') {
        setStatus('error')
        setResult(null)
        startCountdown()
        return
      }
      if (res.state === 'not_registered') {
        // 自由刷卡模式：直接自動記錄，不顯示紅卡（需山上審核的活動不走自動記錄）
        if (event?.walkin_mode && !event?.needs_mountain_approval) {
          const stu = await getStudentById(scanned).catch(() => null)
          const name = stu?.student?.name || scanned
          const { success } = await walkinRegister(id, scanned, { isMulti: true, sessionId: currentSessionId, terminal: 'admin-checkin' })
          if (success) {
            setTodayCount(c => c + 1)
            refreshStats()
            setStatus('success')
            setResult({ name })
            await donorTicketAfterWalkin(scanned, name)
          } else {
            setStatus('error')
            setResult(null)
          }
          startCountdown()
          return
        }
        // 多場活動完全沒報過 → 共用 not_found UI，但補學員資料給「現場報名」按鈕用
        setStatus('not_found')
        const stu = await getStudentById(scanned).catch(() => null)
        setResult(stu?.student ? {
          name: stu.student.name,
          studentId: scanned,
        } : null)
        startCountdown()
        return
      }

      // 山上審核：非核准者不寫入報到、不出單，直接紅卡
      if (isBlockedByApproval(event, res.registration)) {
        setStatus('not_approved')
        setResult({ name: res.name })
        startCountdown()
        return
      }

      // 查功德主紀錄（多場次活動目前不一定有，但保留邏輯）
      // 親友（訪客型）：用親友本人姓名比對，小單也只印本人姓名（不含「（XX 親友）」）
      const ticketName = res.isGuest
        ? ((res.registration.answers?.guest_name || '').trim() || '訪客')
        : res.name
      const { donor: donorRec, candidates: donorCandidates } =
        await lookupDonor(res.registration.student_id, res.registration.answers?.guest_name, res.isGuest)
      applyDonorLookup(donorRec, donorCandidates, ticketName)

      if (res.state === 'already') {
        setStatus('already')
        setResult({
          name: res.name,
          ticketName,
          checkedInAt: res.checkedInAt,
          regId: res.registration.registration_id,
        })
        printDonorTicket({ name: ticketName, donor: donorRec, donorFields, eventName: event?.name, copies: printCopies })
        startCountdown()
        return
      }
      if (res.state === 'not_in_session') {
        // 紅卡：已報活動但未勾此場次，提供「現場補報此場次」按鈕（補報名 + 自動打卡）
        setStatus('not_in_session')
        setResult({
          name: res.name,
          ticketName,
          regId: res.registration.registration_id,
          currentAnswers: res.registration.answers || {},
        })
        startCountdown()
        return
      }
      // state === 'success' → 立即寫入 session_checkin
      const { success } = await checkInSession(res.registration.registration_id, currentSessionId)
      if (success) {
        setTodayCount(c => c + 1)
        refreshStats()
        setStatus('success')
        setResult({ name: res.name, ticketName, regId: res.registration.registration_id })
        printDonorTicket({ name: ticketName, donor: donorRec, donorFields, eventName: event?.name, copies: printCopies })
        startCountdown()
      } else {
        setStatus('error')
        setResult(null)
        startCountdown()
      }
      return
    }

    // ── 單場次活動：原邏輯 ──
    // 先用學員編號查
    let { registration, error } = await getRegistrationForCheckin(id, scanned)
    let isGuest = false

    // 找不到學員報名 → 自由刷卡模式直接記錄，否則再試訪客報名 ID
    if (error === 'NOT_REGISTERED') {
      // 自由刷卡模式：直接自動記錄，不需要查訪客報名（需山上審核的活動不走自動記錄）
      if (event?.walkin_mode && !event?.needs_mountain_approval) {
        const stu = await getStudentById(scanned).catch(() => null)
        const name = stu?.student?.name || scanned
        const { success } = await walkinRegister(id, scanned, { terminal: 'admin-checkin' })
        if (success) {
          setTodayCount(c => c + 1)
          refreshStats()
          setStatus('success')
          setResult({ name })
          await donorTicketAfterWalkin(scanned, name)
        } else {
          setStatus('error')
          setResult(null)
        }
        startCountdown()
        return
      }
      // 一般活動：再試當訪客報名 ID 查
      // 注意：學員編號不是合法 UUID，訪客查詢可能回 400；這種情況視同「未報名」
      const guestResult = await getGuestRegistrationForCheckin(id, scanned)
      registration = guestResult.registration
      // 找到訪客報名 → error 要清成 null；只有真的沒找到或查詢失敗才當未報名
      // （舊寫法 `guestResult.error || 'NOT_REGISTERED'` 把「查到但 error 是 null」也錯判成未報名，
      //  導致訪客報到永遠顯示「找不到此學員」）
      error = guestResult.registration ? null : (guestResult.error || 'NOT_REGISTERED')
      isGuest = !!guestResult.registration
    }

    if (error === 'NOT_REGISTERED') {
      // 單場活動沒報過 → 補學員資料給「現場報名」按鈕用
      setStatus('not_found')
      const stu = await getStudentById(scanned).catch(() => null)
      setResult(stu?.student ? {
        name: stu.student.name,
        studentId: scanned,
      } : null)
      startCountdown()
      return
    }
    if (error) {
      setStatus('error')
      setResult(null)
      startCountdown()
      return
    }

    const name = isGuest
      ? (registration.answers?.host_name
          ? `${registration.answers?.guest_name ?? '訪客'}（${registration.answers.host_name} 親友）`
          : (registration.answers?.guest_name ?? '訪客'))
      : (registration.students?.name ?? scanned)

    // 山上審核：非核准者不寫入報到、不出單，直接紅卡
    if (isBlockedByApproval(event, registration)) {
      setStatus('not_approved')
      setResult({ name })
      startCountdown()
      return
    }

    // 查功德主紀錄（學員型用 student_id；親友型用親友本人姓名，同名分不出來時跳選單）
    // 小單只印本人姓名，不含「（XX 親友）」
    const ticketName = isGuest
      ? ((registration.answers?.guest_name || '').trim() || '訪客')
      : name
    const { donor: donorRec, candidates: donorCandidates } =
      await lookupDonor(registration.student_id, registration.answers?.guest_name, isGuest)
    applyDonorLookup(donorRec, donorCandidates, ticketName)

    if (registration.checked_in_at) {
      setStatus('already')
      setResult({ name, ticketName, checkedInAt: registration.checked_in_at, registrationId: registration.registration_id })
      printDonorTicket({ name: ticketName, donor: donorRec, donorFields, eventName: event?.name, copies: printCopies })
      startCountdown()
      return
    }

    const { success } = await checkIn(registration.registration_id)
    if (success) {
      setTodayCount(c => c + 1)
      refreshStats()
      setStatus('success')
      setResult({ name, ticketName, registrationId: registration.registration_id })
      printDonorTicket({ name: ticketName, donor: donorRec, donorFields, eventName: event?.name, copies: printCopies })
      startCountdown()
    } else {
      setStatus('error')
      setResult(null)
      startCountdown()
    }
  }

  // 現場補報此場次（多場次紅卡 not_in_session）：
  // 把 sessionId push 進 answers.sessions + 同時打卡，一步完成。取代舊「強制報到」按鈕。
  async function handleWalkinAddSession() {
    if (!result?.regId || !currentSessionId) return
    setStatus('loading')
    const { success, error } = await walkinAddSession(
      result.regId,
      currentSessionId,
      result.currentAnswers || {}
    )
    if (success) {
      setTodayCount(c => c + 1)
      refreshStats()
      setStatus('success')
      // result.name 沿用；功德主在刷卡當下已查過（donor state），補報名成功後出單
      printDonorTicket({ name: result.ticketName ?? result.name, donor, donorFields, eventName: event?.name, copies: printCopies })
      startCountdown()
    } else {
      console.error('[walkinAddSession]', error)
      setStatus('error')
      setResult(null)
      startCountdown()
    }
  }

  // 現場報名（單場 not_found / 多場 not_registered 紅卡）：
  // 寫新 registration（source='walkin'）+ 自動打卡
  async function handleWalkinRegister() {
    if (!result?.studentId) return
    setStatus('loading')
    const { success, error } = await walkinRegister(id, result.studentId, {
      isMulti,
      sessionId: isMulti ? currentSessionId : undefined,
    })
    if (success) {
      setTodayCount(c => c + 1)
      refreshStats()
      setStatus('success')
      // result.name 沿用
      await donorTicketAfterWalkin(result.studentId, result.name)
      startCountdown()
    } else {
      console.error('[walkinRegister]', error)
      setStatus('error')
      setResult(null)
      startCountdown()
    }
  }

  async function handleUncheck() {
    if (isMulti) {
      if (!result?.regId || !currentSessionId) return
      await uncheckInSession(result.regId, currentSessionId)
    } else {
      if (!result?.registrationId) return
      await uncheckIn(result.registrationId)
    }
    refreshStats()
    resetToIdle()
  }

  function handleCameraScan(code) {
    setCameraOpen(false)
    handleScan(code)
  }

  return (
    <AdminLayout>
      {/* 相機掃描覆蓋層 */}
      {cameraOpen && (
        <CameraScanner
          onScan={handleCameraScan}
          onClose={() => setCameraOpen(false)}
        />
      )}

      {/* 手動搜尋報到 modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl flex flex-col max-h-[90vh]">
            <div className="px-5 pt-5 pb-3 border-b">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 className="text-lg font-bold text-gray-800">🔍 手動搜尋報到</h3>
                <button
                  onClick={() => { setManualOpen(false); setManualQuery('') }}
                  className="text-gray-400 hover:text-gray-700 text-2xl leading-none"
                >×</button>
              </div>
              <input
                autoFocus
                value={manualQuery}
                onChange={e => setManualQuery(e.target.value)}
                placeholder="輸入姓名、學員編號或班級…"
                className="w-full px-3 py-2.5 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300"
              />
              <div className="text-xs text-gray-400 mt-2">
                共 {filteredRegs.length} 筆
                {!isMulti && <> / 已報到 {filteredRegs.filter(r => r.checked_in_at).length} 筆</>}
                {isMulti && <span className="ml-2 text-amber-600">（多場次：請刷卡確認此場次狀態）</span>}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y">
              {!event?.needs_mountain_approval && unregisteredDonors.length > 0 && (
                <div className="bg-purple-50/60">
                  <div className="px-4 pt-2 pb-1 text-xs text-purple-700 font-semibold">功德主・尚未報名（點選後補報名、報到並出單）</div>
                  {unregisteredDonors.map(d => (
                    <button
                      key={d.donor_id}
                      onClick={() => pickUnregisteredDonor(d)}
                      className="w-full text-left px-4 py-3 hover:bg-purple-100 active:bg-purple-200 transition-colors border-t border-purple-100"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-gray-800">{d.name}</span>
                        <span className="text-xs bg-purple-100 text-purple-700 border border-purple-200 rounded-full px-1.5">功德主</span>
                        {!d.student_id && <span className="text-xs bg-blue-100 text-blue-600 rounded-full px-1.5">非學員</span>}
                      </div>
                      {d.student_id && <div className="text-xs text-gray-500 mt-0.5">編號：{d.student_id}</div>}
                    </button>
                  ))}
                </div>
              )}
              {!event?.needs_mountain_approval && unregisteredStudents.length > 0 && (
                <div className="bg-rose-50/50">
                  <div className="px-4 pt-2 pb-1 text-xs text-rose-700 font-semibold">學員・尚未報名本活動（點選後現場報名並報到）</div>
                  {unregisteredStudents.map(st => (
                    <button
                      key={st.student_id}
                      onClick={() => { setManualOpen(false); setManualQuery(''); handleScan(st.student_id) }}
                      className="w-full text-left px-4 py-3 hover:bg-rose-100 active:bg-rose-200 transition-colors border-t border-rose-100"
                    >
                      <span className="font-semibold text-gray-800">{st.name}</span>
                      {st.active === false && (
                        <span className="ml-2 text-xs bg-gray-100 text-gray-500 border border-gray-300 rounded px-1.5 py-0.5">未在籍</span>
                      )}
                      <div className="text-xs text-gray-500 mt-0.5 flex flex-wrap gap-2">
                        <span>編號：{st.student_id}</span>
                        {(st.student_classes ?? []).length > 0 && (
                          <span>{st.student_classes.map(c => c.class_name + (c.group_name ? ' ' + c.group_name : '')).join(' / ')}</span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {filteredRegs.length === 0 && unregisteredDonors.length === 0 && unregisteredStudents.length === 0 ? (
                <div className="text-center text-gray-400 py-12 text-sm">無符合的報名紀錄</div>
              ) : filteredRegs.length === 0 ? null : (
                filteredRegs.map(r => {
                  const guestNameLabel = r.answers?.host_name
                    ? `${r.answers?.guest_name ?? '訪客'}（${r.answers.host_name} 親友）`
                    : (r.answers?.guest_name ?? '訪客')
                  const name  = r.students?.name ?? guestNameLabel
                  const sid   = r.student_id ?? ''
                  const cls   = (r.students?.student_classes ?? [])
                    .map(c => c.class_name + (c.group_name ? ' ' + c.group_name : ''))
                    .join(' / ')
                  const isGuestReg = !r.student_id
                  // 單場次：依 checked_in_at；多場次：不顯示 badge（需逐場確認，刷卡後自然分流）
                  const checked = !isMulti && !!r.checked_in_at
                  return (
                    <button
                      key={r.registration_id}
                      onClick={() => pickManual(r)}
                      className={`w-full text-left px-4 py-3 hover:bg-amber-50 active:bg-amber-100 transition-colors ${checked ? 'bg-green-50/50' : ''}`}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-gray-800">{name}</span>
                        {isGuestReg && <span className="text-xs bg-blue-100 text-blue-600 rounded-full px-1.5">訪客</span>}
                        {checked && <span className="text-xs bg-green-100 text-green-700 border border-green-200 rounded-full px-1.5">已報到</span>}
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5 flex flex-wrap gap-2">
                        {sid && <span>編號：{sid}</span>}
                        {cls && <span>{cls}</span>}
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 場次選擇 modal（多場次活動才有）*/}
      {sessionPickerOpen && isMulti && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-6">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl">
            <div className="px-5 pt-5 pb-3 border-b flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-800">切換報到場次</h3>
              <button onClick={() => setSessionPickerOpen(false)} className="text-gray-400 hover:text-gray-700 text-2xl leading-none">×</button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto divide-y">
              {sessions.length === 0 ? (
                <div className="text-center text-gray-400 py-12 text-sm">此活動尚無場次</div>
              ) : (
                sessions.map(s => {
                  const on = s.session_id === currentSessionId
                  return (
                    <button
                      key={s.session_id}
                      onClick={() => { setCurrentSessionId(s.session_id); setSessionPickerOpen(false); resetToIdle() }}
                      className={`w-full text-left px-5 py-3 transition-colors ${on ? 'bg-green-50' : 'hover:bg-amber-50 active:bg-amber-100'}`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-800">{formatSessionLabel(s)}</span>
                        {on && <span className="text-xs bg-green-100 text-green-700 border border-green-200 rounded-full px-1.5">目前</span>}
                      </div>
                      {s.dharma_name && <p className="text-xs text-gray-500 mt-0.5">{s.dharma_name}</p>}
                      {s.time_start && s.time_end && (
                        <p className="text-xs text-gray-400 mt-0.5">
                          {s.time_start.slice(0,5)}–{s.time_end.slice(0,5)}
                        </p>
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 頂列 */}
      <div className="flex items-center gap-3 mb-6">
        <Link
          to={`/admin/events/${id}`}
          className="text-sm text-gray-500 hover:text-amber-700 transition-colors"
        >
          ← 返回活動
        </Link>
        <span className="text-gray-300">|</span>
        <h2 className="text-lg font-bold text-gray-800">{event?.name || '現場報到'}</h2>
        {/* 出單份數只顯示、不可在報到頁修改（2026-10-05）：
            原本這裡是可輸入的數字框，游標停在框內時，掃描機刷卡送出的學員編號會一起被打進框裡，
            份數被夾到上限 10，之後每張都印 10 份（10/3 預演實際發生）。
            份數改到後台「功德主管理」的預設出單份數設定，報到頁打開時讀取。 */}
        {/* 只有精舍法會才出單、才有功德主卡片；回山等其他活動不顯示這兩項（2026-12-08） */}
        {donorCheckinOn && (
          <>
          <span className="text-xs text-gray-500">
            出單份數：<strong className="text-gray-700">{printCopies}</strong> 份
          </span>
          <label className="flex items-center gap-1 text-xs text-gray-500">
            <input
              type="checkbox"
              checked={showDonorDetail}
              onChange={e => setShowDonorDetail(e.target.checked)}
              className="rounded border-gray-300 focus:ring-amber-300"
            />
            功德主明細
          </label>
          </>
        )}
        <span className="ml-auto text-sm text-gray-500 flex items-center gap-2 flex-wrap justify-end">
          <span className="flex items-center gap-1">
            {isMulti && currentSessionId ? '本場次 ' : ''}已報到
            <strong className="text-amber-700 text-base">{stats.checkedIn}</strong>
            <span className="text-gray-400">/</span>
            <strong className="text-gray-700 text-base">{stats.total}</strong>
            人
          </span>
          {stats.walkinCount > 0 && (
            <span
              className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700"
              title="刷卡時不在名單上、現場補報名的人數"
            >
              現場 <strong>{stats.walkinCount}</strong>
            </span>
          )}
        </span>
      </div>

      {/* 多場次：場次切換 banner */}
      {isMulti && (
        <div className="mb-5 px-4 py-3 bg-green-50 border-2 border-green-300 rounded-xl flex items-center gap-3 sticky top-0 z-20 shadow-sm">
          <span className="text-2xl">🟢</span>
          <div className="flex-1 min-w-0">
            <p className="text-xs text-green-700 font-medium">目前報到場次</p>
            <p className="text-base font-bold text-green-900 truncate">
              {currentSession
                ? formatSessionLabel(currentSession) + (currentSession.dharma_name ? ` ・ ${currentSession.dharma_name}` : '')
                : '尚未選擇場次'}
            </p>
          </div>
          <button
            onClick={() => setSessionPickerOpen(true)}
            className="text-sm font-medium px-3 py-1.5 bg-white border border-green-400 text-green-700 hover:bg-green-100 rounded-lg shrink-0"
          >
            切換場次 ▾
          </button>
        </div>
      )}

      {/* 主顯示區 */}
      <div className="flex flex-col items-center justify-center min-h-[60vh]">

        {status === 'idle' && (
          <div className="text-center">
            <div className="text-8xl mb-6 animate-pulse">📷</div>
            <p className="text-2xl font-bold text-gray-700">請刷學員證</p>
            <p className="text-sm text-gray-400 mt-3 mb-8">掃描機刷卡後自動報到</p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => setCameraOpen(true)}
                className="inline-flex items-center gap-2 px-6 py-3 bg-white border-2 border-amber-400 text-amber-700 rounded-xl text-base font-semibold shadow-sm active:scale-95 transition-transform"
              >
                <span className="text-xl">📱</span>
                用手機相機掃描
              </button>
              <button
                onClick={() => { setManualQuery(''); setManualOpen(true) }}
                className="inline-flex items-center gap-2 px-6 py-3 bg-white border-2 border-gray-300 text-gray-700 rounded-xl text-base font-semibold shadow-sm active:scale-95 transition-transform"
              >
                <span className="text-xl">🔍</span>
                手動搜尋報到
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-3">忘記帶學員證可直接搜尋姓名</p>
          </div>
        )}

        {status === 'loading' && (
          <div className="text-center">
            <div className="text-6xl mb-4 animate-spin">⏳</div>
            <p className="text-xl text-gray-500">確認中…</p>
          </div>
        )}

        {status === 'success' && result && (
          <div className="text-center">
            <div className="text-8xl mb-6">✅</div>
            <p className="text-4xl font-bold text-green-700 mb-2">{result.name}</p>
            <p className="text-xl text-green-600">報到成功！</p>
            <DonorCard donor={donor} donorFields={donorFields} showDetail={showDonorDetail} />
            <DonorChoicePanel choice={donorChoice} donorFields={donorFields} onPick={handlePickDonor} />
            <p className="text-sm text-gray-400 mt-4">{donorChoice ? '請先選擇上方功德主，或按「立即重置」' : `${countdown} 秒後自動重置`}</p>
            <div className="flex items-center justify-center gap-4 mt-2">
              {donor && (
                <button
                  onClick={() => printDonorTicket({ name: result.ticketName ?? result.name, donor, donorFields, eventName: event?.name, copies: printCopies })}
                  className="text-xs text-gray-400 hover:text-gray-600 underline"
                >
                  🖨 重新列印
                </button>
              )}
              <button
                onClick={resetToIdle}
                className="text-xs text-gray-400 hover:text-gray-600 underline"
              >
                立即重置
              </button>
            </div>
          </div>
        )}

        {status === 'already' && result && (
          <div className="text-center">
            <div className="text-8xl mb-6">⚠️</div>
            <p className="text-4xl font-bold text-amber-700 mb-2">{result.name}</p>
            <p className="text-xl text-amber-600">已於 {new Date(result.checkedInAt).toLocaleTimeString('zh-TW', { hour12: false })} 報到過</p>
            <DonorCard donor={donor} donorFields={donorFields} showDetail={showDonorDetail} />
            <DonorChoicePanel choice={donorChoice} donorFields={donorFields} onPick={handlePickDonor} />
            <div className="flex gap-3 justify-center mt-5">
              {donor && (
                <button
                  onClick={() => printDonorTicket({ name: result.ticketName ?? result.name, donor, donorFields, eventName: event?.name, copies: printCopies })}
                  className="text-sm text-gray-500 hover:text-gray-700 border border-gray-200 px-4 py-2 rounded-lg transition-colors"
                >
                  🖨 重新列印
                </button>
              )}
              <button
                onClick={handleUncheck}
                className="text-sm text-red-500 hover:text-red-700 border border-red-200 hover:border-red-400 px-4 py-2 rounded-lg transition-colors"
              >
                取消報到
              </button>
              <button
                onClick={resetToIdle}
                className="text-sm text-gray-500 hover:text-gray-700 border border-gray-200 px-4 py-2 rounded-lg transition-colors"
              >
                {donorChoice ? '返回' : `返回（${countdown}s）`}
              </button>
            </div>
          </div>
        )}

        {status === 'not_found' && (
          <div className="text-center">
            {result?.studentId ? (
              <>
                {/* 找到學員，但尚未報名本活動 → 提供「現場報名」按鈕 */}
                <div className="text-8xl mb-6">📝</div>
                <p className="text-4xl font-bold text-rose-700 mb-2">{result.name}</p>
                <p className="text-lg text-rose-600">尚未報名本活動</p>
                {isMulti && (
                  <p className="text-sm text-gray-500 mt-1">
                    （將補報此場次：{currentSession ? formatSessionLabel(currentSession) : '—'}）
                  </p>
                )}
                {event?.needs_mountain_approval && (
                  <p className="text-sm text-gray-500 mt-2">此活動需山上審核，不開放現場報名，請洽師父</p>
                )}
                <div className="flex gap-3 justify-center mt-5 flex-wrap">
                  {!event?.needs_mountain_approval && <button
                    onClick={handleWalkinRegister}
                    className="text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 px-5 py-2.5 rounded-lg transition-colors shadow-sm"
                  >
                    📝 現場報名{isMulti ? '此場次' : ''}（自動報到）
                  </button>}
                  <button
                    onClick={resetToIdle}
                    className="text-sm text-gray-500 hover:text-gray-700 border border-gray-200 px-4 py-2 rounded-lg transition-colors"
                  >
                    返回（{countdown}s）
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* 完全找不到學員（編號不存在 / 不在籍）→ 維持原本警示，避免亂掃外人卡也能補報 */}
                <div className="text-8xl mb-6">❓</div>
                <p className="text-2xl font-bold text-gray-500 mb-2">找不到此學員</p>
                <p className="text-gray-400">此學員編號未在學員資料庫</p>
                <p className="text-sm text-gray-400 mt-4">{countdown} 秒後自動重置</p>
                <button onClick={resetToIdle} className="mt-2 text-xs text-gray-400 hover:text-gray-600 underline">立即重置</button>
              </>
            )}
          </div>
        )}

        {status === 'not_in_session' && result && (
          <div className="text-center">
            <div className="text-8xl mb-6">⛔</div>
            <p className="text-4xl font-bold text-red-700 mb-2">{result.name}</p>
            <p className="text-lg text-red-600">⚠️ 該學員未報名此場次</p>
            <p className="text-sm text-gray-500 mt-1">
              （目前場次：{currentSession ? formatSessionLabel(currentSession) : '—'}）
            </p>
            <div className="flex gap-3 justify-center mt-5 flex-wrap">
              <button
                onClick={handleWalkinAddSession}
                className="text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 px-5 py-2.5 rounded-lg transition-colors shadow-sm"
              >
                📝 現場補報此場次（自動報到）
              </button>
              <button
                onClick={resetToIdle}
                className="text-sm text-gray-500 hover:text-gray-700 border border-gray-200 px-4 py-2 rounded-lg transition-colors"
              >
                返回（{countdown}s）
              </button>
            </div>
          </div>
        )}

        {status === 'not_approved' && result && (
          <div className="text-center">
            <div className="text-8xl mb-6">⛔</div>
            <p className="text-4xl font-bold text-red-700 mb-2">{result.name}</p>
            <p className="text-2xl font-bold text-red-600">尚未核准，請洽師父</p>
            <p className="text-sm text-gray-500 mt-1">（此活動需山上審核，未寫入報到）</p>
            <p className="text-sm text-gray-400 mt-4">{countdown} 秒後自動重置</p>
            <button onClick={resetToIdle} className="mt-2 text-xs text-gray-400 hover:text-gray-600 underline">立即重置</button>
          </div>
        )}

        {status === 'error' && (
          <div className="text-center">
            <div className="text-8xl mb-6">🔴</div>
            <p className="text-2xl font-bold text-red-500 mb-2">發生錯誤</p>
            {result?.message && <p className="text-lg text-gray-600">{result.message}</p>}
            <p className="text-sm text-gray-400 mt-4">{countdown} 秒後自動重置</p>
            <button onClick={resetToIdle} className="mt-2 text-xs text-gray-400 hover:text-gray-600 underline">立即重置</button>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
