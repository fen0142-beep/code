// 職責：推動看板的共用內容（後台 mode='admin'、分享看板 mode='public' 共用）。
// 統計一律呼叫 summarizeDashboard()（src/lib/dashboard/stats.js），這裡不另外算任何人數。
// public 模式：跨班只顯示人數不顯示姓名——就算資料裡意外帶了 cross_class 也先拿掉（匯出、分享管理由頁面自己決定要不要放）。
import { useEffect, useMemo, useState } from 'react'
import { summarizeDashboard } from '../../lib/dashboard/stats'
import SessionSwitcher from './SessionSwitcher'
import SummaryCards from './SummaryCards'
import ClassTable from './ClassTable'
import CumulativeChart from './charts/CumulativeChart'
import DailyNewChart from './charts/DailyNewChart'
import CompositionDonut from './charts/CompositionDonut'
import ClassRateBars from './charts/ClassRateBars'

function Section({ title, children, className = '' }) {
  return (
    <section className={`bg-white border border-gray-200 rounded-xl p-4 shadow-sm min-w-0 ${className}`}>
      <h3 className="text-base font-semibold text-gray-700 mb-3">{title}</h3>
      {children}
    </section>
  )
}

const Empty = () => <p className="text-base text-gray-400 py-10 text-center">目前還沒有報名</p>

export default function DashboardView({ data, mode = 'admin' }) {
  const [sessionId, setSessionId] = useState(null)
  // 換活動時回到「全部場次」
  useEffect(() => { setSessionId(null) }, [data?.event?.event_id])

  const safeData = useMemo(() => (data && mode === 'public' ? { ...data, cross_class: null } : data), [data, mode])
  const s = useMemo(() => (safeData ? summarizeDashboard(safeData, { sessionId }) : null), [safeData, sessionId])
  if (!s) return null

  const multi = !!data.event?.multi_session && (data.sessions || []).length > 0
  const empty = s.total === 0
  const compareName = data.compare?.name || ''

  return (
    <div className="space-y-4">
      {multi && <SessionSwitcher sessions={data.sessions} value={sessionId} onChange={setSessionId} />}

      <SummaryCards s={s} />

      <Section title="累計報名趨勢">
        {empty ? <Empty /> : (
          <CumulativeChart timeline={s.timeline} compare={s.compare} target={s.target} compareName={compareName} />
        )}
      </Section>

      <Section title="每日新增報名">
        {empty ? <Empty /> : <DailyNewChart dailyNew={s.dailyNew} />}
      </Section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="報名者組成">
          {empty ? <Empty /> : <CompositionDonut composition={s.composition} />}
        </Section>
        <Section title="各班參與率">
          {empty ? <Empty /> : <ClassRateBars classTable={s.classTable} />}
        </Section>
      </div>

      <Section title="各班參與表">
        <ClassTable classTable={s.classTable} mode={mode} hasIdentity={!!data.event?.has_identity_field} />
      </Section>
    </div>
  )
}
