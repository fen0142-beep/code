// CTIS 匯出 ③：預覽與匯出——依模板欄位順序組出整張表（紅＝錯誤、黃＝系統猜的要確認），
// 任一格可點開修改（手改格），統計列、只看有問題的列、下載 Excel、匯出後標成「CTIS已報名」。
// 下方是「需手動報名」清單（CtisManualList）。所有計算一律呼叫 src/lib/ctis/，這裡只管畫面。
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getCtisExportData, getCtisOverrides, saveCtisOverride, clearCtisOverride, markExportedAsCtisRegistered,
} from '../../lib/supabase'
import { buildCtisRows, overrideAction, overrideKey } from '../../lib/ctis/ctisBuildRows'
import { validateCtisRows } from '../../lib/ctis/ctisValidate'
import { downloadCtisXlsx } from '../../lib/ctis/ctisExport'
import {
  cellReasonTexts, previewSummary, filterProblemRows, regIdsToMarkCtisRegistered,
} from '../../lib/ctis/ctisPreview'
import CtisManualList from './CtisManualList'

// 固定在左邊不跟著捲的三欄（比對去日期後的欄名）與寬度（rem）
const STICKY_WIDTHS = { No: 4, 學員編號: 9, 姓名: 7 }
const LEVEL_CLS = {
  red: 'bg-red-100 text-red-900',
  yellow: 'bg-yellow-100 text-yellow-900',
}
const show = v => (v === '' || v === undefined || v === null ? '（空白）' : v)

/** 一格的提示文字：紅／黃原因＋手改說明 */
function cellTips(cell, col) {
  const tips = cellReasonTexts(cell, col)
  if (cell.source === 'override') {
    if (String(cell.value) !== String(cell.systemValue)) {
      tips.push(`這一格被手動改過：手改的值是「${show(cell.value)}」，系統算出的值是「${show(cell.systemValue)}」`)
    } else tips.push('這一格被手動改過')
    if (cell.stale) tips.push('手動改過之後，這筆報名資料又有更新，請確認手改的值還對不對')
  }
  return tips
}

function CellEditor({ row, col, cell, onClose, onSave }) {
  const [value, setValue] = useState(cell.value ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tips = cellTips(cell, col)
  const allowed = col.rule?.allowed || []

  async function save(v) {
    setBusy(true)
    setError('')
    const err = await onSave(v)
    setBusy(false)
    if (err) setError(err)
    else onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-5 space-y-3" onClick={e => e.stopPropagation()}>
        <p className="text-lg font-bold text-gray-800">{row.name}　／　{col.header}</p>
        {col.note && <p className="text-sm text-gray-500 whitespace-pre-wrap">山上說明：{col.note}</p>}
        {tips.length > 0 && (
          <ul className={`text-base rounded-lg px-3 py-2 space-y-1 ${cell.level === 'red' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
            {tips.map(t => <li key={t}>• {t}</li>)}
          </ul>
        )}
        <input
          autoFocus
          type="text"
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !busy) save(value) }}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        {allowed.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <span className="text-sm text-gray-500 self-center">山上允許：</span>
            {allowed.map(a => (
              <button key={a} type="button" onClick={() => setValue(a)}
                className="border border-gray-300 rounded-lg px-3 py-1 text-base hover:border-amber-400">{a}</button>
            ))}
          </div>
        )}
        <p className="text-sm text-gray-500">系統算出的值：{show(cell.systemValue)}。改回跟系統一樣就會恢復成系統的值。</p>
        {error && <p className="text-base text-red-600">{error}</p>}
        <div className="flex justify-end gap-2 flex-wrap">
          {cell.source === 'override' && (
            <button disabled={busy} onClick={() => save(cell.systemValue ?? '')}
              className="mr-auto border border-gray-300 text-gray-700 hover:bg-gray-50 text-base px-4 py-2 rounded-lg disabled:opacity-50">
              恢復系統的值
            </button>
          )}
          <button disabled={busy} onClick={onClose}
            className="border border-gray-300 text-gray-600 hover:bg-gray-50 text-base px-4 py-2 rounded-lg disabled:opacity-50">取消</button>
          <button disabled={busy} onClick={() => save(value)}
            className="bg-amber-600 hover:bg-amber-700 text-white text-base font-semibold px-5 py-2 rounded-lg disabled:opacity-50">
            {busy ? '儲存中…' : '儲存'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function CtisPreviewTable({ event, columns, timeSettings, includeRejected, onIncludeRejectedChange, dirty }) {
  const eventId = event?.event_id
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [editing, setEditing] = useState(null) // { regId, ci }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!eventId) return
    setLoading(true)
    setLoadError('')
    const { data: d, error: err } = await getCtisExportData(eventId)
    if (err) setLoadError(err)
    else setData(d)
    setLoading(false)
  }, [eventId])

  useEffect(() => { load() }, [load])

  const view = useMemo(() => {
    if (!data) return null
    const keys = new Set(data.fields.map(f => f.field_key))
    const built = buildCtisRows({
      event, columns, timeSettings, includeRejected,
      registrations: data.registrations,
      fields: [...data.fields, ...data.sessionFields.filter(f => !keys.has(f.field_key))],
      cars: data.cars, overrides: data.overrides, hostStudents: data.hostStudents,
    })
    const { rows } = validateCtisRows(built.columns, built.exportable)
    let left = 0
    const sticky = built.columns.map(c => {
      const w = STICKY_WIDTHS[c.norm]
      if (!w) return null
      const s = { left: `${left}rem`, width: `${w}rem`, minWidth: `${w}rem`, maxWidth: `${w}rem` }
      left += w
      return s
    })
    return { columns: built.columns, rows, manual: built.manual, sticky, summary: previewSummary(rows, built.manual) }
  }, [data, event, columns, timeSettings, includeRejected])

  async function saveCell(regId, ci, value) {
    const row = view.rows.find(r => r.regId === regId)
    const cell = row.cells[ci]
    const key = overrideKey(view.columns[ci])
    const res = overrideAction(cell.systemValue, value) === 'clear'
      ? await clearCtisOverride(regId, key)
      : await saveCtisOverride(regId, key, value)
    if (!res.success) return res.error
    const ov = await getCtisOverrides(eventId)
    if (ov.error) await load()
    else setData(d => ({ ...d, overrides: ov.overrides }))
    return null
  }

  async function toggleIncludeRejected(v) {
    setBusy(true)
    setError('')
    const err = await onIncludeRejectedChange(v)
    setBusy(false)
    if (err) setError(err)
  }

  async function handleDownload() {
    setMsg('')
    setError('')
    const { rows, columns: cols, summary } = view
    if (rows.length === 0) { setError('目前沒有可以匯出的人。'); return }
    if (summary.red > 0 && !window.confirm(`還有 ${summary.red} 格有錯誤，山上可能退件，確定要下載嗎？`)) return
    const fileName = downloadCtisXlsx(event, cols, rows)
    let done = `✅ 已下載「${fileName}」，共 ${rows.length} 人。`
    setMsg(done)
    if (!event?.needs_mountain_approval) return
    const ids = regIdsToMarkCtisRegistered(rows)
    if (ids.length === 0) return
    if (!window.confirm(`要把狀態還是「已報名」的 ${ids.length} 人標成 CTIS已報名 嗎？\n\n（已核准、未核准的人不會變動）`)) return
    setBusy(true)
    const res = await markExportedAsCtisRegistered(ids)
    setBusy(false)
    if (!res.success) {
      console.error('[ctis] 標記 CTIS已報名 失敗', res.error)
      setError(`Excel 已經下載，但標成「CTIS已報名」沒有成功（已完成 ${res.updated} 人），請再下載一次並重新標記，或到「山上審核」手動標。`)
      return
    }
    done += ` 已把 ${res.updated} 人標成 CTIS已報名。`
    setMsg(done)
    await load()
  }

  if (loading && !data) return <p className="text-base text-gray-500 py-8 text-center">讀取報名資料中…</p>
  if (loadError) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-5 space-y-3">
        <p className="text-base text-red-600">{loadError}</p>
        <button onClick={load} className="border border-gray-300 text-gray-700 hover:bg-gray-50 text-base px-4 py-2 rounded-lg">重新讀取</button>
      </div>
    )
  }
  if (!columns?.length) {
    return <p className="text-base text-gray-500 bg-gray-50 border rounded-xl px-5 py-8 text-center">請先在「① 模板與欄位對應」上傳 CTIS 模板。</p>
  }

  const { summary, sticky } = view
  const shownRows = filterProblemRows(view.rows, onlyProblems)
  const editRow = editing && view.rows.find(r => r.regId === editing.regId)

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-lg text-gray-800">
            可匯出 <b>{summary.exportable}</b> 人、
            <span className="text-red-700">紅色 <b>{summary.red}</b> 格</span>、
            <span className="text-yellow-700">黃色 <b>{summary.yellow}</b> 格</span>、
            需手動報名 <b>{summary.manual}</b> 人
          </p>
          <div className="flex gap-2">
            <button onClick={load} disabled={loading || busy}
              className="border border-gray-300 text-gray-700 hover:bg-gray-50 text-base px-4 py-2 rounded-lg disabled:opacity-50">
              {loading ? '讀取中…' : '🔄 重新讀取'}
            </button>
            <button onClick={handleDownload} disabled={dirty || busy || summary.exportable === 0}
              className="bg-green-600 hover:bg-green-700 text-white text-base font-semibold px-5 py-2 rounded-lg disabled:opacity-40">
              ⬇️ 下載 Excel
            </button>
          </div>
        </div>
        <div className="flex gap-6 flex-wrap text-base text-gray-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" className="w-5 h-5 accent-amber-600" checked={onlyProblems} onChange={e => setOnlyProblems(e.target.checked)} />
            只看有問題的列
          </label>
          {event?.needs_mountain_approval && (
            <label className="flex items-center gap-2">
              <input type="checkbox" className="w-5 h-5 accent-amber-600" disabled={busy}
                checked={!!includeRejected} onChange={e => toggleIncludeRejected(e.target.checked)} />
              也匯出未核准的人
            </label>
          )}
        </div>
        <p className="text-sm text-gray-500">
          紅色＝有錯誤，山上可能退件；黃色＝系統猜的，請確認。滑鼠移到格子上可以看原因，點一下可以修改；右上角有藍色小三角的是手動改過的格子。
        </p>
        {dirty && <p className="text-base text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">設定有修改還沒儲存：預覽用的是畫面上的設定，請先按上方「💾 儲存設定」再下載。</p>}
        {error && <p className="text-base text-red-600">{error}</p>}
        {msg && <p className="text-base text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">{msg}</p>}
      </div>

      <div className="overflow-x-auto border border-gray-200 rounded-xl bg-white max-h-[70vh]">
        <table className="border-separate border-spacing-0 text-base">
          <thead className="text-gray-700 text-sm">
            <tr>
              {view.columns.map((c, ci) => (
                <th key={ci} style={sticky[ci] || undefined}
                  className={`sticky top-0 bg-gray-100 border-b border-r border-gray-200 px-2 py-2 text-left whitespace-nowrap ${sticky[ci] ? 'z-30' : 'z-20'}`}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shownRows.length === 0 && (
              <tr><td colSpan={view.columns.length} className="px-4 py-8 text-gray-500 text-left">
                {onlyProblems ? '沒有需要處理的列 🎉' : '目前沒有可以匯出的人。'}
              </td></tr>
            )}
            {shownRows.map(row => (
              <tr key={row.regId}>
                {row.cells.map((cell, ci) => {
                  const col = view.columns[ci]
                  const tips = cellTips(cell, col)
                  const stickyCls = sticky[ci] ? 'sticky z-10' : 'relative'
                  const bg = LEVEL_CLS[cell.level] || 'bg-white'
                  return (
                    <td key={ci} style={sticky[ci] || undefined} title={tips.join('\n') || '點一下可以修改'}
                      onClick={() => setEditing({ regId: row.regId, ci })}
                      className={`${stickyCls} ${bg} border-b border-r border-gray-200 px-2 py-1.5 whitespace-nowrap cursor-pointer hover:outline hover:outline-2 hover:outline-amber-400 ${sticky[ci] ? 'overflow-hidden text-ellipsis' : ''}`}>
                      {cell.value}
                      {cell.source === 'override' && (
                        <span aria-label="手動改過" className="absolute top-0 right-0 w-0 h-0 border-t-[10px] border-l-[10px] border-t-blue-500 border-l-transparent" />
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <CtisManualList rows={view.manual} registrations={data.registrations} onDone={load} />

      {editRow && (
        <CellEditor
          key={`${editing.regId}_${editing.ci}`}
          row={editRow}
          col={view.columns[editing.ci]}
          cell={editRow.cells[editing.ci]}
          onClose={() => setEditing(null)}
          onSave={v => saveCell(editing.regId, editing.ci, v)}
        />
      )}
    </div>
  )
}
