// 功德主頁面模式判斷：精舍法會版（temple）／回山版（mountain）／不顯示（null），與活動勾選框互斥整理

// event_type==='temple' 且勾「此為精舍法會活動」→ 'temple'；
// 非精舍活動且勾「此活動含功德主通知」→ 'mountain'；其他 → null
export function getDonorPageMode(event) {
  if (!event) return null
  if (event.event_type === 'temple' && event.is_dharma) return 'temple'
  if (event.has_donor_notify && event.event_type !== 'temple') return 'mountain'
  return null
}

// 依活動類型清掉另一種勾選（回傳新物件，不改原物件）
// 精舍活動：不可含功德主通知；其他類型：不可是精舍法會
export function normalizeDonorFlags(form) {
  if (!form) return form
  if (form.event_type === 'temple') return { ...form, has_donor_notify: false }
  return { ...form, is_dharma: false }
}

// 切換活動類型後，若有勾選被自動取消，回傳提醒文字（給畫面顯示「存檔前提醒一句」）；沒有被取消回傳 ''
export function donorFlagClearedNote(before, after) {
  if (before?.has_donor_notify && !after?.has_donor_notify) {
    return '精舍活動不適用功德主通知，已自動取消「此活動含功德主通知」，按儲存後生效'
  }
  if (before?.is_dharma && !after?.is_dharma) {
    return '外出活動不適用精舍法會，已自動取消「此為精舍法會活動」，按儲存後生效'
  }
  return ''
}
