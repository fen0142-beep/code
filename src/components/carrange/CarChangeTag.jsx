// 排車後異動：個人黃色標籤＋「已確認」小按鈕
// 由排車頁用 CarChangeAlertsContext.Provider 提供 { alerts, ack }，各清單只要在姓名旁放 <CarChangeTag regId=... />
// 與 MoveToButton 的「⚠️ 可能異動，請確認」（其他日期 override 的 isStale）是兩件事，各自顯示。
import { createContext, useContext, useState } from 'react'
import { describeDiffs, formatAnswerValue } from '../../lib/carChangeAlerts'

export const CarChangeAlertsContext = createContext(null)

export default function CarChangeTag({ regId }) {
  const ctx = useContext(CarChangeAlertsContext)
  const [busy, setBusy] = useState(false)
  const info = ctx?.alerts?.byReg?.[regId]
  if (!info) return null
  const title = info.diffs.map(d => `${d.label}：${formatAnswerValue(d.from)} → ${formatAnswerValue(d.to)}`).join('\n')
  return (
    <span className="inline-flex items-center gap-1 text-xs text-yellow-800 bg-yellow-100 border border-yellow-300 rounded px-1.5 shrink-0" title={title}>
      排車後異動：{describeDiffs(info.diffs)}
      <button
        type="button"
        disabled={busy}
        onClick={async () => { setBusy(true); await ctx.ack(info.changeIds); setBusy(false) }}
        className="ml-1 px-1 rounded border border-yellow-400 bg-white text-yellow-800 hover:bg-yellow-50 disabled:opacity-50"
      >
        已確認
      </button>
    </span>
  )
}
