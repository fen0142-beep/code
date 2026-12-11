// 職責：活動清單「已封存」分頁：列出已封存活動（名稱、日期、封存時間、是否已清除），可取消封存。
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { unarchiveEvent } from '../../lib/supabase'
import CopyEventModal from './CopyEventModal'
import { formatTaipeiDate, retentionExpiryDate, retentionDescription } from '../../lib/eventRetention'

function dateRange(ev) {
  if (!ev.date_start) return '（未設定日期）'
  const s = ev.date_start.replace(/-/g, '/')
  if (!ev.date_end || ev.date_end === ev.date_start) return s
  return `${s} ～ ${ev.date_end.replace(/-/g, '/')}`
}

export default function ArchivedEventsList({ events, onChanged }) {
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [copySource, setCopySource] = useState(null)

  const sorted = events
    .slice()
    .sort((a, b) => (b.archived_at || '').localeCompare(a.archived_at || ''))

  async function handleUnarchive(ev) {
    setBusyId(ev.event_id)
    setError('')
    const { success, error: err } = await unarchiveEvent(ev.event_id)
    setBusyId(null)
    if (!success) { setError(`取消封存失敗：${err}`); return }
    onChanged?.()
  }

  return (
    <div className="space-y-3 mt-4">
      {copySource && (
        <CopyEventModal sourceEvent={copySource} showArchiveOption={false} onClose={() => setCopySource(null)} />
      )}
      <p className="text-xs text-gray-500">
        封存的活動不會出現在其他分頁與報名頁，資料都保留。報名個資依保存期限（{retentionDescription()}）自動清除，只保留統計。
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {sorted.length === 0 ? (
        <p className="text-center text-sm text-gray-400 py-12">目前沒有封存的活動</p>
      ) : sorted.map(ev => {
        const expiry = retentionExpiryDate(ev)
        return (
          <div key={ev.event_id} className="bg-white rounded-xl border border-gray-200 p-4 flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <Link to={`/admin/events/${ev.event_id}`} className="font-medium text-gray-700 hover:text-amber-700">
                {ev.name}
              </Link>
              <p className="text-xs text-gray-500 mt-0.5">{dateRange(ev)}</p>
              <p className="text-xs text-gray-400 mt-0.5">
                封存於 {formatTaipeiDate(ev.archived_at)}
                {ev.purged_at
                  ? <span className="ml-2 text-gray-500">・報名資料已於 {formatTaipeiDate(ev.purged_at)} 清除</span>
                  : expiry && <span className="ml-2">・預計 {expiry.replace(/-/g, '/')} 清除報名資料</span>}
              </p>
            </div>
            {!ev.is_recurring && (
              <button
                onClick={() => setCopySource(ev)}
                className="shrink-0 text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 bg-white hover:bg-gray-100 transition-colors"
              >
                📋 複製成新活動
              </button>
            )}
            <button
              disabled={busyId === ev.event_id}
              onClick={() => handleUnarchive(ev)}
              className="shrink-0 text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 bg-white hover:bg-gray-100 transition-colors disabled:opacity-50"
            >
              {busyId === ev.event_id ? '處理中…' : '📤 取消封存'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
