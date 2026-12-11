// 職責：多場次活動的「全部／各場次」切換（標日期＋星期）。只有多場次才顯示。
import { formatMonthDay, weekdayZh } from '../../lib/dashboard/stats'

export function sessionLabel(s) {
  const date = s.date ? `${formatMonthDay(s.date)}（${weekdayZh(s.date)}）` : ''
  return `${date} ${s.name || ''}`.trim() || '場次'
}

export default function SessionSwitcher({ sessions, value, onChange }) {
  if (!sessions || sessions.length < 1) return null
  const btn = active =>
    `px-3 py-1.5 rounded-lg text-sm border transition-colors ${
      active ? 'bg-amber-600 border-amber-600 text-white' : 'bg-white border-gray-300 text-gray-700 hover:bg-amber-50'
    }`
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn(!value)} onClick={() => onChange(null)}>全部場次</button>
      {sessions.map(s => (
        <button key={s.session_id} type="button" className={btn(value === s.session_id)} onClick={() => onChange(s.session_id)}>
          {sessionLabel(s)}
        </button>
      ))}
    </div>
  )
}
