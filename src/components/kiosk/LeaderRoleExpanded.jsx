// 職責：刷卡頁「我負責的班級」多職務時，展開中的那個職務：整塊深藍外框，
// 上方深藍標題列（點了收起）、框內淡藍底放活動卡、最下方「▲ 收起 班名」按鈕。
// 另外匯出 EventCards（不收合模式也共用）。刷卡頁會載入這個檔，不可 import chart.js 或 components/dashboard/。
import { forwardRef } from 'react'
import LeaderEventCard from './LeaderEventCard'
import { collapseLabel } from '../../lib/dashboard/leaderView'

/** 某職務底下的活動卡清單；onActivity：展開名單時重設閒置計時 */
export function EventCards({ role, onActivity }) {
  if (role.cards.length === 0) {
    return <p className="text-kiosk-sm text-gray-500">目前沒有進行中的活動</p>
  }
  return role.cards.map((card, i) => (
    <LeaderEventCard key={card.eventId || i} card={card} isClassLeader={role.isClassLeader} onToggle={onActivity} />
  ))
}

const LeaderRoleExpanded = forwardRef(function LeaderRoleExpanded({ role, onToggle, onActivity }, ref) {
  return (
    <div ref={ref} className="my-2 border-2 border-blue-700 rounded-2xl overflow-hidden scroll-mt-4">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded="true"
        className="w-full min-h-[56px] text-left bg-blue-700 text-white px-4 py-3 active:bg-blue-800"
      >
        <span className="flex items-center gap-2 text-kiosk-base font-bold">
          <span className="shrink-0 w-6 text-center">▼</span>
          <span className="min-w-0 truncate">{role.title}</span>
        </span>
      </button>
      <div className="bg-blue-50 p-3 space-y-3">
        <EventCards role={role} onActivity={onActivity} />
        <button
          type="button"
          onClick={onToggle}
          className="w-full min-h-[56px] bg-white border border-blue-300 text-blue-700 rounded-xl text-kiosk-base font-semibold active:scale-[0.99]"
        >
          {collapseLabel(role)}
        </button>
      </div>
    </div>
  )
})

export default LeaderRoleExpanded
