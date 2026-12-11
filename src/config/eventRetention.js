// 職責：報名個資保存期限的前端顯示設定。
// ⚠️ 實際清除由資料庫排程執行，期限以 sql/rpc_events.sql 的 purge_expired_event_data()
//    開頭常數為準；分院改了那邊的期限，請同步改這裡（只影響畫面上的說明文字與預計清除日）。
export const RETENTION_GENERAL_YEARS = 3     // 一般活動：結束滿 3 年清除
export const RETENTION_RECURRING_MONTHS = 3  // 定期活動（is_recurring）：結束滿 3 個月清除
