// 排車頁頁首黃色提醒：上次存檔後，有 N 人報名內容改了、M 人取消（目前檢視的方向＋日期＋時段）
// 「全部已確認」只標記 registration_changes.car_acked_at，不觸發儲存、不改車輛
import { useState } from 'react'

const KIND_LABEL = { large: '大車', small: '小車' }

export default function CarChangeBanner({ alerts, onAck }) {
  const [busy, setBusy] = useState(false)
  const modified = Object.values(alerts?.byReg ?? {})
  const cancelled = alerts?.cancelled ?? []
  if (modified.length === 0 && cancelled.length === 0) return null

  async function handleAckAll() {
    const msg = `確定把目前這個分頁的 ${modified.length + cancelled.length} 筆提醒全部標記為「已確認」？\n（只會消除提醒，不會移動任何人、不會儲存排車）`
    if (!window.confirm(msg)) return
    setBusy(true)
    await onAck([...modified, ...cancelled].flatMap(x => x.changeIds))
    setBusy(false)
  }

  return (
    <div className="bg-yellow-50 border border-yellow-300 rounded-xl px-4 py-3 text-sm text-yellow-900 space-y-1.5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="font-medium">
          ⚠️ 上次存檔後，
          {modified.length > 0 && `有 ${modified.length} 人報名內容改了`}
          {modified.length > 0 && cancelled.length > 0 && '、'}
          {cancelled.length > 0 && `${cancelled.length} 人取消`}
          <span className="font-normal text-yellow-700">{modified.length > 0 ? '（名字旁有黃色標籤；請確認後手動調整，系統不會自動移車）' : '（取消者已自動從車上移出，請確認車上人數）'}</span>
        </p>
        <button
          type="button"
          onClick={handleAckAll}
          disabled={busy}
          className="px-3 py-1 text-xs border border-yellow-400 bg-white rounded-lg hover:bg-yellow-100 disabled:opacity-50 shrink-0"
        >
          全部已確認
        </button>
      </div>
      {cancelled.length > 0 && (
        <ul className="text-xs text-yellow-800 list-disc pl-5">
          {cancelled.map(c => (
            <li key={c.changeIds[0]}>排車後取消：{c.name}（原搭{KIND_LABEL[c.kind]}，已自動從車上移出）</li>
          ))}
        </ul>
      )}
    </div>
  )
}
