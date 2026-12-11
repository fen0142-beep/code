// 職責：各班參與率橫條圖（由高到低；偏低的班紅色）。
// 資料來自 summarizeDashboard().classTable（已排序、已標 low），這裡不另外計算參與率。
import { Bar } from 'react-chartjs-2'
import './registerCharts'
import { DASHBOARD_COLORS } from '../../../config/dashboard'

export default function ClassRateBars({ classTable }) {
  const list = (classTable?.classes || []).filter(c => c.rate !== null)
  if (!list.length) {
    return <p className="text-sm text-gray-500 py-8 text-center">沒有在籍班級資料</p>
  }
  const data = {
    labels: list.map(c => c.className),
    datasets: [{
      label: '參與率',
      data: list.map(c => Math.round(c.rate * 1000) / 10),
      backgroundColor: list.map(c => (c.low ? DASHBOARD_COLORS.low : DASHBOARD_COLORS.rateBar)),
      borderRadius: 3,
      maxBarThickness: 22,
    }],
  }
  const options = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: { beginAtZero: true, suggestedMax: 100, ticks: { callback: v => `${v}%` } },
      y: { ticks: { autoSkip: false } },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: ctx => {
            const c = list[ctx.dataIndex]
            return `${c.registered}／${c.roster} 人（${ctx.parsed.x}%）${c.low ? '・偏低' : ''}`
          },
        },
      },
    },
  }
  return (
    <div style={{ height: Math.max(180, list.length * 34 + 40) }}>
      <Bar data={data} options={options} />
    </div>
  )
}
