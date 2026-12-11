-- ############################################################################
-- ##                                                                        ##
-- ##   ⚠️⚠️⚠️  只能在【測試專案 puyi-signup-test】跑！                     ##
-- ##          絕對不要在正式環境（nirvana1050408@gmail.com's Project）跑！  ##
-- ##                                                                        ##
-- ############################################################################
--
-- test_ctis_export_cleanup.sql（2026-12-08）：清除 test_ctis_export.sql 建立的測試資料。
-- 可重複執行。跑完最後一個結果表全部是 0 才算清乾淨。

-- 活動刪除時，報名、手改格、CTIS 設定會一併刪除（ON DELETE CASCADE）
DELETE FROM events   WHERE event_id::text LIKE 'c7150000-%';
DELETE FROM students WHERE student_id LIKE 'ZZCTIS%';

SELECT 'events' AS "資料表", count(*) AS "剩餘測試資料" FROM events WHERE event_id::text LIKE 'c7150000-%'
UNION ALL SELECT 'registrations',       count(*) FROM registrations       WHERE event_id::text LIKE 'c7150000-%'
UNION ALL SELECT 'event_ctis_settings', count(*) FROM event_ctis_settings WHERE event_id::text LIKE 'c7150000-%'
UNION ALL SELECT 'ctis_cell_overrides', count(*) FROM ctis_cell_overrides WHERE registration_id::text LIKE 'c7150000-%'
UNION ALL SELECT 'students',            count(*) FROM students            WHERE student_id LIKE 'ZZCTIS%';
