// 職責：分享看板頁（/dashboard-share/:token，不用登入）。
// public_dashboard_list → 下拉選進行中活動 → public_dashboard_event → DashboardView（mode='public'）。
// 這頁不出現任何人名、沒有匯出、沒有分享管理、沒有後台連結；資料庫端也只回傳去識別化資料。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import DashboardView from '../components/dashboard/DashboardView'
import { getPublicDashboardList, getPublicDashboardEvent } from '../lib/supabase'

const INVALID_TEXT = '此網址已失效，請向法師索取新網址'

// 台北時間 HH:mm
const hhmm = d => new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(d)

const rocDate = d => (d ? `${Number(d.slice(0, 4)) - 1911}/${d.slice(5, 7)}/${d.slice(8, 10)}` : '日期未定')

// 進頁時加 <meta name="robots" content="noindex">，離開時移除，避免被搜尋引擎收錄
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    return () => { meta.remove() }
  }, [])
}

function Notice({ text, onRetry, tone = 'gray' }) {
  const cls = tone === 'red' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-white border-gray-200 text-gray-600'
  return (
    <div className={`border rounded-xl px-4 py-8 text-center text-lg ${cls}`}>
      <p>{text}</p>
      {onRetry && (
        <button type="button" onClick={onRetry}
          className="mt-4 bg-white border border-gray-300 hover:bg-gray-50 text-base font-medium px-5 py-2 rounded-lg text-gray-700">
          再試一次
        </button>
      )}
    </div>
  )
}

export default function PublicDashboardPage() {
  useNoIndex()
  const { token } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const wanted = searchParams.get('event') || ''

  // 活動清單：loading | invalid | error | ready
  const [listState, setListState] = useState('loading')
  const [events, setEvents] = useState([])

  // 單一活動資料：idle | loading | invalid | error | ready
  const [dataState, setDataState] = useState('idle')
  const [data, setData] = useState(null)
  const [fetchedAt, setFetchedAt] = useState(null)
  const reqId = useRef(0)

  const loadList = useCallback(async () => {
    setListState('loading')
    const { data: res, error } = await getPublicDashboardList(token)
    if (error || !res) { setListState('error'); return }
    if (!res.valid) { setListState('invalid'); return }
    setEvents(res.events || [])
    setListState('ready')
  }, [token])

  useEffect(() => { loadList() }, [loadList])

  // 網址帶的活動不在清單（或沒帶）→ 選第一個
  const eventId = useMemo(() => {
    if (!events.length) return ''
    return events.some(e => e.event_id === wanted) ? wanted : events[0].event_id
  }, [events, wanted])

  useEffect(() => {
    if (listState === 'ready' && eventId && eventId !== wanted) {
      setSearchParams({ event: eventId }, { replace: true })
    }
  }, [listState, eventId, wanted, setSearchParams])

  const loadData = useCallback(async () => {
    if (!eventId) return
    const my = ++reqId.current
    setDataState('loading')
    const { data: res, error } = await getPublicDashboardEvent(token, eventId)
    if (my !== reqId.current) return
    if (error || !res) { setDataState('error'); return }
    if (!res.valid) { setData(null); setDataState('invalid'); return }
    setData(res)
    setFetchedAt(new Date())
    setDataState('ready')
  }, [token, eventId])

  useEffect(() => {
    if (listState !== 'ready') return
    setData(null)
    loadData()
  }, [listState, loadData])

  // 重新整理：清單與目前活動一起重抓（活動可能剛結束、網址可能剛被作廢）
  const refresh = useCallback(() => { loadList() }, [loadList])

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-amber-700 text-white shadow-md">
        <div className="max-w-6xl mx-auto px-4 py-3">
          <h1 className="text-lg sm:text-xl font-bold tracking-wide">
            {import.meta.env.VITE_TEMPLE_NAME} · 活動推動看板
          </h1>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-4 py-5 space-y-4">
        {listState === 'loading' && <p className="text-gray-500 py-10 text-center text-lg">讀取中…</p>}
        {listState === 'invalid' && <Notice text={INVALID_TEXT} />}
        {listState === 'error' && <Notice tone="red" text="資料讀取失敗，請確認網路後再試一次。" onRetry={loadList} />}
        {listState === 'ready' && !events.length && <Notice text="目前沒有進行中的活動" onRetry={refresh} />}

        {listState === 'ready' && events.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={eventId}
                onChange={e => setSearchParams({ event: e.target.value }, { replace: true })}
                className="w-full sm:w-auto sm:flex-1 sm:max-w-xl min-w-0 border border-gray-300 rounded-lg px-3 py-2 text-base bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                {events.map(e => (
                  <option key={e.event_id} value={e.event_id}>{`${e.name}（${rocDate(e.date_start)}）`}</option>
                ))}
              </select>
              <button type="button" onClick={refresh} disabled={dataState === 'loading'}
                className="border border-gray-300 bg-white hover:bg-gray-50 text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50">
                {dataState === 'loading' ? '讀取中…' : '🔄 重新整理'}
              </button>
              {fetchedAt && <span className="text-sm text-gray-500">資料時間 {hhmm(fetchedAt)}</span>}
            </div>

            {dataState === 'loading' && !data && <p className="text-gray-500 py-10 text-center text-lg">讀取中…</p>}
            {dataState === 'invalid' && (
              <Notice text="這場活動已結束，或分享網址已失效。請按「再試一次」，若仍無法顯示，請向法師索取新網址。" onRetry={refresh} />
            )}
            {dataState === 'error' && <Notice tone="red" text="資料讀取失敗，請確認網路後再試一次。" onRetry={loadData} />}
            {data && dataState !== 'invalid' && dataState !== 'error' && <DashboardView data={data} mode="public" />}
          </>
        )}
      </main>
    </div>
  )
}
