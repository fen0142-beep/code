// 職責：活動設定「目標人數／義工配比／去年對照活動」的表單值轉換與檢查（純函式）。
// 表單存字串；儲存時空白轉 NULL，非正整數回傳白話錯誤訊息。

/** 活動資料 → 表單初始值 */
export function targetFieldsToForm(ev) {
  return {
    target_count: ev?.target_count != null ? String(ev.target_count) : '',
    volunteer_ratio: ev?.volunteer_ratio != null ? String(ev.volunteer_ratio) : '',
    compare_event_id: ev?.compare_event_id || '',
  }
}

function parsePositiveInt(v) {
  const t = String(v ?? '').trim()
  if (!t) return { value: null, ok: true }
  if (!/^\d+$/.test(t) || Number(t) <= 0) return { value: null, ok: false }
  return { value: Number(t), ok: true }
}

/** 檢查單一欄位（畫面即時提示用）：空白或正整數為 true */
export function isValidPositiveIntInput(v) {
  return parsePositiveInt(v).ok
}

/** 表單值 → 寫入資料庫的值；{ values, error } */
export function parseTargetFields(form) {
  const target = parsePositiveInt(form?.target_count)
  const ratio = parsePositiveInt(form?.volunteer_ratio)
  if (!target.ok) return { values: null, error: '「目標人數」請填正整數（例如 120），或留空白。' }
  if (!ratio.ok) return { values: null, error: '「義工配比」請填正整數（例如 6），或留空白。' }
  return {
    values: {
      target_count: target.value,
      volunteer_ratio: ratio.value,
      compare_event_id: form?.compare_event_id || null,
    },
    error: null,
  }
}
