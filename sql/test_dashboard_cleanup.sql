-- ############################################################################
-- ##                                                                        ##
-- ##   ⚠️⚠️⚠️  只能在【測試專案 puyi-signup-test】跑！                     ##
-- ##          絕對不要在正式環境（nirvana1050408@gmail.com's Project）跑！  ##
-- ##                                                                        ##
-- ##   本檔會刪除該專案「所有」分享看板網址（dashboard_share_links），       ##
-- ##   正式環境跑了會讓目前的分享網址失效。                                  ##
-- ##                                                                        ##
-- ############################################################################
--
-- test_dashboard_cleanup.sql（2026-12-07）：清除 test_dashboard.sql 建立的測試資料。
-- 可重複執行。跑完最後一個結果表全部是 0 才算清乾淨。

DELETE FROM registration_changes WHERE event_id::text LIKE 'd1000000-%';
-- 活動刪除時，報名、場次、動態欄位、統計快照會一併刪除（ON DELETE CASCADE）
DELETE FROM events WHERE event_id::text LIKE 'd1000000-%';
DELETE FROM class_leaders WHERE student_id LIKE 'ZZDASH%';
DELETE FROM student_classes WHERE student_id LIKE 'ZZDASH%';
DELETE FROM students WHERE student_id LIKE 'ZZDASH%';
-- 測試專案沒有正式使用的分享網址；test_dashboard.sql 產生的兩筆（含作廢的）全部刪除
DELETE FROM dashboard_share_links;

SELECT 'registration_changes' AS "資料表", count(*) AS "剩餘測試資料" FROM registration_changes WHERE event_id::text LIKE 'd1000000-%'
UNION ALL SELECT 'events',                count(*) FROM events                WHERE event_id::text LIKE 'd1000000-%'
UNION ALL SELECT 'registrations',         count(*) FROM registrations         WHERE event_id::text LIKE 'd1000000-%'
UNION ALL SELECT 'event_stats_snapshots', count(*) FROM event_stats_snapshots WHERE event_id::text LIKE 'd1000000-%'
UNION ALL SELECT 'class_leaders',         count(*) FROM class_leaders         WHERE student_id LIKE 'ZZDASH%'
UNION ALL SELECT 'students',              count(*) FROM students              WHERE student_id LIKE 'ZZDASH%'
UNION ALL SELECT 'dashboard_share_links', count(*) FROM dashboard_share_links;
