// 職責：活動基本資料頁最下方的「封存活動／取消封存／永久刪除」區塊。
// 封存＝清單與報名頁隱藏、資料全部保留；永久刪除只在活動沒有任何報名時才出現。
import { useState } from 'react'
import { archiveEvent, unarchiveEvent } from '../../lib/supabase'
import { retentionDescription } from '../../lib/eventRetention'

export default function EventArchiveSection({
  event, setEvent, setForm, setSaveMsg, registrationCount, deleting, handleDeleteEvent,
}) {
  const [busy, setBusy] = useState(false)
  const archived = !!event?.archived_at

  function flash(msg) {
    setSaveMsg(msg)
    setTimeout(() => setSaveMsg(''), 3000)
  }

  async function handleArchive() {
    if (!window.confirm(`確定要封存「${event.name}」嗎？\n\n封存後會從活動清單與報名頁隱藏，資料都保留，之後可在活動清單「已封存」分頁取消封存。`)) return
    setBusy(true)
    const { success, error } = await archiveEvent(event.event_id)
    setBusy(false)
    if (!success) { flash(`❌ 封存失敗：${error}`); return }
    setEvent(ev => ({
      ...ev,
      archived_prev_status: ev.status,
      status: 'closed',
      archived_at: new Date().toISOString(),
    }))
    setForm(f => ({ ...f, status: 'closed' }))
    flash('📦 已封存')
  }

  async function handleUnarchive() {
    setBusy(true)
    const { success, error } = await unarchiveEvent(event.event_id)
    setBusy(false)
    if (!success) { flash(`❌ 取消封存失敗：${error}`); return }
    const restored = event.archived_prev_status || 'closed'
    setEvent(ev => ({ ...ev, status: restored, archived_at: null, archived_prev_status: null }))
    setForm(f => ({ ...f, status: restored }))
    flash('📤 已取消封存')
  }

  return (
    <div className="mt-8 space-y-3">
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 flex items-start gap-3">
        <div className="flex-1 text-xs text-gray-500">
          {archived ? (
            <>
              <p className="font-medium text-gray-600">📦 此活動已封存</p>
              <p className="mt-0.5">
                已從活動清單與報名頁隱藏，資料都保留。取消封存後，活動狀態會還原成封存前的設定。
              </p>
            </>
          ) : (
            <>
              <p className="font-medium text-gray-600">封存活動</p>
              <p className="mt-0.5">
                封存後從清單與報名頁隱藏，資料都保留，可在活動清單「已封存」分頁取消封存。
                報名個資會依保存期限自動清除（{retentionDescription()}），只保留統計。
              </p>
            </>
          )}
        </div>
        <button
          disabled={busy}
          onClick={archived ? handleUnarchive : handleArchive}
          className="shrink-0 text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 bg-white hover:bg-gray-100 transition-colors disabled:opacity-50"
        >
          {busy ? '處理中…' : archived ? '📤 取消封存' : '📦 封存活動'}
        </button>
      </div>

      {registrationCount === 0 && (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 flex items-start gap-3">
          <div className="flex-1 text-xs text-gray-500">
            <p className="font-medium text-gray-600">永久刪除</p>
            <p className="mt-0.5">此活動沒有任何報名，可以永久刪除活動設定與報名欄位，無法復原。</p>
          </div>
          <button
            disabled={deleting}
            onClick={handleDeleteEvent}
            className="shrink-0 text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-300 text-gray-500 bg-white hover:bg-gray-100 hover:text-red-600 hover:border-red-300 transition-colors disabled:opacity-50"
          >
            {deleting ? '刪除中…' : '🗑 永久刪除'}
          </button>
        </div>
      )}
    </div>
  )
}
