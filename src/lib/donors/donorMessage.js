// 功德主 LINE 個人通知訊息組字（純函式，不連線；由 src/lib/donorNotify.js 轉出）
import { MOUNTAIN_SYSTEM_KEYS } from '../../config/donorFields.js'

/**
 * 組出單一功德主會收到的個人通知訊息文字
 * 順序：標題 → 🚌 車次 → 📷 合影波次 → 🍱 午齋桌次 → 自訂欄位（每個一行「名稱：內容」）→ 【重要備註】
 * 任一行沒有值就整行省略；備註沒有就整段（含標題）省略
 * extraFields：[{ label, value }]，不帶時輸出與改版前逐字相同
 */
export function buildDonorMessage({ eventName, eventDateLabel, donorName, carName, photoWave, lunchTable, note, extraFields }) {
  const header = `【${eventName}通知】${eventDateLabel ? `${eventDateLabel} ` : ''}${eventName}\n${donorName} 您好`

  const infoLines = []
  if (carName) infoLines.push(`🚌 車次：${carName}`)
  if (photoWave) infoLines.push(`📷 合影波次：${photoWave}`)
  if (lunchTable) infoLines.push(`🍱 午齋桌次：${lunchTable}`)
  for (const f of extraFields || []) {
    const value = String(f?.value ?? '').trim()
    if (value) infoLines.push(`${f.label}：${value}`)
  }

  const parts = [header]
  if (infoLines.length > 0) parts.push(infoLines.join('\n'))

  const noteText = (note ?? '').trim()
  if (noteText) parts.push(`【重要備註】\n${noteText}`)

  return parts.join('\n\n')
}

/**
 * 自訂欄位 → 訊息用的 [{ label, value }]
 * 依 fields 順序；排除系統欄位（合影波次、備註，已有固定位置）；空值（含只有空白）略過
 */
export function buildExtraFieldLines(fields, answers) {
  const out = []
  for (const f of fields || []) {
    if (MOUNTAIN_SYSTEM_KEYS.includes(f.field_key)) continue
    const value = String(answers?.[f.field_key] ?? '').trim()
    if (value) out.push({ label: f.field_label, value })
  }
  return out
}
