// 職責：報名者組成甜甜圈圖（在籍學員、親友代報、非在籍學員、訪客）。資料來自 summarizeDashboard().composition。
import { Doughnut } from 'react-chartjs-2'
import './registerCharts'
import { DASHBOARD_COLORS } from '../../../config/dashboard'

const LABELS = ['在籍學員', '親友代報', '非在籍學員', '訪客']

export default function CompositionDonut({ composition }) {
  const c = composition || {}
  const values = [c.member || 0, c.viaHost || 0, c.nonMember || 0, c.guest || 0]
  const data = {
    labels: LABELS.map((l, i) => `${l} ${values[i]} 人`),
    datasets: [{ data: values, backgroundColor: DASHBOARD_COLORS.composition, borderWidth: 1 }],
  }
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '58%',
    plugins: {
      legend: { position: 'bottom', labels: { boxWidth: 16 } },
      tooltip: { callbacks: { label: ctx => `${LABELS[ctx.dataIndex]}：${ctx.parsed} 人` } },
    },
  }
  return (
    <div className="h-64">
      <Doughnut data={data} options={options} />
    </div>
  )
}
