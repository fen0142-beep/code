// 職責：統一註冊綜合看板用到的 chart.js 元件（只註冊用得到的，不用 'chart.js/auto'）。
// 只有 src/components/dashboard/ 底下的檔案可以 import chart.js／react-chartjs-2，
// 讓圖表工具包只在看板頁下載（報名頁、刷卡頁不會載入）。
import {
  Chart as ChartJS,
  CategoryScale, LinearScale,
  PointElement, LineElement, BarElement, ArcElement,
  Filler, Tooltip, Legend,
} from 'chart.js'

ChartJS.register(
  CategoryScale, LinearScale,
  PointElement, LineElement, BarElement, ArcElement,
  Filler, Tooltip, Legend,
)

// 看板文字大小（年長者看得清楚）
ChartJS.defaults.font.size = 14
ChartJS.defaults.font.family = "system-ui, -apple-system, 'Noto Sans TC', 'Microsoft JhengHei', sans-serif"

export default ChartJS
