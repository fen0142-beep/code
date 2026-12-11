-- ############################################################################
-- ##                                                                        ##
-- ##   ⚠️⚠️⚠️  只能在【測試專案】跑！絕對不要在正式環境（PRODUCTION）跑！  ⚠️⚠️⚠️   ##
-- ##                                                                        ##
-- ##   本檔會真的執行 purge_expired_event_data(false)，                      ##
-- ##   會清除該專案「所有」已到保存期限活動的報名資料，不只是測試活動。       ##
-- ##   執行前先確認 Supabase 左上角不是寫 PRODUCTION。                        ##
-- ##                                                                        ##
-- ############################################################################
--
-- test_event_retention.sql（2026-12-07，活動報名個資保存期限測試）
-- 前提：已跑 rpc_events.sql 與 add_event_archive_and_retention.sql。
-- 做法：建 3 場測試活動（固定 UUID e7000000-…-00a／00b／00c）＋測試學員 ZZTEST01／ZZTEST02：
--   A：一般活動，4 年前結束   → 應清除
--   B：定期活動，4 個月前結束 → 應清除
--   C：一般活動，1 年前結束   → 完全不動
--   每場 2 筆假報名（1 筆本人＝義工、1 筆由 ZZTEST01 代報的訪客）＋1 筆功德主＋1 筆取消紀錄。
-- 跑完看最後一個結果表，全部 ✅ 才算通過。之後跑 test_event_retention_cleanup.sql 清掉測試資料。
-- 可重複執行（開頭會先清掉上一次的測試資料）。

-- ── 0. 清掉上次的測試資料 ───────────────────────────────────
DELETE FROM registration_changes WHERE event_id IN (
  'e7000000-0000-0000-0000-00000000000a', 'e7000000-0000-0000-0000-00000000000b', 'e7000000-0000-0000-0000-00000000000c');
DELETE FROM event_purge_log WHERE event_id IN (
  'e7000000-0000-0000-0000-00000000000a', 'e7000000-0000-0000-0000-00000000000b', 'e7000000-0000-0000-0000-00000000000c');
DELETE FROM events WHERE event_id IN (
  'e7000000-0000-0000-0000-00000000000a', 'e7000000-0000-0000-0000-00000000000b', 'e7000000-0000-0000-0000-00000000000c');
DELETE FROM student_classes WHERE student_id IN ('ZZTEST01', 'ZZTEST02');

-- ── 1. 測試學員 ─────────────────────────────────────────────
INSERT INTO students (student_id, name, active) VALUES
  ('ZZTEST01', '測試學員甲', true),
  ('ZZTEST02', '測試學員乙', true)
ON CONFLICT (student_id) DO NOTHING;
INSERT INTO student_classes (student_id, class_name, group_name) VALUES
  ('ZZTEST01', 'ZZ測試班', '第1組');

-- ── 2. 測試活動（日期用台北時間的今天往回推）───────────────
INSERT INTO events (event_id, name, date_start, date_end, status, is_recurring) VALUES
  ('e7000000-0000-0000-0000-00000000000a', 'ZZ測試_4年前一般活動',
     ((now() AT TIME ZONE 'Asia/Taipei')::date - interval '4 years')::date,
     ((now() AT TIME ZONE 'Asia/Taipei')::date - interval '4 years')::date, 'closed', false),
  ('e7000000-0000-0000-0000-00000000000b', 'ZZ測試_4個月前定期活動',
     ((now() AT TIME ZONE 'Asia/Taipei')::date - interval '4 months')::date,
     ((now() AT TIME ZONE 'Asia/Taipei')::date - interval '4 months')::date, 'closed', true),
  ('e7000000-0000-0000-0000-00000000000c', 'ZZ測試_1年前一般活動',
     ((now() AT TIME ZONE 'Asia/Taipei')::date - interval '1 year')::date,
     ((now() AT TIME ZONE 'Asia/Taipei')::date - interval '1 year')::date, 'closed', false);

-- 身分別欄位（測 is_volunteer，也確認清除後欄位設定保留）
INSERT INTO event_fields (event_id, field_key, field_label, field_type, options, sort_order, required, dashboard_role)
SELECT e.id, 'identity', '身分別', 'radio', '["學員","義工"]'::jsonb, 1, true, 'identity'
  FROM (VALUES ('e7000000-0000-0000-0000-00000000000a'::uuid),
               ('e7000000-0000-0000-0000-00000000000b'::uuid),
               ('e7000000-0000-0000-0000-00000000000c'::uuid)) e(id);

-- 假報名：本人（義工）＋代報訪客（含姓名、電話）
INSERT INTO registrations (event_id, student_id, host_student_id, answers)
SELECT e.id, 'ZZTEST01', NULL, '{"identity":"義工"}'::jsonb
  FROM (VALUES ('e7000000-0000-0000-0000-00000000000a'::uuid),
               ('e7000000-0000-0000-0000-00000000000b'::uuid),
               ('e7000000-0000-0000-0000-00000000000c'::uuid)) e(id)
UNION ALL
SELECT e.id, NULL, 'ZZTEST01', '{"identity":"學員","guest_name":"測試訪客丙","guest_phone":"0900000000"}'::jsonb
  FROM (VALUES ('e7000000-0000-0000-0000-00000000000a'::uuid),
               ('e7000000-0000-0000-0000-00000000000b'::uuid),
               ('e7000000-0000-0000-0000-00000000000c'::uuid)) e(id);

-- 功德主
INSERT INTO event_donors (event_id, student_id, name)
SELECT e.id, 'ZZTEST02', '測試學員乙'
  FROM (VALUES ('e7000000-0000-0000-0000-00000000000a'::uuid),
               ('e7000000-0000-0000-0000-00000000000b'::uuid),
               ('e7000000-0000-0000-0000-00000000000c'::uuid)) e(id);

-- 取消紀錄
INSERT INTO registration_changes (event_id, event_name, student_name, change_type)
SELECT e.id, 'ZZ測試', '測試學員乙', 'cancelled'
  FROM (VALUES ('e7000000-0000-0000-0000-00000000000a'::uuid),
               ('e7000000-0000-0000-0000-00000000000b'::uuid),
               ('e7000000-0000-0000-0000-00000000000c'::uuid)) e(id);

-- ── 3. 預覽 → 記下筆數 → 正式清除 ──────────────────────────
DROP TABLE IF EXISTS _ret_test;
CREATE TEMP TABLE _ret_test (step text PRIMARY KEY, result jsonb);

INSERT INTO _ret_test SELECT 'dry', purge_expired_event_data(true);
INSERT INTO _ret_test SELECT 'after_dry', jsonb_build_object(
  'regs',    (SELECT count(*) FROM registrations        WHERE event_id::text LIKE 'e7000000-%'),
  'donors',  (SELECT count(*) FROM event_donors         WHERE event_id::text LIKE 'e7000000-%'),
  'changes', (SELECT count(*) FROM registration_changes WHERE event_id::text LIKE 'e7000000-%'),
  'snaps',   (SELECT count(*) FROM event_stats_snapshots WHERE event_id::text LIKE 'e7000000-%'),
  'purged',  (SELECT count(*) FROM events WHERE event_id::text LIKE 'e7000000-%' AND purged_at IS NOT NULL));
INSERT INTO _ret_test SELECT 'real', purge_expired_event_data(false);

-- ── 4. 檢查結果 ─────────────────────────────────────────────
WITH
d AS (SELECT result FROM _ret_test WHERE step = 'dry'),
ad AS (SELECT result FROM _ret_test WHERE step = 'after_dry'),
rl AS (SELECT result FROM _ret_test WHERE step = 'real'),
snap_a AS (SELECT snapshot FROM event_stats_snapshots WHERE event_id = 'e7000000-0000-0000-0000-00000000000a'),
checks(seq, item, ok) AS (VALUES
  (1, '預覽有列出 A（4 年前一般活動）',
     (SELECT result->'events' @> '[{"event_id":"e7000000-0000-0000-0000-00000000000a"}]' FROM d)),
  (2, '預覽有列出 B（4 個月前定期活動）',
     (SELECT result->'events' @> '[{"event_id":"e7000000-0000-0000-0000-00000000000b"}]' FROM d)),
  (3, '預覽沒有列出 C（1 年前一般活動）',
     NOT (SELECT result->'events' @> '[{"event_id":"e7000000-0000-0000-0000-00000000000c"}]' FROM d)),
  (4, '預覽的 A 將刪 2 筆報名、1 筆功德主',
     (SELECT result->'events' @> '[{"event_id":"e7000000-0000-0000-0000-00000000000a","will_delete":{"registrations":2,"event_donors":1}}]' FROM d)),
  (5, '預覽後沒有刪任何東西（報名 6、功德主 3、取消 3、快照 0、已清除 0）',
     (SELECT result = '{"regs":6,"donors":3,"changes":3,"snaps":0,"purged":0}'::jsonb FROM ad)),
  (6, '正式執行沒有錯誤',
     (SELECT jsonb_array_length(result->'errors') = 0 FROM rl)),
  (7, 'A、B 的報名、功德主、取消紀錄都清空',
     NOT EXISTS (SELECT 1 FROM registrations WHERE event_id IN ('e7000000-0000-0000-0000-00000000000a','e7000000-0000-0000-0000-00000000000b'))
     AND NOT EXISTS (SELECT 1 FROM event_donors WHERE event_id IN ('e7000000-0000-0000-0000-00000000000a','e7000000-0000-0000-0000-00000000000b'))
     AND NOT EXISTS (SELECT 1 FROM registration_changes WHERE event_id IN ('e7000000-0000-0000-0000-00000000000a','e7000000-0000-0000-0000-00000000000b'))),
  (8, 'A、B 的活動本身與動態欄位保留，purged_at 有值',
     (SELECT count(*) = 2 FROM events WHERE event_id IN ('e7000000-0000-0000-0000-00000000000a','e7000000-0000-0000-0000-00000000000b') AND purged_at IS NOT NULL)
     AND (SELECT count(*) = 2 FROM event_fields WHERE event_id IN ('e7000000-0000-0000-0000-00000000000a','e7000000-0000-0000-0000-00000000000b'))),
  (9, 'C 完全不動（報名 2、功德主 1、取消 1、purged_at 空）',
     (SELECT count(*) = 2 FROM registrations WHERE event_id = 'e7000000-0000-0000-0000-00000000000c')
     AND (SELECT count(*) = 1 FROM event_donors WHERE event_id = 'e7000000-0000-0000-0000-00000000000c')
     AND (SELECT count(*) = 1 FROM registration_changes WHERE event_id = 'e7000000-0000-0000-0000-00000000000c')
     AND (SELECT purged_at IS NULL FROM events WHERE event_id = 'e7000000-0000-0000-0000-00000000000c')),
  (10, 'A、B 有快照（C 已結束也補了快照）',
     (SELECT count(*) = 3 FROM event_stats_snapshots WHERE event_id::text LIKE 'e7000000-%')),
  (11, '快照不含姓名、電話、學員編號',
     NOT EXISTS (SELECT 1 FROM event_stats_snapshots
                  WHERE event_id::text LIKE 'e7000000-%'
                    AND (snapshot::text LIKE '%測試學員%' OR snapshot::text LIKE '%測試訪客%'
                         OR snapshot::text LIKE '%ZZTEST%' OR snapshot::text LIKE '%0900000000%'))),
  (12, 'A 快照內容正確（2 筆、1 位義工、代報訪客算在 ZZ測試班、取消 1、功德主 1）',
     (SELECT jsonb_array_length(snapshot->'rows') = 2
             AND snapshot->'rows' @> '[{"is_volunteer":true,"classes":["ZZ測試班"],"is_guest":false}]'
             AND snapshot->'rows' @> '[{"is_volunteer":false,"classes":["ZZ測試班"],"is_guest":true,"via_host":true}]'
             AND (snapshot->>'cancelled_count')::int = 1
             AND (snapshot->>'donor_count')::int = 1
             AND (snapshot->'roster_counts'->>'ZZ測試班')::int = 1
        FROM snap_a)),
  (13, 'purge_log 有 A、B 紀錄（retention 分別是 3 years／3 months），沒有 C',
     (SELECT retention = '3 years' FROM event_purge_log WHERE event_id = 'e7000000-0000-0000-0000-00000000000a')
     AND (SELECT retention = '3 months' FROM event_purge_log WHERE event_id = 'e7000000-0000-0000-0000-00000000000b')
     AND NOT EXISTS (SELECT 1 FROM event_purge_log WHERE event_id = 'e7000000-0000-0000-0000-00000000000c'))
)
SELECT seq AS "順序", item AS "檢查項目",
       CASE WHEN ok THEN '✅' ELSE '❌' END AS "狀態"
  FROM checks
 ORDER BY seq;
