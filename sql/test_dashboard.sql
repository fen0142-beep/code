-- ############################################################################
-- ##                                                                        ##
-- ##   ⚠️⚠️⚠️  只能在【測試專案 puyi-signup-test】跑！                     ##
-- ##          絕對不要在正式環境（nirvana1050408@gmail.com's Project）跑！  ##
-- ##                                                                        ##
-- ##   分辨方式：看 Supabase 左上角的「專案名稱」，                          ##
-- ##   不是看上方「main PRODUCTION」標籤（每個專案都有）。                   ##
-- ##                                                                        ##
-- ##   本檔會作廢該專案目前的分享看板網址（測 admin_regenerate_…）。         ##
-- ##                                                                        ##
-- ############################################################################
--
-- test_dashboard.sql（2026-12-07，綜合看板 第 1 批：資料庫函式測試）
-- 前提：已跑 add_dashboard_and_class_leaders.sql、rpc_dashboard.sql（以及 rpc_events.sql 的 snapshot_event_stats）。
-- 測試資料（全部是假名，固定編號，方便清除）：
--   學員 ZZDASH01～ZZDASH08（姓名「測試○○」）；班級「ZZ看板班」（第1組、第2組）、「ZZ看板二班」。
--   活動 d1000000-…-001～005：
--     001 進行中一般活動（有身分別欄位；去年對照＝004）
--     002 進行中多場次活動（場次 …0a1、…0a2；去年對照＝005，005 已清除個資、改讀快照）
--     003 定期活動、004 已結束、005 已封存 → 都不算「進行中」
-- 跑完看最後一個結果表，全部 ✅ 才算通過。之後跑 test_dashboard_cleanup.sql 清掉測試資料。
-- 可重複執行（開頭會先清掉上一次的測試資料）。

-- ── 0. 清掉上次的測試資料 ───────────────────────────────────
DELETE FROM registration_changes WHERE event_id::text LIKE 'd1000000-%';
DELETE FROM events WHERE event_id::text LIKE 'd1000000-%';
DELETE FROM class_leaders WHERE student_id LIKE 'ZZDASH%';
DELETE FROM student_classes WHERE student_id LIKE 'ZZDASH%';
DELETE FROM students WHERE student_id LIKE 'ZZDASH%';

-- ── 1. 測試學員、班級、幹部 ─────────────────────────────────
INSERT INTO students (student_id, name, active) VALUES
  ('ZZDASH01', '測試甲乙', true),   -- ZZ看板班 第1組；班長
  ('ZZDASH02', '測試丙丁', true),   -- ZZ看板班 第1組；第1組學長；自己取消兩次、代報一位訪客
  ('ZZDASH03', '測試戊己', true),   -- ZZ看板班 第2組；取消後又報名回來
  ('ZZDASH04', '測試庚辛', true),   -- ZZ看板班 第2組＋ZZ看板二班（跨班）
  ('ZZDASH05', '測試壬癸', true),   -- ZZ看板二班（別班）
  ('ZZDASH06', '測試子丑', true),   -- 有 ZZ看板班 班長職務，但已不在該班
  ('ZZDASH07', '測試寅卯', true),   -- 沒有班、沒有職務；取消未回來
  ('ZZDASH08', '測試辰巳', true);   -- 職務對應的班已不存在
INSERT INTO student_classes (student_id, class_name, group_name) VALUES
  ('ZZDASH01', 'ZZ看板班', '第1組'),
  ('ZZDASH02', 'ZZ看板班', '第1組'),
  ('ZZDASH03', 'ZZ看板班', '第2組'),
  ('ZZDASH04', 'ZZ看板班', '第2組'),
  ('ZZDASH04', 'ZZ看板二班', NULL),
  ('ZZDASH05', 'ZZ看板二班', NULL),
  ('ZZDASH06', 'ZZ看板二班', NULL),
  ('ZZDASH08', 'ZZ看板二班', NULL);
INSERT INTO class_leaders (student_id, class_name, group_name) VALUES
  ('ZZDASH01', 'ZZ看板班', NULL),
  ('ZZDASH02', 'ZZ看板班', '第1組'),
  ('ZZDASH06', 'ZZ看板班', NULL),
  ('ZZDASH08', 'ZZ不存在班', NULL);

-- ── 2. 測試活動 ─────────────────────────────────────────────
INSERT INTO events (event_id, name, date_start, date_end, status, is_recurring, multi_session, archived_at) VALUES
  ('d1000000-0000-0000-0000-000000000004', 'ZZ看板活動四（已結束）',
     (now() AT TIME ZONE 'Asia/Taipei')::date - 3, (now() AT TIME ZONE 'Asia/Taipei')::date - 1, 'active', false, false, NULL),
  ('d1000000-0000-0000-0000-000000000005', 'ZZ看板活動五（已封存）',
     (now() AT TIME ZONE 'Asia/Taipei')::date + 5, (now() AT TIME ZONE 'Asia/Taipei')::date + 5, 'active', false, false, now()),
  ('d1000000-0000-0000-0000-000000000001', 'ZZ看板活動一',
     (now() AT TIME ZONE 'Asia/Taipei')::date + 10, (now() AT TIME ZONE 'Asia/Taipei')::date + 10, 'active', false, false, NULL),
  ('d1000000-0000-0000-0000-000000000002', 'ZZ看板活動二（多場次）',
     (now() AT TIME ZONE 'Asia/Taipei')::date + 10, (now() AT TIME ZONE 'Asia/Taipei')::date + 11, 'active', false, true, NULL),
  ('d1000000-0000-0000-0000-000000000003', 'ZZ看板活動三（定期）',
     (now() AT TIME ZONE 'Asia/Taipei')::date + 3, (now() AT TIME ZONE 'Asia/Taipei')::date + 3, 'active', true, false, NULL);

UPDATE events SET target_count = 20, volunteer_ratio = 6,
                  compare_event_id = 'd1000000-0000-0000-0000-000000000004'
 WHERE event_id = 'd1000000-0000-0000-0000-000000000001';
UPDATE events SET compare_event_id = 'd1000000-0000-0000-0000-000000000005'
 WHERE event_id = 'd1000000-0000-0000-0000-000000000002';
-- 005 模擬已清除個資：purged_at 有值＋快照（2 筆），registrations 仍留 1 筆，用來確認對照是讀快照
UPDATE events SET purged_at = now() WHERE event_id = 'd1000000-0000-0000-0000-000000000005';
INSERT INTO event_stats_snapshots (event_id, schema_version, snapshot) VALUES
  ('d1000000-0000-0000-0000-000000000005', 1, jsonb_build_object(
     'generated_at', now(),
     'rows', jsonb_build_array(
        jsonb_build_object('classes', '[]'::jsonb, 'registered_at', now() - interval '20 days'),
        jsonb_build_object('classes', '[]'::jsonb, 'registered_at', now() - interval '19 days')),
     'roster_counts', '{}'::jsonb, 'cancelled_count', 0, 'donor_count', 0));

INSERT INTO event_fields (event_id, field_key, field_label, field_type, options, sort_order, required, dashboard_role) VALUES
  ('d1000000-0000-0000-0000-000000000001', 'identity', '身分別', 'radio', '["信眾","義工"]'::jsonb, 1, true, 'identity');

INSERT INTO event_sessions (session_id, event_id, date, time_period, dharma_name, sort_order) VALUES
  ('d1000000-0000-0000-0000-0000000000a1', 'd1000000-0000-0000-0000-000000000002',
     (now() AT TIME ZONE 'Asia/Taipei')::date + 10, 'morning', 'ZZ第一場', 1),
  ('d1000000-0000-0000-0000-0000000000a2', 'd1000000-0000-0000-0000-000000000002',
     (now() AT TIME ZONE 'Asia/Taipei')::date + 11, 'morning', 'ZZ第二場', 2);

-- ── 3. 報名 ─────────────────────────────────────────────────
INSERT INTO registrations (event_id, student_id, host_student_id, answers) VALUES
  ('d1000000-0000-0000-0000-000000000001', 'ZZDASH01', NULL, '{"identity":"義工"}'),
  ('d1000000-0000-0000-0000-000000000001', 'ZZDASH03', NULL, '{"identity":"信眾"}'),
  ('d1000000-0000-0000-0000-000000000001', 'ZZDASH04', NULL, '{"identity":"信眾"}'),
  ('d1000000-0000-0000-0000-000000000001', 'ZZDASH05', NULL, '{"identity":"信眾"}'),
  ('d1000000-0000-0000-0000-000000000001', NULL, 'ZZDASH02',
     '{"identity":"信眾","guest_name":"測試訪客午未","host_name":"測試丙丁","guest_phone":"0911111111"}'),
  ('d1000000-0000-0000-0000-000000000002', 'ZZDASH01', NULL,
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"}]}'),
  ('d1000000-0000-0000-0000-000000000002', 'ZZDASH03', NULL,
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"},{"session_id":"d1000000-0000-0000-0000-0000000000a2"}]}'),
  ('d1000000-0000-0000-0000-000000000003', 'ZZDASH01', NULL, '{}'),
  ('d1000000-0000-0000-0000-000000000004', 'ZZDASH01', NULL, '{}'),
  ('d1000000-0000-0000-0000-000000000005', 'ZZDASH01', NULL, '{}');

-- ── 4. 異動紀錄（淨取消情境）────────────────────────────────
INSERT INTO registration_changes (event_id, event_name, student_name, student_id, host_student_id, change_type, old_answers, new_answers, changed_at) VALUES
  -- 活動一
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試寅卯', 'ZZDASH07', NULL, 'created',   NULL, '{}', now() - interval '5 days'),
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試寅卯', 'ZZDASH07', NULL, 'cancelled', '{}', NULL, now() - interval '3 days'),  -- 取消未回來 → 1
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試戊己', 'ZZDASH03', NULL, 'cancelled', '{}', NULL, now() - interval '4 days'),  -- 取消後重報 → 0
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試丙丁', 'ZZDASH02', NULL, 'created',   NULL, '{}', now() - interval '7 days'),
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試丙丁', 'ZZDASH02', NULL, 'cancelled', '{}', NULL, now() - interval '6 days'),
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試丙丁', 'ZZDASH02', NULL, 'created',   NULL, '{}', now() - interval '5 days'),
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試丙丁', 'ZZDASH02', NULL, 'cancelled', '{}', NULL, now() - interval '2 days'),  -- 取消兩次 → 1
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試無名氏', NULL,     NULL, 'cancelled', '{}', NULL, now() - interval '2 days'),  -- 舊紀錄對不到人 → 1（無法分班）
  ('d1000000-0000-0000-0000-000000000001', 'ZZ', '測試戊己',   NULL,     NULL, 'cancelled', '{}', NULL, now() - interval '9 days'),  -- 舊紀錄、同名者目前有報名 → 0
  -- 活動二（多場次）
  ('d1000000-0000-0000-0000-000000000002', 'ZZ', '測試甲乙', 'ZZDASH01', NULL, 'created', NULL,
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"},{"session_id":"d1000000-0000-0000-0000-0000000000a2"}]}', now() - interval '5 days'),
  ('d1000000-0000-0000-0000-000000000002', 'ZZ', '測試甲乙', 'ZZDASH01', NULL, 'modified',
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"},{"session_id":"d1000000-0000-0000-0000-0000000000a2"}]}',
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"}]}', now() - interval '2 days'),           -- 移除第二場 → 第二場 1
  ('d1000000-0000-0000-0000-000000000002', 'ZZ', '測試戊己', 'ZZDASH03', NULL, 'created', NULL,
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"},{"session_id":"d1000000-0000-0000-0000-0000000000a2"}]}', now() - interval '5 days'),
  ('d1000000-0000-0000-0000-000000000002', 'ZZ', '測試戊己', 'ZZDASH03', NULL, 'modified',
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"},{"session_id":"d1000000-0000-0000-0000-0000000000a2"}]}',
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"}]}', now() - interval '4 days'),
  ('d1000000-0000-0000-0000-000000000002', 'ZZ', '測試戊己', 'ZZDASH03', NULL, 'modified',
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"}]}',
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"},{"session_id":"d1000000-0000-0000-0000-0000000000a2"}]}', now() - interval '3 days'),  -- 移除後加回 → 0
  ('d1000000-0000-0000-0000-000000000002', 'ZZ', '測試庚辛', 'ZZDASH04', NULL, 'created', NULL,
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"},{"session_id":"d1000000-0000-0000-0000-0000000000a2"}]}', now() - interval '5 days'),
  ('d1000000-0000-0000-0000-000000000002', 'ZZ', '測試庚辛', 'ZZDASH04', NULL, 'cancelled',
     '{"sessions":[{"session_id":"d1000000-0000-0000-0000-0000000000a1"},{"session_id":"d1000000-0000-0000-0000-0000000000a2"}]}', NULL, now() - interval '1 day');  -- 整筆取消 → 1

-- ── 5. 執行函式、把結果存起來 ───────────────────────────────
DROP TABLE IF EXISTS _dash_test;
CREATE TEMP TABLE _dash_test (step text PRIMARY KEY, result jsonb);

SELECT snapshot_event_stats('d1000000-0000-0000-0000-000000000001');  -- 拿來和看板 rows 比對

INSERT INTO _dash_test VALUES
  ('nc1',   dashboard_net_cancels('d1000000-0000-0000-0000-000000000001')),
  ('nc2',   dashboard_net_cancels('d1000000-0000-0000-0000-000000000002')),
  ('data1', dashboard_event_data('d1000000-0000-0000-0000-000000000001')),
  ('k01',   kiosk_get_leader_overview('ZZDASH01')),
  ('k02',   kiosk_get_leader_overview(' ZZDASH02 ')),
  ('k06',   kiosk_get_leader_overview('ZZDASH06')),
  ('k07',   kiosk_get_leader_overview('ZZDASH07')),
  ('k08',   kiosk_get_leader_overview('ZZDASH08')),
  ('mask',  jsonb_build_object('a', mask_name('王明'), 'b', mask_name('王小明'), 'c', mask_name('歐陽小明'),
                               'd', mask_name('王'), 'e', mask_name(NULL)));

DO $$
DECLARE
  v_ok    boolean;
  v_link1 jsonb;
  v_link2 jsonb;
BEGIN
  -- 非管理員（義工）
  PERFORM set_config('request.jwt.claims', '{"role":"authenticated","app_metadata":{"role":"volunteer"}}', true);
  BEGIN
    PERFORM admin_get_dashboard('d1000000-0000-0000-0000-000000000001');
    v_ok := false;
  EXCEPTION WHEN OTHERS THEN v_ok := true;
  END;
  INSERT INTO _dash_test VALUES ('vol_get_blocked', to_jsonb(v_ok));
  BEGIN
    PERFORM admin_regenerate_dashboard_share_link();
    v_ok := false;
  EXCEPTION WHEN OTHERS THEN v_ok := true;
  END;
  INSERT INTO _dash_test VALUES ('vol_regen_blocked', to_jsonb(v_ok));

  -- 管理員
  PERFORM set_config('request.jwt.claims', '{"role":"authenticated","app_metadata":{"role":"admin"}}', true);
  INSERT INTO _dash_test VALUES ('admin1', admin_get_dashboard('d1000000-0000-0000-0000-000000000001'));
  INSERT INTO _dash_test VALUES ('admin2', admin_get_dashboard('d1000000-0000-0000-0000-000000000002'));
  v_link1 := admin_regenerate_dashboard_share_link();
  INSERT INTO _dash_test VALUES ('link1', v_link1);
  INSERT INTO _dash_test VALUES ('list1',  public_dashboard_list(v_link1->>'token'));
  INSERT INTO _dash_test VALUES ('pub1',   public_dashboard_event(v_link1->>'token', 'd1000000-0000-0000-0000-000000000001'));
  INSERT INTO _dash_test VALUES ('pub3',   public_dashboard_event(v_link1->>'token', 'd1000000-0000-0000-0000-000000000003'));
  INSERT INTO _dash_test VALUES ('pub4',   public_dashboard_event(v_link1->>'token', 'd1000000-0000-0000-0000-000000000004'));
  INSERT INTO _dash_test VALUES ('pub5',   public_dashboard_event(v_link1->>'token', 'd1000000-0000-0000-0000-000000000005'));
  INSERT INTO _dash_test VALUES ('bogus',  public_dashboard_list('不存在的token'));
  v_link2 := admin_regenerate_dashboard_share_link();
  INSERT INTO _dash_test VALUES ('link2', v_link2);
  INSERT INTO _dash_test VALUES ('list_old', public_dashboard_list(v_link1->>'token'));
  INSERT INTO _dash_test VALUES ('pub_old',  public_dashboard_event(v_link1->>'token', 'd1000000-0000-0000-0000-000000000001'));
  INSERT INTO _dash_test VALUES ('list_new', public_dashboard_list(v_link2->>'token'));

  PERFORM set_config('request.jwt.claims', '', true);
END $$;

-- ── 6. 檢查結果 ─────────────────────────────────────────────
WITH
t AS (SELECT step, result FROM _dash_test),
nc1 AS (SELECT result r FROM t WHERE step = 'nc1'),
nc2 AS (SELECT result r FROM t WHERE step = 'nc2'),
d1  AS (SELECT result r FROM t WHERE step = 'data1'),
k01 AS (SELECT result r FROM t WHERE step = 'k01'),
k02 AS (SELECT result r FROM t WHERE step = 'k02'),
k01e1 AS (SELECT ev FROM k01, jsonb_array_elements(r->'roles'->0->'events') ev
           WHERE ev->>'event_id' = 'd1000000-0000-0000-0000-000000000001'),
k01e2 AS (SELECT ev FROM k01, jsonb_array_elements(r->'roles'->0->'events') ev
           WHERE ev->>'event_id' = 'd1000000-0000-0000-0000-000000000002'),
k02e1 AS (SELECT ev FROM k02, jsonb_array_elements(r->'roles'->0->'events') ev
           WHERE ev->>'event_id' = 'd1000000-0000-0000-0000-000000000001'),
snap AS (SELECT snapshot FROM event_stats_snapshots WHERE event_id = 'd1000000-0000-0000-0000-000000000001'),
pii AS (SELECT unnest(ARRAY['測試甲乙','測試丙丁','測試戊己','測試庚辛','測試壬癸','測試子丑','測試寅卯','測試辰巳','測試訪客午未','測試無名氏','ZZDASH','0911111111']) AS w),   -- 測試用的姓名、學員編號、電話
kev AS (SELECT t.step, ev FROM t, jsonb_array_elements(t.result->'roles') rl, jsonb_array_elements(rl->'events') ev
         WHERE t.step LIKE 'k0%' AND ev->>'event_id' LIKE 'd1000000-%'),
checks(seq, item, ok) AS (VALUES
  -- 遮名
  (1, 'mask_name：王明→王○、王小明→王○明、歐陽小明→歐○○明、單字原樣、NULL→NULL',
     (SELECT result = '{"a":"王○","b":"王○明","c":"歐○○明","d":"王","e":null}'::jsonb FROM t WHERE step = 'mask')),
  -- 淨取消
  (2, '淨取消（活動一）共 3 位：取消未回來、取消兩次（算 1）、對不到人的舊紀錄；取消後重報、同名重報不算',
     (SELECT jsonb_array_length(r) = 3 FROM nc1)),
  (3, '取消兩次只算 1：ZZ看板班 第1組 的淨取消剛好 1 位，且有 created_at',
     (SELECT count(*) = 1 AND bool_and(el->>'created_at' IS NOT NULL)
        FROM nc1, jsonb_array_elements(r) el WHERE el->'groups'->>'ZZ看板班' = '第1組')),
  (4, '取消後重報不算：ZZ看板班 第2組 沒有淨取消',
     NOT EXISTS (SELECT 1 FROM nc1, jsonb_array_elements(r) el WHERE el->'groups'->>'ZZ看板班' = '第2組')),
  (5, '舊紀錄對不到人：只有 1 位 unmatched、classes 為空；同名有報名的舊紀錄不算',
     (SELECT count(*) = 1 FROM nc1, jsonb_array_elements(r) el
       WHERE (el->>'unmatched')::boolean AND jsonb_array_length(el->'classes') = 0)),
  (6, '多場次：移除第二場 → 第二場 1 位；移除後加回 → 0；整筆取消 → 1 位（記得原本兩場）',
     (SELECT jsonb_array_length(r) = 2 FROM nc2)
     AND (SELECT count(*) = 1 FROM nc2, jsonb_array_elements(r) el
           WHERE el->'session_ids' = '["d1000000-0000-0000-0000-0000000000a2"]'::jsonb)
     AND (SELECT count(*) = 1 FROM nc2, jsonb_array_elements(r) el
           WHERE jsonb_array_length(el->'session_ids') = 0
             AND el->'cancelled_session_ids' @> '["d1000000-0000-0000-0000-0000000000a1","d1000000-0000-0000-0000-0000000000a2"]'::jsonb)),
  (7, '淨取消不含姓名與學員編號',
     NOT EXISTS (SELECT 1 FROM nc1, pii WHERE nc1.r::text LIKE '%' || pii.w || '%')
     AND NOT EXISTS (SELECT 1 FROM nc2, pii WHERE nc2.r::text LIKE '%' || pii.w || '%')),
  -- 看板資料
  (8, '看板 rows 去掉 is_member 後，與 snapshot_event_stats() 的 rows 完全相同',
     (SELECT (SELECT jsonb_agg(el - 'is_member' ORDER BY (el - 'is_member')::text) FROM jsonb_array_elements(d1.r->'rows') el)
           = (SELECT jsonb_agg(el ORDER BY el::text) FROM jsonb_array_elements(snap.snapshot->'rows') el)
        FROM d1, snap)),
  (9, '看板 rows：5 筆，在籍 4 筆、代報訪客算 ZZ看板班、1 位義工；roster ZZ看板班 4 人（第1組 2）',
     (SELECT jsonb_array_length(r->'rows') = 5
             AND (SELECT count(*) FROM jsonb_array_elements(r->'rows') el WHERE (el->>'is_member')::boolean) = 4
             AND r->'rows' @> '[{"classes":["ZZ看板班"],"is_guest":true,"via_host":true,"is_member":false}]'
             AND (SELECT count(*) FROM jsonb_array_elements(r->'rows') el WHERE (el->>'is_volunteer')::boolean) = 1
             AND (r->'roster'->'ZZ看板班'->>'total')::int = 4
             AND (r->'roster'->'ZZ看板班'->'groups'->>'第1組')::int = 2
             AND (r->'event'->>'has_identity_field')::boolean
        FROM d1)),
  -- 刷卡頁
  (10, '刷卡：非幹部 roles 空',
     (SELECT result->'roles' = '[]'::jsonb FROM t WHERE step = 'k07')),
  (11, '刷卡：班長只看到進行中活動（一、二），看不到定期／已結束／已封存',
     (SELECT jsonb_array_length(r->'roles') = 1 AND r->'roles'->0->>'role' = 'class_leader'
             AND (SELECT array_agg(ev->>'event_id' ORDER BY ev->>'event_id') FROM jsonb_array_elements(r->'roles'->0->'events') ev
                   WHERE ev->>'event_id' LIKE 'd1000000-%')
                 = ARRAY['d1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002']
        FROM k01)),
  (12, '刷卡：班長看整班（4 筆含跨班與代報親友、在籍 4、各組在籍、淨取消 1）',
     (SELECT jsonb_array_length(ev->'registrations') = 4
             AND (ev->>'roster_count')::int = 4
             AND ev->'group_rosters' = '{"第1組":2,"第2組":2}'::jsonb
             AND (ev->>'net_cancel_count')::int = 1
        FROM k01e1)),
  (13, '刷卡：多場次各場次淨取消（第一場 1、第二場 2），整筆淨取消 1',
     (SELECT (ev->>'net_cancel_count')::int = 1
             AND (ev->'session_net_cancel_counts'->>'d1000000-0000-0000-0000-0000000000a1')::int = 1
             AND (ev->'session_net_cancel_counts'->>'d1000000-0000-0000-0000-0000000000a2')::int = 2
        FROM k01e2)),
  (14, '刷卡：學長只看自己組（第1組 2 筆：本組學員＋本組代報的親友，名字已遮）',
     (SELECT r->'roles'->0->>'role' = 'group_leader' AND r->'roles'->0->>'group_name' = '第1組' FROM k02)
     AND (SELECT jsonb_array_length(ev->'registrations') = 2
                 AND ev->'registrations' @> '[{"masked_name":"測○○乙","group_name":"第1組"}]'
                 AND ev->'registrations' @> '[{"masked_name":"測○○○○未","group_name":"第1組"}]'
                 AND (ev->>'roster_count')::int = 2
                 AND ev->'group_rosters' = 'null'::jsonb
            FROM k02e1)),
  (15, '刷卡：看不到別班（班長、學長的資料都沒有 ZZ看板二班 學員）',
     (SELECT r::text NOT LIKE '%測○○癸%' FROM k01) AND (SELECT r::text NOT LIKE '%測○○癸%' AND r::text NOT LIKE '%測○○辛%' FROM k02)),
  (16, '刷卡：幹部已不在此班 → 不回傳；職務的班已不存在 → 列在 missing_roles',
     (SELECT result = '{"roles":[],"missing_roles":[]}'::jsonb FROM t WHERE step = 'k06')
     AND (SELECT result->'roles' = '[]'::jsonb
                 AND result->'missing_roles' = '[{"class_name":"ZZ不存在班","group_name":null}]'::jsonb
            FROM t WHERE step = 'k08')),
  (17, '刷卡：JSON 不含完整姓名、學員編號、電話、LINE、answers',
     (SELECT count(*) > 0 FROM kev)
     AND NOT EXISTS (SELECT 1 FROM kev, pii WHERE kev.ev::text LIKE '%' || pii.w || '%')
     AND NOT EXISTS (SELECT 1 FROM t WHERE step LIKE 'k0%'
                   AND (result::text LIKE '%"phone"%' OR result::text LIKE '%line_user_id%'
                        OR result::text LIKE '%"answers"%' OR result::text LIKE '%"student_id"%'))),
  -- 分享看板
  (18, '分享：清單只列進行中活動（一、二）',
     (SELECT (result->>'valid')::boolean
             AND (SELECT array_agg(ev->>'event_id' ORDER BY ev->>'event_id')
                    FROM jsonb_array_elements(result->'events') ev
                   WHERE ev->>'event_id' LIKE 'd1000000-%')
                 = ARRAY['d1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002']
        FROM t WHERE step = 'list1')),
  (19, '分享：單場資料有效、跨班人數 ZZ看板班 1／ZZ看板二班 1、有去年對照',
     (SELECT (result->>'valid')::boolean
             AND result->'cross_class_counts' = '{"ZZ看板班":1,"ZZ看板二班":1}'::jsonb
             AND jsonb_array_length(result->'compare'->'registered_at') = 1
             AND result->'cross_class' IS NULL
        FROM t WHERE step = 'pub1')),
  (20, '分享：JSON 不含任何姓名、學員編號、電話',
     NOT EXISTS (SELECT 1 FROM t, pii WHERE t.step IN ('pub1', 'list1') AND t.result::text LIKE '%' || pii.w || '%')),
  (21, '分享：定期／已結束／已封存活動 → valid false；不存在的 token → valid false',
     (SELECT bool_and(result = '{"valid":false}'::jsonb) FROM t WHERE step IN ('pub3', 'pub4', 'pub5', 'bogus'))),
  (22, '分享：作廢後舊網址 valid false，新網址可用；同時只有一條有效',
     (SELECT bool_and(result = '{"valid":false}'::jsonb) FROM t WHERE step IN ('list_old', 'pub_old'))
     AND (SELECT (result->>'valid')::boolean FROM t WHERE step = 'list_new')
     AND (SELECT count(*) = 1 FROM dashboard_share_links WHERE revoked_at IS NULL)),
  -- 管理員
  (23, '管理員檢查：義工呼叫 admin_get_dashboard／admin_regenerate_dashboard_share_link 會失敗',
     (SELECT bool_and((result)::text = 'true') FROM t WHERE step IN ('vol_get_blocked', 'vol_regen_blocked'))),
  (24, '後台看板：跨班名單（兩班都列出測試庚辛）、去年對照讀報名（1 筆）',
     (SELECT result->'cross_class' = '{"ZZ看板班":["測試庚辛"],"ZZ看板二班":["測試庚辛"]}'::jsonb
             AND result->'compare'->>'name' = 'ZZ看板活動四（已結束）'
             AND jsonb_array_length(result->'compare'->'registered_at') = 1
        FROM t WHERE step = 'admin1')),
  (25, '後台看板：對照活動已清除個資 → 改讀快照（2 筆，不是 registrations 的 1 筆）',
     (SELECT jsonb_array_length(result->'compare'->'registered_at') = 2 FROM t WHERE step = 'admin2')),
  -- 權限
  (26, '權限：內部函式 anon／authenticated 都不能直接呼叫；公開函式 anon 可呼叫；admin_* anon 不能呼叫',
     NOT has_function_privilege('anon', 'dashboard_event_data(uuid)', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'dashboard_event_data(uuid)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'dashboard_net_cancels(uuid)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'mask_name(text)', 'EXECUTE')
     AND has_function_privilege('anon', 'public_dashboard_list(text)', 'EXECUTE')
     AND has_function_privilege('anon', 'public_dashboard_event(text,uuid)', 'EXECUTE')
     AND has_function_privilege('anon', 'kiosk_get_leader_overview(text)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'admin_get_dashboard(uuid)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'admin_regenerate_dashboard_share_link()', 'EXECUTE')
     AND has_function_privilege('authenticated', 'admin_get_dashboard(uuid)', 'EXECUTE')),
  (27, '權限：anon 不能讀寫 class_leaders、dashboard_share_links；authenticated 對分享網址只能讀',
     NOT has_table_privilege('anon', 'class_leaders', 'SELECT')
     AND NOT has_table_privilege('anon', 'dashboard_share_links', 'SELECT')
     AND has_table_privilege('authenticated', 'dashboard_share_links', 'SELECT')
     AND NOT has_table_privilege('authenticated', 'dashboard_share_links', 'INSERT')
     AND has_table_privilege('authenticated', 'class_leaders', 'INSERT'))
)
SELECT seq AS "順序", item AS "檢查項目",
       CASE WHEN ok THEN '✅' ELSE '❌' END AS "狀態"
  FROM checks
 ORDER BY seq;
