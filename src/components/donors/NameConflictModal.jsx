// 匯入撞名處理視窗：同名訪客資料讓師父選合併或各自改名
import { useState } from 'react'

// ── 匯入撞名處理 modal：同一批「訪客型」新增資料裡，有姓名完全相同、被
// uq_event_donors_guest 擋下的人，讓師父決定「是同一人合併」或「不同人各自改名」
export default function NameConflictModal({ conflicts, fields, resolving, result, onClose, onConfirm }) {
  // resolutions[groupIdx] = { mode: 'merge'|'separate', selectedIdx: number|null, names: string[] }
  const [resolutions, setResolutions] = useState(() =>
    conflicts.map(g => ({
      mode: 'merge',
      selectedIdx: 0,
      names: g.rows.map(r => r.name),
    }))
  )

  function setMode(gi, mode) {
    setResolutions(prev => prev.map((r, i) => i === gi
      ? { ...r, mode, selectedIdx: mode === 'merge' ? 0 : null }
      : r
    ))
  }
  function setSelected(gi, idx) {
    setResolutions(prev => prev.map((r, i) => i === gi ? { ...r, selectedIdx: idx } : r))
  }
  function setName(gi, ri, value) {
    setResolutions(prev => prev.map((r, i) =>
      i === gi ? { ...r, names: r.names.map((n, j) => j === ri ? value : n) } : r
    ))
  }

  const allResolved = resolutions.every(r => {
    if (r.mode === 'merge') return r.selectedIdx !== null
    const trimmed = r.names.map(n => n.trim())
    if (trimmed.some(n => !n)) return false
    return new Set(trimmed).size === trimmed.length
  })

  function handleConfirm() {
    const resolvedPayload = []
    conflicts.forEach((g, gi) => {
      const r = resolutions[gi]
      if (r.mode === 'merge') {
        resolvedPayload.push(g.rows[r.selectedIdx])
      } else {
        g.rows.forEach((row, ri) => {
          resolvedPayload.push({ ...row, name: r.names[ri].trim() })
        })
      }
    })
    onConfirm(resolvedPayload)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-xl flex flex-col max-h-[92vh]">
        <div className="px-5 pt-5 pb-3 border-b">
          <h3 className="text-lg font-bold text-gray-800">⚠️ 有 {conflicts.length} 個姓名重複，請確認</h3>
          <p className="text-xs text-gray-500 mt-1">
            這幾個姓名在這批匯入資料裡出現不只一次，系統不確定是同一人填了多筆（例如多天法會分開登記），
            還是剛好兩個不同人同名，請逐一確認。其餘沒有撞名的資料已經正常匯入。
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-4">
          {conflicts.map((g, gi) => {
            const r = resolutions[gi]
            return (
              <div key={g.name + gi} className="border rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3 flex-wrap">
                  <span className="font-semibold text-amber-900">「{g.name}」出現 {g.rows.length} 次</span>
                  <div className="flex gap-3 text-xs">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input type="radio" checked={r.mode === 'merge'} onChange={() => setMode(gi, 'merge')} />
                      是同一人，合併成一筆
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input type="radio" checked={r.mode === 'separate'} onChange={() => setMode(gi, 'separate')} />
                      不同人，各自保留並改名
                    </label>
                  </div>
                </div>
                <div className="divide-y">
                  {g.rows.map((row, ri) => (
                    <div key={ri} className="px-4 py-2.5 flex items-start gap-3">
                      {r.mode === 'merge' ? (
                        <input
                          type="radio"
                          className="mt-1"
                          checked={r.selectedIdx === ri}
                          onChange={() => setSelected(gi, ri)}
                        />
                      ) : (
                        <input
                          value={r.names[ri]}
                          onChange={e => setName(gi, ri, e.target.value)}
                          placeholder="輸入不重複的姓名"
                          className="text-sm border border-gray-300 rounded px-2 py-1 w-32 shrink-0"
                        />
                      )}
                      <div className="text-xs text-gray-600 flex-1 flex flex-wrap gap-x-4 gap-y-0.5">
                        {fields.map(f => (
                          <span key={f.field_key}>
                            {f.field_label}：{row.answers?.[f.field_key] || '—'}
                          </span>
                        ))}
                        {fields.every(f => !row.answers?.[f.field_key]) && (
                          <span className="text-gray-300">（無其他資料）</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        {result && result.errors?.length > 0 && (
          <div className="px-5 py-3 bg-red-50 border-t border-red-200">
            <p className="text-sm text-red-700 font-semibold mb-1">❌ 處理過程有 {result.errors.length} 筆失敗：</p>
            <ul className="text-xs text-red-600 space-y-1 max-h-32 overflow-y-auto">
              {result.errors.map((e, i) => (
                <li key={i}>{e.row?.name ?? '(無名)'}：{e.message}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="px-5 py-3 border-t flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
          >稍後再處理</button>
          <button
            disabled={resolving || !allResolved}
            onClick={handleConfirm}
            className="px-5 py-2 text-sm bg-purple-600 hover:bg-purple-700 text-white rounded-lg disabled:opacity-50"
          >
            {resolving ? '處理中…' : '確認送出'}
          </button>
        </div>
      </div>
    </div>
  )
}
