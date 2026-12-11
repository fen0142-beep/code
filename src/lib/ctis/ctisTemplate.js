// 職責：讀 CTIS 批次匯入模板 Excel（只在瀏覽器讀，不上傳、不存範例資料）。
// 找含「學員編號」「姓名」的標題列；找「備註說明」那一列，取它下一列當各欄說明。
// 回傳 [{ header, note, rule }]（依模板原順序）。不是 CTIS 模板就丟白話錯誤。
// 另含重新上傳時的欄位比對（新增／消失／保留）與舊對應合併。

import * as XLSX from '@e965/xlsx'
import { cleanHeader, headerKey } from './ctisHeader'
import { parseNoteRule } from './ctisNoteRule'
import { CTIS_ID_HEADER, CTIS_NAME_HEADER } from '../../config/ctisRules'

export const NOT_CTIS_TEMPLATE_MSG =
  '這個檔案看起來不是 CTIS 批次匯入模板：找不到同時有「學員編號」和「姓名」的標題列。請確認上傳的是山上提供的模板 Excel。'
export const EMPTY_FILE_MSG = '這個檔案讀不到任何內容，請確認檔案沒有損壞、是 Excel 檔（.xlsx／.xls）。'

const cellText = v => (v === null || v === undefined ? '' : String(v))

/**
 * 從「二維陣列」（每列一個陣列）解析模板
 * @param {Array<Array<any>>} rows
 * @returns {Array<{header:string, note:string, rule:object}>}
 */
export function parseTemplateRows(rows) {
  const list = Array.isArray(rows) ? rows : []
  if (list.length === 0) throw new Error(EMPTY_FILE_MSG)

  const headerIdx = list.findIndex(r => {
    const keys = (r || []).map(c => headerKey(cellText(c)))
    return keys.includes(CTIS_ID_HEADER) && keys.includes(CTIS_NAME_HEADER)
  })
  if (headerIdx < 0) throw new Error(NOT_CTIS_TEMPLATE_MSG)

  const headerRow = list[headerIdx] || []
  const noteLabelIdx = list.findIndex(r => (r || []).some(c => headerKey(cellText(c)).includes('備註說明')))
  const noteRow = noteLabelIdx >= 0 ? (list[noteLabelIdx + 1] || []) : []

  const columns = []
  headerRow.forEach((c, i) => {
    const header = cleanHeader(cellText(c))
    if (!header) return
    const note = cellText(noteRow[i]).trim()
    columns.push({ header, note, rule: parseNoteRule(note) })
  })
  return columns
}

/**
 * 從 Excel 檔內容解析模板（只讀第一個工作表）
 * @param {ArrayBuffer|Uint8Array} data
 */
export function parseTemplateFile(data) {
  let wb
  try {
    wb = XLSX.read(data, { type: 'array' })
  } catch {
    throw new Error(EMPTY_FILE_MSG)
  }
  const sheetName = wb.SheetNames?.[0]
  if (!sheetName) throw new Error(EMPTY_FILE_MSG)
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: false, defval: '' })
  return parseTemplateRows(rows)
}

/**
 * 重新上傳模板：比對新舊欄位
 * @returns {{ added:string[], removed:string[], kept:string[] }}
 */
export function diffTemplateColumns(oldColumns, newColumns) {
  const oldKeys = new Set((oldColumns || []).map(c => headerKey(c.header)))
  const newKeys = new Set((newColumns || []).map(c => headerKey(c.header)))
  return {
    added:   (newColumns || []).filter(c => !oldKeys.has(headerKey(c.header))).map(c => c.header),
    removed: (oldColumns || []).filter(c => !newKeys.has(headerKey(c.header))).map(c => c.header),
    kept:    (newColumns || []).filter(c => oldKeys.has(headerKey(c.header))).map(c => c.header),
  }
}

/**
 * 重新上傳模板：依新模板順序，保留舊欄位已設定的 mapping；新欄位沒有 mapping（之後再建議）
 */
export function mergeTemplateColumns(oldColumns, newColumns) {
  const oldMap = new Map((oldColumns || []).map(c => [headerKey(c.header), c]))
  return (newColumns || []).map(c => {
    const old = oldMap.get(headerKey(c.header))
    return old?.mapping ? { ...c, mapping: old.mapping } : { ...c }
  })
}
