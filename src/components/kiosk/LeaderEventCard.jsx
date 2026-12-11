// 職責：刷卡頁「我負責的班級」每場活動一張卡（故事 B）。
// 數字全部來自 buildLeaderCard（src/lib/dashboard/leader.js），這裡只負責顯示。
// 名單只有遮名（masked_name，資料庫已遮），平常收起，點開才看。
import { useState } from 'react'
import LeaderProgressBar from './LeaderProgressBar'
import { deadlineText } from '../../lib/dashboard/leaderView'

function NameList({ groups }) {
  return (
    <div className="mt-2 space-y-2">
      {groups.map(g => (
        <div key={g.key}>
          <p className="text-kiosk-sm text-gray-500">{g.title}（{g.names.length} 人）</p>
          <p className="text-kiosk-sm text-gray-800 leading-relaxed">
            {g.names.length ? g.names.join('、') : '尚無'}
          </p>
        </div>
      ))}
    </div>
  )
}

export default function LeaderEventCard({ card, isClassLeader, onToggle }) {
  const [open, setOpen] = useState(false)
  const dl = deadlineText(card.deadline)
  const multi = card.sessions.length > 0

  const nameGroups = multi
    ? card.namesBySession.map(s => ({ key: s.sessionId, title: s.label, names: s.names }))
    : card.namesByGroup.map(g => ({ key: g.groupName || '_', title: g.groupName || '其他', names: g.names }))

  function toggle() {
    setOpen(o => !o)
    onToggle?.()
  }

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-kiosk-base font-bold text-gray-800 min-w-0">{card.name}</p>
        {dl && (
          <span className={`text-kiosk-sm shrink-0 ${card.deadline.closed ? 'text-gray-500' : 'text-amber-700'}`}>{dl}</span>
        )}
      </div>

      <div>
        <LeaderProgressBar big label="已報名" registered={card.registered} roster={card.roster} rate={card.rate} />
        <p className="text-kiosk-sm text-gray-500 mt-1">取消未再報名 {card.netCancelCount} 人</p>
      </div>

      {multi && (
        <div className="space-y-2">
          <p className="text-kiosk-sm text-gray-500">各場次</p>
          {card.sessions.map(s => (
            <LeaderProgressBar key={s.sessionId} label={s.label} registered={s.registered} roster={s.roster} rate={s.rate} />
          ))}
        </div>
      )}

      {isClassLeader && card.groups.length > 0 && (
        <div className="space-y-2">
          <p className="text-kiosk-sm text-gray-500">各組進度</p>
          {card.groups.map(g => (
            <LeaderProgressBar key={g.groupName} label={g.groupName} registered={g.registered} roster={g.roster} rate={g.rate} lagging={g.lagging} />
          ))}
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={toggle}
          className="w-full py-2.5 border border-blue-300 text-blue-700 rounded-xl text-kiosk-sm font-medium active:scale-[0.98]"
        >
          {open ? '收起名單' : `看已報名名單（${card.registered} 人）`}
        </button>
        {open && <NameList groups={nameGroups} />}
      </div>
    </div>
  )
}
