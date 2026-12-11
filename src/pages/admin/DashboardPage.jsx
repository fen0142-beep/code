// 職責：後台「推動看板」頁（/admin/dashboard?event=<id>，只有管理員）。
// 選活動 → admin_get_dashboard → DashboardView（mode='admin'）；上方分享網址管理、重新整理、匯出統計。
// 統計怎麼算在 src/lib/dashboard/stats.js；這頁只負責選活動、讀資料、讀取中／錯誤狀態。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import AdminLayout from '../../components/AdminLayout'
import DashboardView from '../../components/dashboard/DashboardView'
import ShareLinkPanel from '../../components/dashboard/ShareLinkPanel'
import { getAllEvents, getAdminDashboard } from '../../lib/supabase'
import { exportDashboardStats } from '../../lib/dashboard/exportStats'
import { buildEventMenu, needsShowOlder, defaultEventId } from '../../lib/dashboard/eventMenu'

// 選單最後一項「顯示／收起更早的活動」的值：只切換顯示，不會被當成選中的活動
const TOGGLE_OLDER = '__toggle_older__'

// 台北時間 HH:mm
const hhmm = d => new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(d)

// 只列一般活動（排除定期活動；canary 已由 getAllEvents 排除）；
// 順序：有日期的（依日期新到舊）→ 日期未定 → 已封存（封存的永遠在最後）
function dashboardEvents(events) {
  const normal = (events || []).filter(e => !e.is_recurring)
  const live = normal.filter(e => !e.archived_at)
  return [...live.filter(e => e.date_start), ...live.filter(e => !e.date_start), ...normal.filter(e => e.archived_at)]
}

function eventLabel(e) {
  const date = e.date_start ? `${Number(e.date_start.slice(0, 4)) - 1911}/${e.date_start.slice(5, 7)}/${e.date_start.slice(8, 10)}` : ''
  return `${e.name}（${date || '日期未定'}）${e.archived_at ? '［已封存］' : ''}`
}

function ErrorBox({ text, onRetry }) {
  return (
    <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-4 text-red-700">
      <p>{text}</p>
      <button type="button" onClick={onRetry} className="mt-2 bg-white border border-red-300 hover:bg-red-100 text-sm font-medium px-4 py-1.5 rounded-lg">
        再試一次
      </button>
    </div>
  )
}

export default function DashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const eventId = searchParams.get('event') || ''

  const [events, setEvents] = useState([])
  const [eventsLoading, setEventsLoading] = useState(true)
  const [eventsError, setEventsError] = useState(false)

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [fetchedAt, setFetchedAt] = useState(null)
  const reqId = useRef(0)
  // 是否展開「更早的活動」（今年以前與已封存）；只存在這次打開頁面期間
  const [showOlder, setShowOlder] = useState(false)

  const loadEvents = useCallback(async () => {
    setEventsLoading(true)
    setEventsError(false)
    const { events: list, error: err } = await getAllEvents({ excludeCanary: true })
    setEventsLoading(false)
    if (err) { setEventsError(true); return }
    setEvents(dashboardEvents(list))
  }, [])

  useEffect(() => { loadEvents() }, [loadEvents])

  // 網址沒帶活動：預設選第一個「進行中」的活動（沒有就選清單第一個）；只從平常顯示的活動裡挑，平常顯示是空的才從全部挑
  useEffect(() => {
    if (eventId || !events.length) return
    const first = defaultEventId(events, new Date())
    if (first) setSearchParams({ event: first }, { replace: true })
  }, [eventId, events, setSearchParams])

  // 網址帶的活動是平常收起來的那種（例如從舊活動按「看推動狀況」進來）→ 自動展開
  useEffect(() => {
    if (needsShowOlder(events, eventId, new Date())) setShowOlder(true)
  }, [events, eventId])

  const loadData = useCallback(async () => {
    if (!eventId) return
    const my = ++reqId.current
    setLoading(true)
    setError(false)
    const { data: d, error: err } = await getAdminDashboard(eventId)
    if (my !== reqId.current) return
    setLoading(false)
    if (err || !d) { setError(true); return }
    setData(d)
    setFetchedAt(new Date())
  }, [eventId])

  useEffect(() => { setData(null); loadData() }, [loadData])

  const selected = useMemo(() => events.find(e => e.event_id === eventId) || null, [events, eventId])
  // 依民國年分組的選單（「今年」每次畫面更新時用台灣時區的今天重算，跨年自動換）
  const menu = buildEventMenu(events, { today: new Date(), showOlder, keepEventId: eventId })
  const olderTotal = showOlder ? buildEventMenu(events, { today: new Date(), showOlder: false }).hiddenCount : menu.hiddenCount

  function handleSelect(value) {
    if (value === TOGGLE_OLDER) { setShowOlder(v => !v); return } // 不改網址、不重新讀資料
    setSearchParams({ event: value }, { replace: true })
  }

  function handleExport() {
    try {
      exportDashboardStats(data)
    } catch {
      window.alert('匯出失敗，請再試一次。')
    }
  }

  return (
    <AdminLayout>
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-gray-800">推動看板</h2>

        <ShareLinkPanel />

        {eventsError ? (
          <ErrorBox text="活動清單讀取失敗，請確認網路後再試一次。" onRetry={loadEvents} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={eventId}
              disabled={eventsLoading}
              onChange={e => handleSelect(e.target.value)}
              className="flex-1 min-w-[16rem] max-w-xl border border-gray-300 rounded-lg px-3 py-2 text-base bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              {eventsLoading && <option value="">讀取活動中…</option>}
              {!eventsLoading && !events.length && <option value="">沒有可看的活動</option>}
              {eventId && !selected && !eventsLoading && <option value={eventId}>（此活動不在清單中）</option>}
              {menu.groups.map(g => (
                <optgroup key={g.label} label={g.label}>
                  {g.events.map(e => <option key={e.event_id} value={e.event_id}>{eventLabel(e)}</option>)}
                </optgroup>
              ))}
              {!eventsLoading && olderTotal > 0 && (
                <option value={TOGGLE_OLDER}>
                  {showOlder ? '－ 收起更早的活動' : `＋ 顯示更早的活動（共 ${menu.hiddenCount} 場）`}
                </option>
              )}
            </select>
            <button type="button" onClick={loadData} disabled={!eventId || loading}
              className="border border-gray-300 bg-white hover:bg-gray-50 text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50">
              {loading ? '讀取中…' : '🔄 重新整理'}
            </button>
            {fetchedAt && <span className="text-sm text-gray-500">資料時間 {hhmm(fetchedAt)}</span>}
            <button type="button" onClick={handleExport} disabled={!data || loading}
              className="ml-auto bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50">
              📊 匯出統計
            </button>
          </div>
        )}

        {error && <ErrorBox text="看板資料讀取失敗，請確認網路後再試一次。" onRetry={loadData} />}
        {!error && loading && !data && <p className="text-gray-500 py-10 text-center">讀取中…</p>}
        {!error && data && <DashboardView data={data} mode="admin" />}
      </div>
    </AdminLayout>
  )
}
