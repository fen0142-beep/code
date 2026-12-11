// 職責：刷卡頁「我負責的班級」的進度條（一般 div，不用圖表工具包）。
// 寬度上限 100%，文字照實顯示（親友算代報者組上，參與率可能超過 100%）；在籍為 0 時不顯示百分比。
import { barWidth, percentText } from '../../lib/dashboard/leaderView'

export default function LeaderProgressBar({ label, registered, roster, rate, lagging = false, big = false }) {
  const pct = percentText(rate)
  const color = lagging ? 'bg-yellow-400' : 'bg-blue-500'
  return (
    <div>
      <div className={`flex items-baseline justify-between gap-2 ${big ? 'text-kiosk-base' : 'text-kiosk-sm'}`}>
        <span className={`min-w-0 truncate ${lagging ? 'text-yellow-700 font-semibold' : 'text-gray-700'}`}>
          {label}{lagging && '（落後）'}
        </span>
        <span className="shrink-0 text-gray-800 font-semibold">
          {registered}／{roster}{pct && <span className="ml-1.5 text-gray-500 font-normal">{pct}</span>}
        </span>
      </div>
      <div className={`w-full bg-gray-200 rounded-full overflow-hidden ${big ? 'h-5 mt-1.5' : 'h-3 mt-1'}`}>
        <div className={`${color} h-full rounded-full`} style={{ width: `${barWidth(rate)}%` }} />
      </div>
    </div>
  )
}
