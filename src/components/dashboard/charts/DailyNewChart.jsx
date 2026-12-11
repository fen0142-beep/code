// 職責：每日新增報名柱狀圖（橫軸 MM/DD，滑鼠指著顯示日期與人數）。資料來自 summarizeDashboard().dailyNew。
import { Bar } from 'react-chartjs-2'
import './registerCharts'
import { DASHBOARD_COLORS } from '../../../config/dashboard'
import { formatMonthDay } from '../../../lib/dashboard/stats'

export default function DailyNewChart({ dailyNew }) {
  const list = dailyNew || []
  const data = {
    labels: list.map(d => formatMonthDay(d.date)),
    datasets: [{
      label: '每日新增',
      data: list.map(d => d.count),
      backgroundColor: DASHBOARD_COLORS.dailyBar,
      borderRadius: 3,
      maxBarThickness: 28,
    }],
  }
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
      y: { beginAtZero: true, ticks: { precision: 0 } },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: items => items[0]?.label || '',
          label: ctx => `新增 ${ctx.parsed.y} 人`,
        },
      },
    },
  }
  return (
    <div className="h-56">
      <Bar data={data} options={options} />
    </div>
  )
}
