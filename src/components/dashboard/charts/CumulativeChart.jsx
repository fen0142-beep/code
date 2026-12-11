// 職責：累計報名趨勢圖（今年藍線＋淡色填滿、目標紅虛線、去年同期灰虛線；橫軸 MM/DD）。
// 資料全部來自 summarizeDashboard() 的 timeline／compare／target，這裡不另外計算人數。
import { Line } from 'react-chartjs-2'
import './registerCharts'
import { DASHBOARD_COLORS } from '../../../config/dashboard'
import { formatMonthDay } from '../../../lib/dashboard/stats'

export default function CumulativeChart({ timeline, compare, target, compareName }) {
  const points = timeline?.points || []
  const labels = points.map(p => formatMonthDay(p.date))
  const datasets = [{
    label: '今年累計',
    data: points.map(p => p.count),
    borderColor: DASHBOARD_COLORS.thisYear,
    backgroundColor: DASHBOARD_COLORS.thisYearFill,
    fill: true,
    tension: 0.2,
    pointRadius: points.length > 40 ? 0 : 2,
    borderWidth: 2.5,
  }]
  if (target) {
    datasets.push({
      label: `目標 ${target} 人`,
      data: points.map(() => target),
      borderColor: DASHBOARD_COLORS.target,
      borderDash: [6, 5],
      borderWidth: 2,
      pointRadius: 0,
      fill: false,
    })
  }
  if (compare && compare.length) {
    datasets.push({
      label: compareName ? `去年同期（${compareName}）` : '去年同期',
      data: compare.map(c => c.count),
      borderColor: DASHBOARD_COLORS.compare,
      borderDash: [4, 4],
      borderWidth: 2,
      pointRadius: 0,
      fill: false,
      isCompare: true,
    })
  }

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
      y: { beginAtZero: true, ticks: { precision: 0 } },
    },
    plugins: {
      legend: { position: 'bottom', labels: { boxWidth: 18 } },
      tooltip: {
        callbacks: {
          label: ctx => {
            if (ctx.dataset.isCompare) {
              const c = compare[ctx.dataIndex]
              return c ? `去年 ${formatMonthDay(c.compareDate)}：${c.count} 人` : ''
            }
            if (ctx.datasetIndex === 0) return `今年：${ctx.parsed.y} 人`
            return `${ctx.dataset.label}`
          },
        },
      },
    },
  }

  return (
    <div>
      <div className="h-64 sm:h-72">
        <Line data={{ labels, datasets }} options={options} />
      </div>
      {timeline?.hasUnmatched && (
        <p className="text-sm text-gray-500 mt-2">※ 早期紀錄可能略有誤差</p>
      )}
    </div>
  )
}
