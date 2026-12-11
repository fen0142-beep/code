// 職責：看板上方一排數字卡（報名／目標、本週新增、義工／應有、照目前速度預估）。
// 數字全部來自 summarizeDashboard() 的結果 s，這裡只負責顯示，不另外計算。
import ProgressRing from './charts/ProgressRing'
import { DASHBOARD_COLORS } from '../../config/dashboard'

function Card({ title, children }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 shadow-sm min-w-0">
      <p className="text-sm text-gray-500 mb-1">{title}</p>
      {children}
    </div>
  )
}

function TargetCard({ s }) {
  if (!s.target) {
    return (
      <Card title="報名人數">
        <p className="text-3xl font-bold text-gray-800">{s.total}<span className="text-base font-normal ml-1">人</span></p>
        <p className="text-sm text-gray-400 mt-1">未設定目標</p>
      </Card>
    )
  }
  return (
    <Card title="報名／目標">
      <div className="flex items-center gap-3">
        <ProgressRing percent={(s.total / s.target) * 100} />
        <div className="min-w-0">
          <p className="text-2xl font-bold text-gray-800">{s.total}<span className="text-base font-normal text-gray-500">／{s.target}</span></p>
          <p className="text-sm text-gray-600">{s.remaining > 0 ? `還差 ${s.remaining} 人` : '已達成目標'}</p>
        </div>
      </div>
    </Card>
  )
}

function WeeklyCard({ weekly }) {
  const { thisWeek, diff } = weekly
  const cmp = diff > 0 ? `比上週多 ${diff} 人` : diff < 0 ? `比上週少 ${-diff} 人` : '與上週相同'
  return (
    <Card title="本週新增（近 7 天）">
      <p className="text-3xl font-bold text-gray-800">{thisWeek}<span className="text-base font-normal ml-1">人</span></p>
      <p className={`text-sm mt-1 ${diff < 0 ? 'text-red-600' : diff > 0 ? 'text-green-700' : 'text-gray-500'}`}>{cmp}</p>
    </Card>
  )
}

function VolunteerCard({ v }) {
  if (v.reason === 'no_identity') {
    return (
      <Card title="義工">
        <p className="text-3xl font-bold text-gray-300">—</p>
        <p className="text-sm text-gray-500 mt-1">活動沒有「身分別」欄位，無法計算義工</p>
      </Card>
    )
  }
  if (v.reason === 'no_ratio') {
    return (
      <Card title="義工">
        <p className="text-3xl font-bold text-gray-800">{v.volunteers}<span className="text-base font-normal ml-1">位</span></p>
        <p className="text-sm text-gray-500 mt-1">未設定義工配比</p>
      </Card>
    )
  }
  const pct = v.required > 0 ? Math.min(100, (v.volunteers / v.required) * 100) : 100
  const short = v.shortage > 0
  return (
    <Card title="義工／應有">
      <p className="text-2xl font-bold text-gray-800">{v.volunteers}<span className="text-base font-normal text-gray-500">／{v.required}</span></p>
      <div className="h-2.5 rounded-full mt-2" style={{ background: DASHBOARD_COLORS.ringTrack }}>
        <div className="h-2.5 rounded-full" style={{ width: `${pct}%`, background: short ? DASHBOARD_COLORS.volunteerShort : DASHBOARD_COLORS.volunteerOk }} />
      </div>
      <p className={`text-sm mt-1 ${short ? 'text-yellow-700 font-medium' : 'text-green-700'}`}>
        {short ? `還缺 ${v.shortage} 位` : '義工足夠'}
        <span className="text-gray-400 font-normal">（信眾 {v.ratio} 人配 1 位）</span>
      </p>
    </Card>
  )
}

function ProjectionCard({ s }) {
  const { projection, deadline, cancels } = s
  const parts = []
  if (deadline?.deadline) parts.push(deadline.closed ? '報名已截止' : `距截止 ${deadline.daysLeft} 天`)
  parts.push(`取消 ${cancels.total} 人（近 7 天 ${cancels.last7} 人）`)
  return (
    <Card title="照目前速度預估">
      {projection
        ? <p className="text-3xl font-bold text-gray-800">約 {projection.projected}<span className="text-base font-normal ml-1">人</span></p>
        : <p className="text-base text-gray-400 py-1.5">暫不預估</p>}
      <p className="text-sm text-gray-600 mt-1">{parts.join('・')}</p>
    </Card>
  )
}

export default function SummaryCards({ s }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <TargetCard s={s} />
      <WeeklyCard weekly={s.weekly} />
      <VolunteerCard v={s.volunteer} />
      <ProjectionCard s={s} />
    </div>
  )
}
