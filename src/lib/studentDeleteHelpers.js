// 職責單一：「刪除學員」的判斷與說明文字（純函式，不碰資料庫）
// blockers 來自 getStudentDeleteBlockers：{ registrations, hosted, donors, error }

export const DELETE_CHECK_FAILED_TEXT = '目前無法確認是否可刪除，請稍後再試'
export const DELETE_INFO_TEXT = '刪除後無法復原。這位學員的班級、LINE 綁定、關係連結也會一起刪除。'

// 回傳 { canDelete, message }：可刪時 message 為 null；不可刪時是給師父看的白話說明
export function describeDeleteBlockers(blockers) {
  if (!blockers || blockers.error) return { canDelete: false, message: DELETE_CHECK_FAILED_TEXT }
  const reg = Number(blockers.registrations) || 0
  const hosted = Number(blockers.hosted) || 0
  const donors = Number(blockers.donors) || 0
  const parts = []
  if (reg > 0) parts.push(`有 ${reg} 筆報名紀錄`)
  if (hosted > 0) parts.push(`替親友代報 ${hosted} 筆`)
  if (donors > 0) parts.push(`是 ${donors} 場活動的功德主`)
  if (parts.length === 0) return { canDelete: true, message: null }
  return {
    canDelete: false,
    message: `此學員${parts.join('、')}，無法刪除；不再參加請改用「標記未在籍」。`,
  }
}

// 刪除失敗時給師父看的白話訊息（資料庫原文只留在 console）
export function deleteFailedText(error) {
  if (error === 'HAS_RECORDS') return '這位學員剛剛有了報名或功德主紀錄，無法刪除；請重新開啟視窗確認。'
  return '刪除失敗，請稍後再試；若一直失敗請聯絡管理者。'
}
