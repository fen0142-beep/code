// 職責：數字卡上的「報名／目標」圓環（一般 SVG，不需要圖表工具包）。
import { DASHBOARD_COLORS } from '../../../config/dashboard'

export default function ProgressRing({ percent = 0, size = 76, stroke = 9 }) {
  const p = Math.max(0, Math.min(100, percent))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" role="img" aria-label={`達成 ${Math.round(percent)}%`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={DASHBOARD_COLORS.ringTrack} strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke={DASHBOARD_COLORS.thisYear} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${(c * p) / 100} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize="17" fontWeight="700" fill="#1f2937">
        {Math.round(percent)}%
      </text>
    </svg>
  )
}
