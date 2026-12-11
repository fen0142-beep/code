import { getName, getClasses } from '../lib/carrangeHelpers'
import { preceptBadgeProps } from '../lib/registrationHelpers'
import MoveToButton from './carrange/MoveToButton'
import CarChangeTag from './carrange/CarChangeTag'

export default function PersonRow({ reg, carIdx, cars, smallGroups, onMove, onToggleLeader, guestInfo, seq, dates, onMoveToBucket, bucketInfo }) {
  const name     = getName(reg)
  const cls      = getClasses(reg).map(c => [c.class_name, c.group_name].filter(Boolean).join(' ')).join('／')
  const isLeader = carIdx >= 0 && (cars[carIdx]?.leaders.includes(reg.registration_id) ?? false)
  const isGuest  = !reg.student_id
  const preceptBadges = preceptBadgeProps(reg)

  return (
    <div className={`flex items-center gap-2 px-4 py-2 text-sm ${isGuest ? 'bg-blue-50 hover:bg-blue-100' : 'hover:bg-amber-50'}`}>
      {seq != null && (
        <span className="shrink-0 inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-full bg-gray-100 text-gray-500 text-xs font-mono tabular-nums">
          {seq}
        </span>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-medium truncate">{name}</span>
          {preceptBadges.map((b, i) => (
            <span key={i} className={b.className} title={b.title}>
              {b.children}
            </span>
          ))}
          {isGuest && (
            <span className="text-xs text-blue-500 bg-blue-100 rounded px-1 shrink-0">訪客</span>
          )}
          <CarChangeTag regId={reg.registration_id} />
          {/* 訪客備註配對狀態 */}
          {isGuest && guestInfo?.matchedName && (
            <span className="text-xs text-green-600 bg-green-50 border border-green-200 rounded px-1.5 shrink-0">
              親友：{guestInfo.matchedName}
            </span>
          )}
          {isGuest && !guestInfo?.matchedName && guestInfo?.note && (
            <span className="text-xs text-orange-600 bg-orange-50 border border-orange-200 rounded px-1.5 shrink-0" title={guestInfo.note}>
              ⚠️ 備註：{guestInfo.note.slice(0, 10)}{guestInfo.note.length > 10 ? '…' : ''}
            </span>
          )}
          {isGuest && !guestInfo?.matchedName && !guestInfo?.note && (
            <span className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-1.5 shrink-0">
              ❗ 未填親友
            </span>
          )}
        </div>
        {cls && <div className="text-xs text-gray-400 mt-0.5">{cls}</div>}
      </div>
      {carIdx >= 0 && (
        <label className="flex items-center gap-1 text-xs text-gray-500 cursor-pointer shrink-0 select-none">
          <input
            type="checkbox"
            checked={isLeader}
            onChange={() => onToggleLeader(carIdx, reg.registration_id)}
            className="accent-amber-600"
          />
          領隊
        </label>
      )}
      <select
        value={carIdx >= 0 ? String(carIdx) : ''}
        onChange={e => {
          const v = e.target.value
          if (v === '') onMove(reg.registration_id, -1)
          else if (v.startsWith('small:')) onMove(reg.registration_id, v)
          else onMove(reg.registration_id, Number(v))
        }}
        className="text-xs border rounded px-1.5 py-0.5 bg-white shrink-0 focus:outline-none focus:ring-1 focus:ring-amber-400"
      >
        <option value="">未分配</option>
        {cars.map((c, i) => (
          <option key={c.tempId} value={String(i)}>{c.car_name}</option>
        ))}
        {/* 訪客在未分配時，額外顯示小車選項 */}
        {isGuest && carIdx < 0 && (smallGroups ?? []).length > 0 && (
          <>
            <option disabled>──小車──</option>
            {(smallGroups ?? []).map((g, gi) => (
              <option key={g.key} value={`small:${g.key}`}>
                小車 {gi + 1}・{g.driverName}
              </option>
            ))}
          </>
        )}
      </select>
      {dates && dates.length > 0 && onMoveToBucket && (
        <MoveToButton
          dates={dates}
          onMove={target => onMoveToBucket(reg.registration_id, target)}
          isStale={bucketInfo?.isStale}
        />
      )}
    </div>
  )
}
