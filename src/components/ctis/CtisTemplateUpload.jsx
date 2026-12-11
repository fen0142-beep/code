// CTIS 匯出 ①：上傳／重新上傳 CTIS 批次匯入模板 Excel。
// 檔案只在瀏覽器裡讀（parseTemplateFile），不上傳、不存檔案；不是 CTIS 模板就顯示白話錯誤、什麼都不改。
// 重新上傳時列出「新增的欄位」「消失的欄位」，按「確定套用」才用 mergeTemplateColumns 換成新模板。
import { useState } from 'react'
import { parseTemplateFile, diffTemplateColumns, mergeTemplateColumns } from '../../lib/ctis/ctisTemplate'

function readAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('讀取檔案失敗，請再選一次。'))
    reader.readAsArrayBuffer(file)
  })
}

export default function CtisTemplateUpload({ templateName, columns, onApply }) {
  const [parsing, setParsing] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(null) // { fileName, newColumns, diff }

  const hasTemplate = (columns || []).length > 0

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setPending(null)
    if (!/\.xlsx?$/i.test(file.name)) {
      setError('請選擇 Excel 檔（.xlsx）。山上提供的 CTIS 批次匯入模板就是 Excel 檔。')
      return
    }
    setParsing(true)
    try {
      const buf = await readAsArrayBuffer(file)
      const newColumns = parseTemplateFile(buf)
      if (!hasTemplate) {
        onApply(newColumns, file.name, `已讀入模板「${file.name}」，共 ${newColumns.length} 欄。請檢查下面每一欄的對應，確認後按「儲存設定」。`)
      } else {
        setPending({ fileName: file.name, newColumns, diff: diffTemplateColumns(columns, newColumns) })
      }
    } catch (err) {
      setError(err?.message || '讀取模板失敗，請確認檔案是山上提供的 CTIS 批次匯入模板。')
    }
    setParsing(false)
  }

  function confirmApply() {
    const merged = mergeTemplateColumns(columns, pending.newColumns)
    const { added, removed } = pending.diff
    onApply(merged, pending.fileName,
      `已換成新模板「${pending.fileName}」：新增 ${added.length} 欄、消失 ${removed.length} 欄，原本設定好的欄位都保留。確認後請按「儲存設定」。`)
    setPending(null)
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-bold text-gray-800 text-lg">📄 CTIS 批次匯入模板</h3>
          <p className="text-sm text-gray-500 mt-1">
            {hasTemplate
              ? <>目前使用：<span className="font-medium text-gray-700">{templateName || '（未記錄檔名）'}</span>，共 {columns.length} 欄。山上模板有改時，可以重新上傳。</>
              : '請上傳山上提供的 CTIS 批次匯入模板 Excel。檔案只在這台電腦上讀取，不會上傳到系統。'}
          </p>
        </div>
        <label className="shrink-0 inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-base font-medium px-4 py-2 rounded-lg cursor-pointer transition-colors">
          {parsing ? '讀取中…' : hasTemplate ? '📤 重新上傳模板' : '📤 上傳模板'}
          <input
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={handleFile}
            disabled={parsing}
            className="hidden"
          />
        </label>
      </div>

      {error && <p className="text-base text-red-600 mt-3">{error}</p>}

      {pending && (
        <div className="mt-4 border border-amber-300 bg-amber-50 rounded-lg p-4 space-y-3">
          <p className="text-base font-semibold text-amber-900">
            新模板「{pending.fileName}」跟目前的模板比較：
          </p>
          {pending.diff.added.length === 0 && pending.diff.removed.length === 0 ? (
            <p className="text-base text-gray-700">欄位完全相同（共 {pending.newColumns.length} 欄），套用後只會更新欄位順序與山上說明。</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <p className="text-sm font-medium text-green-700 mb-1">➕ 新增的欄位（{pending.diff.added.length}）</p>
                {pending.diff.added.length === 0
                  ? <p className="text-sm text-gray-500">沒有</p>
                  : <ul className="text-base text-gray-800 list-disc pl-5">{pending.diff.added.map(h => <li key={h}>{h}</li>)}</ul>}
              </div>
              <div>
                <p className="text-sm font-medium text-red-700 mb-1">➖ 消失的欄位（{pending.diff.removed.length}）</p>
                {pending.diff.removed.length === 0
                  ? <p className="text-sm text-gray-500">沒有</p>
                  : <ul className="text-base text-gray-800 list-disc pl-5">{pending.diff.removed.map(h => <li key={h}>{h}</li>)}</ul>}
              </div>
            </div>
          )}
          <p className="text-sm text-gray-600">保留下來的欄位，原本設定好的對應都不會變；新增的欄位系統會先給建議。</p>
          <div className="flex gap-2">
            <button
              onClick={confirmApply}
              className="bg-blue-600 hover:bg-blue-700 text-white text-base font-semibold px-5 py-2 rounded-lg transition-colors"
            >
              確定套用新模板
            </button>
            <button
              onClick={() => setPending(null)}
              className="border border-gray-300 text-gray-700 hover:bg-gray-50 text-base px-5 py-2 rounded-lg transition-colors"
            >
              取消，維持原本模板
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
