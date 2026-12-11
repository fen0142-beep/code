// 職責：「複製成新年度活動」小視窗：輸入新名稱與日期 → copyEventAsNew →（可選）封存舊活動 → 導向新活動。
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { copyEventAsNew, archiveEvent } from '../../lib/supabase'
import { suggestNextYearName, suggestNextYearDates } from '../../lib/eventCopyHelpers'
import { taipeiDateString, eventEndDate } from '../../lib/eventRetention'

export default function CopyEventModal({ sourceEvent, showArchiveOption = true, onClose }) {
  const navigate = useNavigate()
  const nextDates = suggestNextYearDates(sourceEvent.date_start, sourceEvent.date_end)
  const end = eventEndDate(sourceEvent)
  const sourceEnded = !!end && end < taipeiDateString()

  const [name, setName] = useState(suggestNextYearName(sourceEvent.name))
  const [dateStart, setDateStart] = useState(nextDates.date_start || '')
  const [dateEnd, setDateEnd] = useState(nextDates.date_end || '')
  const [archiveOld, setArchiveOld] = useState(showArchiveOption && sourceEnded)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleCreate() {
    if (!name.trim()) { setError('請輸入新活動名稱'); return }
    if (dateStart && dateEnd && dateEnd < dateStart) { setError('結束日期不能早於開始日期'); return }
    setBusy(true)
    setError('')
    const { success, newEventId, droppedRefs, error: err } = await copyEventAsNew(sourceEvent.event_id, {
      name: name.trim(),
      date_start: dateStart || null,
      date_end: dateEnd || null,
    })
    if (!success) { setBusy(false); setError(err); return }

    let archiveError = ''
    if (showArchiveOption && archiveOld && !sourceEvent.archived_at) {
      const res = await archiveEvent(sourceEvent.event_id)
      if (!res.success) archiveError = res.error
    }
    setBusy(false)
    onClose?.()
    navigate(`/admin/events/${newEventId}`, {
      state: { copiedFrom: sourceEvent.name, droppedRefs: droppedRefs || [], archiveError },
    })
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => !busy && onClose?.()}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5" onClick={e => e.stopPropagation()}>
        <p className="font-semibold text-gray-800 mb-1">📋 複製成新年度活動</p>
        <p className="text-xs text-gray-500 mb-4">
          會複製活動設定、介紹與封面、報名欄位、場次（日期跟著平移）、功德主欄位、開放義工帳號設定；不會複製報名名單、排車、坡務、功德主名單。新活動預設為「草稿」，檢查後請到活動設定改成進行中。
        </p>

        <label className="block text-sm text-gray-600 mb-1">新活動名稱</label>
        <input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        <div className="grid grid-cols-2 gap-3 mb-3">
          <div>
            <label className="block text-sm text-gray-600 mb-1">開始日期</label>
            <input type="date" value={dateStart} onChange={e => setDateStart(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400" />
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">結束日期</label>
            <input type="date" value={dateEnd} onChange={e => setDateEnd(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400" />
          </div>
        </div>

        {showArchiveOption && (
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
            <input type="checkbox" checked={archiveOld} onChange={e => setArchiveOld(e.target.checked)}
              className="w-4 h-4 accent-amber-600" />
            複製完成後把舊活動封存
          </label>
        )}

        {error && <p className="text-sm text-red-600 mt-3">{error}</p>}

        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} disabled={busy}
            className="text-sm px-4 py-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50">
            取消
          </button>
          <button onClick={handleCreate} disabled={busy}
            className="bg-amber-700 hover:bg-amber-800 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50">
            {busy ? '建立中…' : '建立'}
          </button>
        </div>
      </div>
    </div>
  )
}
