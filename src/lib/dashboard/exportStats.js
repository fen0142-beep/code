// 職責：推動看板「匯出統計」Excel（內容由 stats.js 的 buildExportRows 產生，這裡只負責排版與下載）。
// 工作表：「總覽」（數字＋各班各組）；多場次活動每個場次另一張。
// 檔名：民國年_活動名稱_推動統計_MMDD.xlsx（民國年＝西元−1911，台北日期）。
import * as XLSX from '@e965/xlsx'
import { saveWorkbookWithBorders } from '../xlsxBorders'
import { buildExportRows, toTaipeiDate } from './stats'

const CLASS_HEADER = ['班級', '組別', '在籍', '報名', '參與率', '取消（未再報名）', '義工']

// Excel 工作表名稱：≤31 字、不能含 : \ / ? * [ ]，且不可重複
function uniqueSheetName(name, used) {
  const base = String(name || '場次').replace(/[:\\/?*[\]]/g, '').slice(0, 28) || '場次'
  let out = base, i = 2
  while (used.has(out)) out = `${base}(${i++})`
  used.add(out)
  return out
}

// 一張工作表：上面「項目／數值」，空一列，下面各班各組表；回傳 { sheet, labelCells }
function buildSheet({ summary, classRows }) {
  const aoa = [['項目', '數值'], ...summary, [], CLASS_HEADER, ...classRows]
  const sheet = XLSX.utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [{ wch: 20 }, { wch: 12 }, { wch: 8 }, { wch: 8 }, { wch: 9 }, { wch: 16 }, { wch: 8 }]
  const labelCells = ['A1', 'B1']
  summary.forEach((_, i) => labelCells.push(`A${i + 2}`))
  const headerRow = summary.length + 3
  CLASS_HEADER.forEach((_, i) => labelCells.push(`${String.fromCharCode(65 + i)}${headerRow}`))
  return { sheet, labelCells }
}

export function exportFileName(eventName, today = new Date()) {
  const d = toTaipeiDate(today)
  const roc = Number(d.slice(0, 4)) - 1911
  const safe = String(eventName || '活動').replace(/[\\/:*?"<>|]/g, '')
  return `${roc}_${safe}_推動統計_${d.slice(5, 7)}${d.slice(8, 10)}.xlsx`
}

/** 下載推動統計 Excel（data＝admin_get_dashboard 回傳） */
export function exportDashboardStats(data, { today = new Date() } = {}) {
  const rows = buildExportRows(data, { today })
  const wb = XLSX.utils.book_new()
  const used = new Set()
  const labelCells = new Set()

  const all = buildSheet(rows)
  XLSX.utils.book_append_sheet(wb, all.sheet, uniqueSheetName('總覽', used))
  all.labelCells.forEach(c => labelCells.add(c))

  for (const s of rows.sessions) {
    const one = buildSheet(s)
    XLSX.utils.book_append_sheet(wb, one.sheet, uniqueSheetName(s.label, used))
    one.labelCells.forEach(c => labelCells.add(c))
  }

  saveWorkbookWithBorders(wb, exportFileName(data?.event?.name, today), [...labelCells])
}
