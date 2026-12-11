-- ############################################################################
-- ##                                                                        ##
-- ##   ⚠️⚠️⚠️  只能在【測試專案】跑！絕對不要在正式環境（PRODUCTION）跑！  ⚠️⚠️⚠️   ##
-- ##                                                                        ##
-- ############################################################################
--
-- test_event_retention_cleanup.sql（2026-12-07）
-- 清掉 test_event_retention.sql 建的測試資料：3 場測試活動（e7000000-…）、
-- 它們的快照／清除紀錄／取消紀錄，以及測試學員 ZZTEST01／ZZTEST02。
-- 可重複執行。

DELETE FROM registration_changes WHERE event_id IN (
  'e7000000-0000-0000-0000-00000000000a', 'e7000000-0000-0000-0000-00000000000b', 'e7000000-0000-0000-0000-00000000000c');
DELETE FROM event_purge_log WHERE event_id IN (
  'e7000000-0000-0000-0000-00000000000a', 'e7000000-0000-0000-0000-00000000000b', 'e7000000-0000-0000-0000-00000000000c');
-- events 刪掉會連帶刪除報名、欄位、功德主、快照（ON DELETE CASCADE）
DELETE FROM events WHERE event_id IN (
  'e7000000-0000-0000-0000-00000000000a', 'e7000000-0000-0000-0000-00000000000b', 'e7000000-0000-0000-0000-00000000000c');
DELETE FROM event_donors  WHERE student_id IN ('ZZTEST01', 'ZZTEST02');
DELETE FROM registrations WHERE student_id IN ('ZZTEST01', 'ZZTEST02') OR host_student_id IN ('ZZTEST01', 'ZZTEST02');
DELETE FROM students WHERE student_id IN ('ZZTEST01', 'ZZTEST02');   -- student_classes 連帶刪除

SELECT '測試資料已清除' AS "結果";
