-- ############################################################################
-- ##                                                                        ##
-- ##   ⚠️⚠️⚠️  只能在【測試專案 puyi-signup-test】跑！                     ##
-- ##          絕對不要在正式環境（nirvana1050408@gmail.com's Project）跑！  ##
-- ##                                                                        ##
-- ##   分辨方式：看 Supabase 左上角的「專案名稱」，                          ##
-- ##   不是看上方「main PRODUCTION」標籤（每個專案都有）。                   ##
-- ##                                                                        ##
-- ############################################################################
--
-- test_ctis_export.sql（2026-12-08，CTIS 批次匯入 Excel 匯出 第 1 批：資料庫測試）
-- 前提：已跑 add_ctis_export.sql（以及 fix_students_phone_anon_leak.sql 的 anon 欄位白名單）。
-- 測試資料（全部是假名，固定編號，方便清除）：
--   學員 ZZCTIS01～ZZCTIS03（姓名「測試○○」）；活動 c7150000-0000-0000-0000-000000000001。
-- 跑完看最後一個結果表，全部 ✅ 才算通過。之後跑 test_ctis_export_cleanup.sql 清掉測試資料。
-- 可重複執行（開頭會先清掉上一次的測試資料）。

-- ── 0. 清掉上次的測試資料 ───────────────────────────────────
DELETE FROM events   WHERE event_id::text LIKE 'c7150000-%';   -- 報名、手改格、CTIS 設定一併刪除（CASCADE）
DELETE FROM students WHERE student_id LIKE 'ZZCTIS%';

-- ── 1. 測試學員、活動、報名、手改格 ─────────────────────────
INSERT INTO students (student_id, name, active, ctis_student_id) VALUES
  ('ZZCTIS01', '測試甲乙', true, 'ZZCTIS-DUP-1'),
  ('ZZCTIS02', '測試丙丁', true, NULL),
  ('ZZCTIS03', '測試戊己', true, NULL);   -- 兩位都沒填 CTIS 學編（NULL 不算重複）

INSERT INTO events (event_id, name, date_start, date_end, status) VALUES
  ('c7150000-0000-0000-0000-000000000001', 'ZZ CTIS 測試活動',
     (now() AT TIME ZONE 'Asia/Taipei')::date + 10, (now() AT TIME ZONE 'Asia/Taipei')::date + 10, 'active');

INSERT INTO event_ctis_settings (event_id, template_name, columns) VALUES
  ('c7150000-0000-0000-0000-000000000001', 'ZZ模板.xlsx', '[{"header":"學員編號"}]');

INSERT INTO registrations (registration_id, event_id, student_id, answers) VALUES
  ('c7150000-0000-0000-0000-0000000000a1', 'c7150000-0000-0000-0000-000000000001', 'ZZCTIS01', '{}'),
  ('c7150000-0000-0000-0000-0000000000a2', 'c7150000-0000-0000-0000-000000000001', 'ZZCTIS02', '{}');

INSERT INTO ctis_cell_overrides (registration_id, norm_header, value) VALUES
  ('c7150000-0000-0000-0000-0000000000a1', '學員編號', 'ZZ123456789'),
  ('c7150000-0000-0000-0000-0000000000a1', '早齋',     ''),
  ('c7150000-0000-0000-0000-0000000000a2', '學員編號', 'ZZ987654321');

-- ── 2. 執行測試動作、把結果存起來 ───────────────────────────
DROP TABLE IF EXISTS _ctis_test;
CREATE TEMP TABLE _ctis_test (step text PRIMARY KEY, result jsonb);

-- 刪除一筆報名 → 它的兩格手改格應一起刪掉；另一筆的手改格要留著
INSERT INTO _ctis_test VALUES
  ('before_delete', to_jsonb((SELECT count(*) FROM ctis_cell_overrides WHERE registration_id::text LIKE 'c7150000-%')));
DELETE FROM registrations WHERE registration_id = 'c7150000-0000-0000-0000-0000000000a1';
INSERT INTO _ctis_test VALUES
  ('after_delete_a1', to_jsonb((SELECT count(*) FROM ctis_cell_overrides WHERE registration_id = 'c7150000-0000-0000-0000-0000000000a1'))),
  ('after_delete_a2', to_jsonb((SELECT count(*) FROM ctis_cell_overrides WHERE registration_id = 'c7150000-0000-0000-0000-0000000000a2')));

-- CTIS 學編重複 → 應被擋（unique_violation）；NULL 可以很多筆
DO $$
BEGIN
  BEGIN
    UPDATE students SET ctis_student_id = 'ZZCTIS-DUP-1' WHERE student_id = 'ZZCTIS02';
    INSERT INTO _ctis_test VALUES ('dup_blocked', 'false'::jsonb);
  EXCEPTION WHEN unique_violation THEN
    INSERT INTO _ctis_test VALUES ('dup_blocked', 'true'::jsonb);
  END;
END $$;
INSERT INTO _ctis_test VALUES
  ('null_many', to_jsonb((SELECT count(*) FROM students WHERE student_id IN ('ZZCTIS02','ZZCTIS03') AND ctis_student_id IS NULL)));

-- ── 3. 結果 ─────────────────────────────────────────────────
WITH t AS (SELECT * FROM _ctis_test),
checks(seq, item, ok) AS (VALUES
  (1, '權限：anon 讀不到（也寫不了）event_ctis_settings、ctis_column_memory、ctis_cell_overrides；authenticated 可讀寫',
     NOT has_table_privilege('anon', 'event_ctis_settings', 'SELECT')
     AND NOT has_table_privilege('anon', 'ctis_column_memory', 'SELECT')
     AND NOT has_table_privilege('anon', 'ctis_cell_overrides', 'SELECT')
     AND NOT has_table_privilege('anon', 'event_ctis_settings', 'INSERT')
     AND NOT has_table_privilege('anon', 'ctis_column_memory', 'INSERT')
     AND NOT has_table_privilege('anon', 'ctis_cell_overrides', 'INSERT')
     AND has_table_privilege('authenticated', 'event_ctis_settings', 'INSERT')
     AND has_table_privilege('authenticated', 'ctis_column_memory', 'UPDATE')
     AND has_table_privilege('authenticated', 'ctis_cell_overrides', 'DELETE')
     AND (SELECT bool_and(relrowsecurity) FROM pg_class
           WHERE oid IN ('event_ctis_settings'::regclass, 'ctis_column_memory'::regclass, 'ctis_cell_overrides'::regclass))),
  (2, '權限：anon 讀不到 students.ctis_student_id／origin_host_student_id（學員姓名照常可讀）',
     NOT has_column_privilege('anon', 'students', 'ctis_student_id', 'SELECT')
     AND NOT has_column_privilege('anon', 'students', 'origin_host_student_id', 'SELECT')
     AND has_column_privilege('anon', 'students', 'name', 'SELECT')),
  (3, '刪除報名時，它的手改格一起刪掉（另一筆報名的手改格保留）',
     (SELECT result FROM t WHERE step = 'before_delete')   = '3'::jsonb
     AND (SELECT result FROM t WHERE step = 'after_delete_a1') = '0'::jsonb
     AND (SELECT result FROM t WHERE step = 'after_delete_a2') = '1'::jsonb),
  (4, 'students.ctis_student_id 重複會被擋；沒填（NULL）的可以很多位',
     (SELECT result FROM t WHERE step = 'dup_blocked') = 'true'::jsonb
     AND (SELECT result FROM t WHERE step = 'null_many') = '2'::jsonb)
)
SELECT seq AS "順序", item AS "檢查項目",
       CASE WHEN ok THEN '✅' ELSE '❌' END AS "狀態"
  FROM checks
 ORDER BY seq;
