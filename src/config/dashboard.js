// 職責：綜合看板（推動看板、分享看板、刷卡頁幹部區）的判斷門檻設定。
// 分院要調整門檻改這裡就好，計算邏輯在 src/lib/dashboard/。

// 各班參與率低於「全體平均」× 這個比例，看板用紅色標示（0.5 = 低於平均的一半）
export const LOW_RATE_RATIO = 0.5

// 刷卡頁幹部區：某組參與率低於「全班參與率」× 這個比例，該組用黃色標示落後
export const GROUP_LAG_RATIO = 0.7

// 「照目前速度預估」：開放報名滿幾天才顯示預估，同時也是計算平均的天數
export const PROJECTION_MIN_DAYS = 7

// 趨勢圖從最早一筆報名往前推幾天開始畫（讓第一筆報名前面留一小段空白，看得出起點）
export const TIMELINE_LEAD_DAYS = 3

export const DASHBOARD_CONFIG = {
  lowRateRatio: LOW_RATE_RATIO,
  groupLagRatio: GROUP_LAG_RATIO,
  projectionMinDays: PROJECTION_MIN_DAYS,
  timelineLeadDays: TIMELINE_LEAD_DAYS,
}

// 看板圖表顏色（後台推動看板、分享看板共用；只有 src/components/dashboard/ 會用到）
export const DASHBOARD_COLORS = {
  thisYear: '#2563eb',          // 今年累計線（藍）
  thisYearFill: 'rgba(37, 99, 235, 0.12)',
  target: '#dc2626',            // 目標線（紅虛線）
  compare: '#9ca3af',           // 去年同期（灰虛線）
  dailyBar: '#60a5fa',          // 每日新增柱
  rateBar: '#3b82f6',           // 各班參與率（正常）
  low: '#dc2626',               // 偏低（紅）
  volunteerShort: '#eab308',    // 義工不足（黃）
  volunteerOk: '#16a34a',       // 義工足夠（綠）
  ringTrack: '#e5e7eb',         // 圓環／進度條底色
  // 報名者組成四色：在籍學員、親友代報、非在籍學員、訪客
  composition: ['#2563eb', '#f59e0b', '#10b981', '#a855f7'],
}
