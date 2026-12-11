// CTIS 匯出 ①：欄位對應表——每個模板欄位一列（依模板原順序），最上方「全部套用建議」「依模板建立報名欄位」。
import CtisColumnMapRow, { KIND_OPTIONS } from './CtisColumnMapRow'

export default function CtisColumnMapTable({
  columns, fieldOptions, suggestCtx, onChangeColumn, onApplySuggestions, onOpenCreateFields, candidateCount,
}) {
  const counts = KIND_OPTIONS.map(k => ({
    ...k,
    n: columns.filter(c => (c.mapping?.kind || 'manual') === k.value).length,
  }))
  const editedCount = columns.filter(c => c.edited).length

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div>
          <h3 className="font-bold text-gray-800 text-lg">🔗 欄位對應</h3>
          <p className="text-sm text-gray-500 mt-1">
            每一欄選一種來源。系統已經先給建議（欄名下方的小標籤說明建議從哪來），有不對的再改。
          </p>
          <p className="text-sm text-gray-600 mt-1">
            {counts.filter(c => c.n > 0).map(c => `${c.label} ${c.n} 欄`).join('、')}
            {editedCount > 0 && `；已手動調整 ${editedCount} 欄`}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => {
              if (editedCount > 0 && !window.confirm(`「全部套用建議」會把您手動調整過的 ${editedCount} 欄也換回系統建議。確定要繼續嗎？`)) return
              onApplySuggestions()
            }}
            className="border border-blue-300 text-blue-700 hover:bg-blue-50 text-base font-medium px-4 py-2 rounded-lg transition-colors"
          >
            ✨ 全部套用建議
          </button>
          <button
            onClick={onOpenCreateFields}
            disabled={candidateCount === 0}
            title={candidateCount === 0 ? '目前沒有「師父填」又還沒有報名欄位的欄' : ''}
            className="border border-purple-300 text-purple-700 hover:bg-purple-50 text-base font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            ➕ 依模板建立報名欄位{candidateCount > 0 ? `（${candidateCount}）` : ''}
          </button>
        </div>
      </div>

      <p className="text-base text-gray-700 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 mb-3">
        資料來源＝這一欄的資料從哪裡來：學員資料（學員管理）、對應報名欄位（學員報名時填的答案）、系統計算、師父填、留空。
      </p>

      <div className="overflow-x-auto border border-gray-200 rounded-lg">
        <table className="min-w-full">
          <thead className="bg-gray-50 text-gray-600 text-sm">
            <tr>
              <th className="px-3 py-2 text-left w-10">#</th>
              <th className="px-3 py-2 text-left">模板欄名</th>
              <th className="px-3 py-2 text-left">資料來源</th>
              <th className="px-3 py-2 text-left">細項</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {columns.map((c, i) => (
              <CtisColumnMapRow
                key={`${i}_${c.header}`}
                column={c}
                index={i}
                fieldOptions={fieldOptions}
                suggestCtx={suggestCtx}
                onChange={next => onChangeColumn(i, next)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
