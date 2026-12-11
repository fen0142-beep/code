// 發送功德主通知視窗（勾選已綁定 LINE 的功德主後發送；previewText 有傳時在名單上方顯示訊息預覽）

// ── 發送功德主通知 modal（法會前先發一次，全發＋可勾掉不想發的人）──
export default function SendNotifyModal({ loading, candidates, checked, onToggle, sending, sendResult, onClose, onConfirm, previewText }) {
  const checkedCount = candidates.filter(c => checked.has(c.donor_id)).length

  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl flex flex-col max-h-[92vh]">
        <div className="px-5 pt-5 pb-3 border-b flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-800">📨 發送功德主通知</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl leading-none">×</button>
        </div>

        {!sendResult ? (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-3">
              {loading ? (
                <p className="text-center text-gray-400 py-8 text-sm">載入中…</p>
              ) : candidates.length === 0 ? (
                <p className="text-center text-gray-400 py-8 text-sm">目前沒有已綁定 LINE 的功德主，無法發送</p>
              ) : (
                <>
                  {previewText !== undefined && (
                    <div className="mb-3">
                      <p className="text-xs font-semibold text-gray-600 mb-1">訊息預覽（以第一位勾選者為例）</p>
                      {checkedCount > 0 && previewText ? (
                        <div className="text-sm text-gray-800 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 whitespace-pre-wrap max-h-56 overflow-y-auto">{previewText}</div>
                      ) : (
                        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">請至少勾選一位</p>
                      )}
                    </div>
                  )}
                  <p className="text-xs text-gray-500 mb-2">已勾選 {checkedCount} / {candidates.length} 位（僅列出已綁定 LINE 的功德主）</p>
                  <ul className="space-y-1">
                    {candidates.map(c => (
                      <li key={c.donor_id}>
                        <label className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 rounded px-2 py-1.5">
                          <input
                            type="checkbox"
                            checked={checked.has(c.donor_id)}
                            onChange={() => onToggle(c.donor_id)}
                            className="w-4 h-4 accent-orange-600 flex-shrink-0"
                          />
                          <span className="text-sm text-gray-700">{c.name}</span>
                          {c.carName && <span className="text-xs text-emerald-600 ml-1">🚌 {c.carName}</span>}
                        </label>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="px-5 py-3 border-t flex justify-end gap-3">
              <button onClick={onClose} className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">取消</button>
              <button
                onClick={onConfirm}
                disabled={sending || checkedCount === 0}
                className="px-5 py-2 text-sm bg-orange-600 hover:bg-orange-700 text-white rounded-lg disabled:opacity-50"
              >
                {sending ? '發送中…' : `發送（${checkedCount} 位）`}
              </button>
            </div>
          </>
        ) : (
          <div className="px-5 py-4">
            {!sendResult.success ? (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">❌ 發送失敗：{sendResult.error}</p>
            ) : (() => {
              const results = sendResult.results || []
              const sentCount = results.filter(r => r.sent).length
              const skippedCount = results.filter(r => r.skipped).length
              const failedCount = results.filter(r => r.failed).length
              const failedNames = results.filter(r => r.failed).map(r => r.name)
              return (
                <div>
                  <p className="text-sm text-gray-700">
                    ✅ 成功 {sentCount} 位　⬜ 未綁定跳過 {skippedCount} 位
                    {failedCount > 0 && <span className="text-red-600">　❌ 失敗 {failedCount} 位</span>}
                  </p>
                  {failedNames.length > 0 && (
                    <p className="text-sm text-red-600 mt-2">失敗名單：{failedNames.join('、')}</p>
                  )}
                </div>
              )
            })()}
            <div className="mt-4 flex justify-end">
              <button onClick={onClose} className="px-5 py-2 text-sm bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg">關閉</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
