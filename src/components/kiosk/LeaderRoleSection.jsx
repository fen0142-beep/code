// 職責：刷卡頁「我負責的班級」裡的一個職務（受控元件：展開與否由 LeaderClassPanel 統一管理）。
// collapsible=false（只有 1 個職務）：直接顯示標題與活動卡，不加框。
// collapsible=true：收合時是白底摘要列（標題＋每場活動一行摘要）；展開時改成深藍外框（LeaderRoleExpanded），
//   展開當下把標題列捲到畫面上方附近（前一個職務收起時版面會往上縮）。
// 摘要文字來自 leaderView.js 的 roleSummaryLines；刷卡頁會載入這個檔，不可 import chart.js 或 components/dashboard/。
import { useEffect, useRef } from 'react'
import LeaderRoleExpanded, { EventCards } from './LeaderRoleExpanded'
import { roleSummaryLines } from '../../lib/dashboard/leaderView'

/**
 * open：是否展開；onToggle：點標題列／收起按鈕（Panel 切換展開並重設閒置計時）；
 * onActivity：活動卡內展開名單時重設閒置計時
 */
export default function LeaderRoleSection({ role, collapsible = false, open = false, onToggle, onActivity }) {
  const boxRef = useRef(null)
  const wasOpen = useRef(open)

  useEffect(() => {
    if (open && !wasOpen.current) {
      try { boxRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) } catch { /* 舊瀏覽器略過 */ }
    }
    wasOpen.current = open
  }, [open])

  if (!collapsible) {
    return (
      <div className="space-y-3">
        <p className="text-kiosk-base font-semibold text-blue-800">{role.title}</p>
        <EventCards role={role} onActivity={onActivity} />
      </div>
    )
  }

  if (open) return <LeaderRoleExpanded ref={boxRef} role={role} onToggle={onToggle} onActivity={onActivity} />

  const lines = roleSummaryLines(role)
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded="false"
      className="w-full min-h-[56px] text-left bg-white border border-blue-200 rounded-2xl px-4 py-3 active:scale-[0.99]"
    >
      <span className="flex items-center gap-2 text-kiosk-base font-bold text-blue-800">
        <span className="shrink-0 w-6 text-center">▶</span>
        <span className="min-w-0 truncate">{role.title}</span>
      </span>
      <span className="block mt-1 pl-8 space-y-0.5">
        {lines.map(l => (
          <span key={l.key} className="flex items-baseline gap-3 text-kiosk-sm text-gray-600">
            {l.name && <span className="min-w-0 truncate">{l.name}</span>}
            <span className="shrink-0 text-gray-800">{l.text}</span>
          </span>
        ))}
      </span>
    </button>
  )
}
