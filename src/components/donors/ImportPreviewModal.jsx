// 功德主匯入預覽視窗：比對狀態、覆蓋／合併模式、查無報名提示
import { useMemo } from 'react'
import { MATCH_BADGE, checkNoRegistration } from '../../lib/donors/donorImportLogic'

// ── 匯入 preview modal ─────────────────────────────────────
export default function ImportPreviewModal({ allowKeepUnregistered = true, rows, fields, regLookup, importing, importResult, importMode, onModeChange, keepUnregistered, onKeepUnregisteredChange, staleInfo, confirmDelete, onConfirmDeleteChange, onClose, onPick, onFallback, onAllToGuest, onConfirm }) {
  const stats = useMemo(() => {
    const s = { student: 0, guest: 0, ambiguous: 0, unknown_id: 0, noRegistration: 0 }
    rows.forEach(r => {
      s[r.matchType] = (s[r.matchType] || 0) + 1
      if (checkNoRegistration(r, regLookup)) s.noRegistration += 1
    })
    return s
  }, [rows, regLookup])

  // 「查無報名」的資料排到清單最上面，方便師父優先處理；其餘（含同名待選／
  // 編號找不到）維持原本 Excel 順序，只用穩定排序把 noRegistration 提前
  const sortedRows = useMemo(() => {
    return rows
      .map((r, i) => ({ r, i, noReg: checkNoRegistration(r, regLookup) }))
      .sort((a, b) => (a.noReg === b.noReg ? a.i - b.i : a.noReg ? -1 : 1))
      .map(x => x.r)
  }, [rows, regLookup])

  const hasPending  = stats.ambiguous > 0 || stats.unknown_id > 0
  const importCount = keepUnregistered ? rows.length : rows.length - stats.noRegistration
  const staleCount  = importMode === 'replace' ? staleInfo.stale.length : 0
  const replaceBlocked = importMode === 'replace' &&
    (staleInfo.loading || !!staleInfo.error || (staleCount > 0 && !confirmDelete))

  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white w-full max-w-4xl rounded-2xl shadow-xl flex flex-col max-h-[92vh]">
        <div className="px-5 pt-5 pb-3 border-b">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-lg font-bold text-gray-800">📤 匯入功德主名單預覽（{rows.length} 筆）</h3>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-2xl leading-none">×</button>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3 text-xs">
            <span className="px-2 py-0.5 rounded-full border bg-emerald-100 text-emerald-700 border-emerald-200">學員 {stats.student}</span>
            <span className="px-2 py-0.5 rounded-full border bg-blue-100 text-blue-700 border-blue-200">訪客 {stats.guest}</span>
            {stats.ambiguous > 0 && (
              <span className="px-2 py-0.5 rounded-full border bg-amber-100 text-amber-800 border-amber-300">⚠️ 同名待選 {stats.ambiguous}</span>
            )}
            {stats.unknown_id > 0 && (
              <span className="px-2 py-0.5 rounded-full border bg-red-100 text-red-700 border-red-200">⚠️ 編號找不到 {stats.unknown_id}</span>
            )}
            {stats.noRegistration > 0 && (
              <span className="px-2 py-0.5 rounded-full border bg-red-100 text-red-700 border-red-200">🚫 查無報名 {stats.noRegistration}</span>
            )}
            {hasPending && (
              <button
                onClick={onAllToGuest}
                className="ml-auto text-xs px-2 py-1 rounded-md border border-gray-300 hover:bg-gray-50 text-gray-700"
              >
                把所有「同名待選 / 編號找不到」全部改為訪客
              </button>
            )}
          </div>
          {hasPending && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
              下方有 {stats.ambiguous + stats.unknown_id} 筆無法自動比對學員，請逐筆選擇或一鍵改為訪客
            </p>
          )}
          {stats.noRegistration > 0 && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">
              <p>下方紅色標記的 {stats.noRegistration} 筆查無本場法會報名紀錄，{keepUnregistered ? '已勾選保留，將一併匯入' : '確認匯入時將自動排除、不會寫入名單'}</p>
              {allowKeepUnregistered && (
                <label className="flex items-center gap-1.5 mt-1.5 cursor-pointer font-semibold">
                  <input type="checkbox" checked={keepUnregistered} onChange={e => onKeepUnregisteredChange(e.target.checked)} />
                  保留查無報名的功德主（他們來報到時，刷卡或手動搜尋才會補報名並出單）
                </label>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-b bg-gray-50">
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="importMode" checked={importMode === 'replace'} onChange={() => onModeChange('replace')} />
              <span className="font-semibold text-gray-800">覆蓋匯入</span>
              <span className="text-xs text-gray-500">（匯入後，刪除「新檔案沒有」的舊功德主）</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="importMode" checked={importMode === 'merge'} onChange={() => onModeChange('merge')} />
              <span className="font-semibold text-gray-800">合併匯入</span>
              <span className="text-xs text-gray-500">（只新增、更新，不刪除任何人）</span>
            </label>
          </div>
          {importMode === 'replace' && (
            <div className="mt-2 text-xs">
              {staleInfo.loading && <p className="text-gray-500">正在比對系統裡的舊名單…</p>}
              {staleInfo.error && <p className="text-red-700">❌ {staleInfo.error}</p>}
              {!staleInfo.loading && !staleInfo.error && staleCount === 0 && (
                <p className="text-emerald-700">✅ 系統裡沒有多出來的功德主，不會刪除任何人。</p>
              )}
              {!staleInfo.loading && !staleInfo.error && staleCount > 0 && (
                <div className="border border-red-300 bg-red-50 rounded-lg px-3 py-2">
                  <p className="text-red-700 font-semibold mb-1">
                    ⚠️ 匯入成功後，將刪除以下 {staleCount} 位（系統有、新檔案沒有）：
                  </p>
                  <p className="text-gray-800 leading-relaxed">
                    {staleInfo.stale.map((d, i) => (
                      <span key={d.donor_id}>
                        {i > 0 && '、'}
                        {d.name}{d.student_id ? '' : '（訪客）'}
                        {d.hasDayOf && <span className="text-red-600 font-semibold">（已有桌次／桌長資料）</span>}
                      </span>
                    ))}
                  </p>
                  <label className="flex items-center gap-1.5 mt-2 cursor-pointer text-red-800 font-semibold">
                    <input type="checkbox" checked={confirmDelete} onChange={e => onConfirmDeleteChange(e.target.checked)} />
                    我確認要刪除上面這 {staleCount} 位
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600 sticky top-0">
              <tr>
                <th className="text-left px-2 py-2 font-medium whitespace-nowrap">姓名</th>
                <th className="text-left px-2 py-2 font-medium whitespace-nowrap">編號（Excel）</th>
                <th className="text-left px-2 py-2 font-medium whitespace-nowrap">比對狀態</th>
                {fields.map(f => (
                  <th key={f.field_key} className="text-left px-2 py-2 font-medium whitespace-nowrap">{f.field_label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {sortedRows.map(r => {
                const badge = MATCH_BADGE[r.matchType]
                const noRegistration = checkNoRegistration(r, regLookup)
                return (
                  <tr key={r.idx} className={`align-top ${noRegistration ? 'bg-red-50' : ''}`}>
                    <td className="px-2 py-2 whitespace-nowrap font-semibold text-gray-800">
                      {r.name}
                      {noRegistration && (
                        <span className="ml-1.5 text-[11px] text-red-600 font-normal">（查無報名）</span>
                      )}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap text-xs text-gray-600 tabular-nums">{r.student_id_input || '—'}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <span className={`text-[11px] border rounded-full px-2 py-0.5 ${badge.cls}`}>{badge.label}</span>
                      {r.matchType === 'student' && r.resolvedStudentId && (
                        <span className="ml-2 text-[11px] text-gray-500 tabular-nums">{r.resolvedStudentId}</span>
                      )}
                      {r.matchType === 'ambiguous' && (
                        <div className="mt-1">
                          <select
                            defaultValue=""
                            onChange={e => onPick(r.idx, e.target.value)}
                            className="text-xs border border-amber-300 rounded px-1.5 py-1 bg-white"
                          >
                            <option value="">請選哪一位…</option>
                            {r.candidates.map(c => (
                              <option key={c.student_id} value={c.student_id}>
                                {c.name}（{c.student_id}）
                              </option>
                            ))}
                            <option value="">（都不是 → 視為訪客）</option>
                          </select>
                        </div>
                      )}
                      {r.matchType === 'unknown_id' && (
                        <button
                          onClick={() => onFallback(r.idx)}
                          className="ml-2 text-[11px] underline text-red-600 hover:text-red-800"
                        >改為訪客</button>
                      )}
                    </td>
                    {fields.map(f => (
                      <td key={f.field_key} className="px-2 py-2 text-xs">{r.answers[f.field_key] || '—'}</td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {importResult && importResult.errors?.length > 0 && (
          <div className="px-5 py-3 bg-red-50 border-t border-red-200">
            <p className="text-sm text-red-700 font-semibold mb-1">❌ 匯入過程有 {importResult.errors.length} 筆失敗：</p>
            <ul className="text-xs text-red-600 space-y-1 max-h-32 overflow-y-auto">
              {importResult.errors.slice(0, 10).map((e, i) => (
                <li key={i}>{e.row?.name ?? '(無名)'}：{e.message}</li>
              ))}
              {importResult.errors.length > 10 && <li>… 還有 {importResult.errors.length - 10} 筆未列出</li>}
            </ul>
          </div>
        )}

        <div className="px-5 py-3 border-t flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
          >取消</button>
          <button
            disabled={importing || replaceBlocked}
            onClick={onConfirm}
            className="px-5 py-2 text-sm bg-purple-600 hover:bg-purple-700 text-white rounded-lg disabled:opacity-50"
          >
            {importing ? '匯入中…' : `${importMode === 'replace' ? '覆蓋匯入' : '確認匯入'} ${importCount} 筆${staleCount > 0 ? `、刪除 ${staleCount} 位` : ''}`}
          </button>
        </div>
      </div>
    </div>
  )
}
