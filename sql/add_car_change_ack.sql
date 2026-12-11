-- ============================================================
-- add_car_change_ack.sql（2026-12-07，排車後報名異動提醒）
-- 職責：registration_changes 加 car_acked_at，記錄排車頁「已確認」這筆異動的時間。
--   排車頁會把「排車存檔之後才異動／取消、且 car_acked_at 為空」的紀錄標成提醒；
--   師父按「已確認」只寫這個欄位，不移車、不儲存排車。
-- 只加一個可空欄位：不加觸發器、不加新表、不改任何 GRANT／POLICY
--   （沿用既有政策：authenticated 完整存取、anon 只能 INSERT）。
-- 可重複執行：ADD COLUMN IF NOT EXISTS。
-- ============================================================

ALTER TABLE registration_changes ADD COLUMN IF NOT EXISTS car_acked_at TIMESTAMPTZ;
COMMENT ON COLUMN registration_changes.car_acked_at IS '排車頁「排車後異動提醒」按下已確認的時間（NULL=尚未確認）；只影響排車頁提醒，不影響 LINE 通知（notified_at）';
