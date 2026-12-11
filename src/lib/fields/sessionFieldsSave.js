// 職責：場次子題目（event_session_fields）儲存前的清洗與檢查（純函式）。
// 從 SessionFieldsEditor.jsx 搬出（該檔仍轉出同名函式，EventSessionFieldsPanel 不用改）；清洗規則完全不變，只把錯誤訊息改白話。
// 單元測試：test/unit_session_field_summary.mjs

/** 儲存前清洗：把 _key 拿掉、選項 trim 並去空白 */
export function cleanSessionFieldsForSave(list) {
  return (list || []).map(({ _key, field_id, ...f }) => ({
    field_id, // 留著讓 update 端可辨識
    ...f,
    options: (f.options || []).map(o => (o || '').trim()).filter(Boolean),
  }))
}

/** 儲存前檢查。回傳 { ok: true } 或 { ok: false, msg }（msg 以 ⚠️ 開頭，面板用它決定提示顏色） */
export function validateSessionFields(list) {
  for (const f of list || []) {
    if (!f.field_label?.trim()) return { ok: false, msg: '⚠️ 請填寫每個欄位的名稱' }
    if (!f.field_key?.trim())    return { ok: false, msg: '⚠️ 請填寫每個欄位的欄位代號（在進階設定裡）' }
  }
  const badRadio = (list || []).find(
    f => f.field_type === 'radio' && (f.options || []).filter(o => o?.trim()).length === 0
  )
  if (badRadio) return { ok: false, msg: '⚠️ 「' + badRadio.field_label + '」是單選，請至少設定一個選項' }
  const seen = new Set()
  for (const f of (list || [])) {
    if (seen.has(f.field_key)) return { ok: false, msg: '⚠️ 欄位代號「' + f.field_key + '」重複了，請到進階設定修改' }
    seen.add(f.field_key)
  }
  return { ok: true }
}
