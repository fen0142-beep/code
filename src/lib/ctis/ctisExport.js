// 職責：產生 CTIS 批次匯入 xlsx。第 1 列是模板原標題（一字不差、原順序），其後是資料。
// 每一格都寫成文字（t:'s'、格式 '@'）：「09:30」「1」「105018706」不會變成時間或數字，
// 以「=」開頭的內容也不會被 Excel 當成公式。
// 檔名：民國年_活動名稱_CTIS匯入_MMDD.xlsx（民國年依活動開始日；MMDD 是匯出當天）。

import * as XLSX from '@e965/xlsx'

const pad2 = n => String(n).padStart(2, '0')

/** 二維陣列：第 1 列標題，其後每人一列（全部轉成字串） */
export function buildCtisAoa(columns, rows) {
  const header = (columns || []).map(c => String(c.header ?? ''))
  const body = (rows || []).map(r => header.map((_, i) => String(r.cells?.[i]?.value ?? '')))
  return [header, ...body]
}

/** 二維陣列 → 工作表，每格都是文字 */
export function aoaToTextSheet(aoa) {
  const ws = {}
  let maxC = 0
  aoa.forEach((row, r) => {
    row.forEach((v, c) => {
      ws[XLSX.utils.encode_cell({ r, c })] = { t: 's', v: String(v ?? ''), z: '@' }
      if (c > maxC) maxC = c
    })
  })
  const lastRow = Math.max(aoa.length - 1, 0)
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRow, c: maxC } })
  return ws
}

/** 建立活頁簿（工作表名稱沿用 CTIS 慣例：Sheet1） */
export function buildCtisWorkbook(columns, rows, sheetName = 'Sheet1') {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, aoaToTextSheet(buildCtisAoa(columns, rows)), sheetName)
  return wb
}

/** 檔名：民國年_活動名稱_CTIS匯入_MMDD.xlsx */
export function ctisExportFileName(event, now = new Date()) {
  const m = /^(\d{4})/.exec(String(event?.date_start || ''))
  const year = m ? +m[1] : now.getFullYear()
  const name = String(event?.name || '活動').replace(/[\\/:*?"<>|]/g, '_').trim()
  return `${year - 1911}_${name}_CTIS匯入_${pad2(now.getMonth() + 1)}${pad2(now.getDate())}.xlsx`
}

/** 產生 xlsx 內容（Uint8Array；測試與下載共用） */
export function writeCtisXlsx(columns, rows) {
  return XLSX.write(buildCtisWorkbook(columns, rows), { type: 'array', bookType: 'xlsx' })
}

/** 瀏覽器下載 */
export function downloadCtisXlsx(event, columns, rows, now = new Date()) {
  const fileName = ctisExportFileName(event, now)
  XLSX.writeFile(buildCtisWorkbook(columns, rows), fileName)
  return fileName
}
