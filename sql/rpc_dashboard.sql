-- ============================================================
-- rpc_dashboard.sql（2026-12-07 建立，綜合看板 第 1 批）
-- 職責：綜合看板（後台推動看板、分享看板、刷卡頁「我負責的班級」）資料庫函式主檔。
--   本檔是下列函式唯一主檔，往後只在這裡原地修改；GRANT／REVOKE 寫在各函式定義旁邊。
--
--   內部用（不開放 anon／authenticated，只給本檔其他函式呼叫）：
--     mask_name(text)                       姓名遮字（王明→王○、王小明→王○明）
--     dashboard_session_ids(jsonb)          從 answers 取出場次 id 陣列
--     dashboard_is_in_progress(uuid)        「進行中一般活動」判斷（2-3、2-4、2-6 共用）
--     dashboard_event_rows(uuid)            每筆有效報名一列（格式同 snapshot_event_stats 的 rows，另加 is_member）
--     dashboard_net_cancels(uuid)           淨取消（取消後沒再報名回來；2-1、2-6 共用）
--     dashboard_roster()                    各班／各組在籍人數
--     dashboard_compare(uuid)               去年對照活動的報名時間（已清除個資時改讀快照）
--     dashboard_event_data(uuid)            看板資料（event、sessions、rows、net_cancels、roster）
--   開放：
--     admin_get_dashboard(uuid)                    authenticated（函式內檢查管理員）
--     admin_regenerate_dashboard_share_link()      authenticated（函式內檢查管理員）
--     public_dashboard_list(text)                  anon、authenticated（分享看板：活動清單）
--     public_dashboard_event(text, uuid)           anon、authenticated（分享看板：單場資料，不含任何姓名）
--     kiosk_get_leader_overview(text)              anon、authenticated（刷卡頁幹部區，只給遮名）
--
-- 個資原則：回傳 JSON 一律用 jsonb_build_object 明確組欄位，不用 SELECT * 或 to_jsonb(整列)。
--   分享看板零姓名／學員編號；刷卡頁只給遮一字的姓名；只有 admin_get_dashboard 給跨班學員姓名。
-- 前置：add_dashboard_and_class_leaders.sql（先跑）、add_event_archive_and_retention.sql。
-- 可安全重跑：CREATE OR REPLACE。
-- ============================================================


-- ============================================================
-- mask_name(p)：1 字原樣；2 字→首字＋○；3 字以上→首字＋(字數−2)個○＋末字；NULL 回 NULL
-- ============================================================
CREATE OR REPLACE FUNCTION mask_name(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
           WHEN p IS NULL THEN NULL
           WHEN char_length(p) <= 1 THEN p
           WHEN char_length(p) = 2 THEN left(p, 1) || '○'
           ELSE left(p, 1) || repeat('○', char_length(p) - 2) || right(p, 1)
         END
$$;

REVOKE EXECUTE ON FUNCTION mask_name(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION mask_name(text) FROM anon, authenticated;


-- ============================================================
-- dashboard_session_ids(answers)：answers.sessions 陣列裡的 session_id（沒有就空陣列）
-- 寫法與 snapshot_event_stats() 的 session_ids 相同。
-- ============================================================
CREATE OR REPLACE FUNCTION dashboard_session_ids(p_answers jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT jsonb_agg(el->>'session_id')
                     FROM jsonb_array_elements(
                            CASE WHEN jsonb_typeof(p_answers->'sessions') = 'array'
                                 THEN p_answers->'sessions' ELSE '[]'::jsonb END) el
                    WHERE el->>'session_id' IS NOT NULL), '[]'::jsonb)
$$;

REVOKE EXECUTE ON FUNCTION dashboard_session_ids(jsonb) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION dashboard_session_ids(jsonb) FROM anon, authenticated;


-- ============================================================
-- dashboard_is_in_progress(event_id)：進行中的一般活動
--   status='active'、is_recurring 不為 true、結束日（date_end，沒有用 date_start）≥ 台北今天、
--   未封存、排除 canary 監控活動。
-- ============================================================
CREATE OR REPLACE FUNCTION dashboard_is_in_progress(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM events e
     WHERE e.event_id = p_event_id
       AND e.status = 'active'
       AND e.is_recurring IS NOT TRUE
       AND COALESCE(e.date_end, e.date_start) >= (now() AT TIME ZONE 'Asia/Taipei')::date
       AND e.archived_at IS NULL
       AND e.event_id <> 'ca000000-0000-0000-0000-000000000001'::uuid
  )
$$;

REVOKE EXECUTE ON FUNCTION dashboard_is_in_progress(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION dashboard_is_in_progress(uuid) FROM anon, authenticated;


-- ============================================================
-- dashboard_event_rows(event_id)：每筆有效報名一列（不含姓名、學員編號、answers）
--   組法與 rpc_events.sql 的 snapshot_event_stats() rows 完全相同（classes、groups、is_volunteer、
--   is_guest、via_host、session_ids、registered_at），另加 is_member。
--   ⚠️ 改這裡的判斷規則時，snapshot_event_stats() 也要同步改（test_dashboard.sql 第 3 項會比對兩邊）。
--   is_member：本人是在籍學員（students.active 且有班級）。非在籍學員（A 開頭自動編號，沒有班級）
--     雖然 active=true，但不算在籍，歸「非在籍學員」。
-- ============================================================
CREATE OR REPLACE FUNCTION dashboard_event_rows(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_identity_key text;
  v_rows         jsonb;
BEGIN
  SELECT ef.field_key INTO v_identity_key
    FROM event_fields ef
   WHERE ef.event_id = p_event_id AND ef.dashboard_role = 'identity'
   ORDER BY ef.sort_order
   LIMIT 1;
  v_identity_key := COALESCE(v_identity_key, 'identity');

  WITH own AS (
    SELECT sc.student_id, sc.class_name, sc.group_name
      FROM student_classes sc
      JOIN students s ON s.student_id = sc.student_id AND s.active
  ),
  r AS (
    SELECT reg.student_id, reg.host_student_id, reg.answers, reg.registered_at,
           CASE
             WHEN reg.student_id IS NOT NULL
                  AND EXISTS (SELECT 1 FROM own o WHERE o.student_id = reg.student_id)
               THEN reg.student_id
             WHEN reg.host_student_id IS NOT NULL
               THEN reg.host_student_id
           END AS class_owner
      FROM registrations reg
     WHERE reg.event_id = p_event_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'classes', COALESCE((SELECT jsonb_agg(DISTINCT o.class_name)
                                  FROM own o WHERE o.student_id = r.class_owner), '[]'::jsonb),
           'groups',  COALESCE((SELECT jsonb_object_agg(o.class_name, o.group_name)
                                  FROM own o
                                 WHERE o.student_id = r.class_owner
                                   AND o.group_name IS NOT NULL), '{}'::jsonb),
           'is_volunteer', COALESCE(r.answers->>v_identity_key = '義工', false),
           'is_guest',     r.student_id IS NULL,
           'via_host',     r.host_student_id IS NOT NULL,
           'is_member',    r.student_id IS NOT NULL
                           AND EXISTS (SELECT 1 FROM own o WHERE o.student_id = r.student_id),
           'session_ids',  dashboard_session_ids(r.answers),
           'registered_at', r.registered_at
         ) ORDER BY r.registered_at), '[]'::jsonb)
    INTO v_rows
    FROM r;

  RETURN v_rows;
END;
$$;

REVOKE EXECUTE ON FUNCTION dashboard_event_rows(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION dashboard_event_rows(uuid) FROM anon, authenticated;


-- ============================================================
-- dashboard_net_cancels(event_id)：淨取消（取消後沒再報名回來的人）
-- 回傳陣列，每列 { classes, groups, is_guest, via_host, is_member, unmatched,
--                  session_ids, cancelled_session_ids, cancelled_at, created_at }，不含姓名、學員編號。
--
-- 「人」的判斷（依序）：
--   1. 紀錄有 student_id → 學員編號。
--   2. registration_id 對得到現存報名 → 該報名的人。
--   3. 訪客：姓名（answers.guest_name，沒有就去掉「（○○ 親友）」的 student_name）＋代報者編號
--      （host_student_id；舊紀錄沒有時用 answers.host_name 唯一同名學員）。
--   4. 同一筆報名（registration_id 相同）的其他紀錄已認出是誰 → 沿用。
--   5. 舊紀錄：姓名比對目前報名者（學員 students.name、訪客 answers.guest_name）。
--   6. 後台自建訪客（有 guest_name、不是親友）→ 訪客姓名；其他對不到 → unmatched=true（看板歸
--      「無法分班（早期紀錄）」）。
-- 整筆淨取消：此人有取消紀錄、目前在此活動沒有有效報名 → 一列，session_ids 空陣列；
--   cancelled_session_ids＝最後一次取消時原本報的場次（多場次活動看單一場次時用）。
-- 場次淨取消（events.multi_session）：此人目前仍有報名，但某場次曾被移除（modified 紀錄
--   old 有、new 沒有；或取消後重報時沒再選）且目前報名不含 → 該場次一列（session_ids 只放那一場）。
-- cancelled_at＝最後一次取消（移除）時間；created_at＝最早 created 紀錄（場次：最早選了該場的紀錄），沒有就 NULL。
-- classes／groups：取消者本人在籍的班；本人沒班但有代報者 → 代報者的班；都沒有 → 空陣列。
-- ============================================================
CREATE OR REPLACE FUNCTION dashboard_net_cancels(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_multi  boolean;
  v_result jsonb;
BEGIN
  SELECT COALESCE(e.multi_session, false) INTO v_multi FROM events e WHERE e.event_id = p_event_id;
  IF NOT FOUND THEN
    RETURN '[]'::jsonb;
  END IF;

  WITH own AS (
    SELECT sc.student_id, sc.class_name, sc.group_name
      FROM student_classes sc
      JOIN students s ON s.student_id = sc.student_id AND s.active
  ),
  uniq_name AS (           -- 唯一同名的學員（舊紀錄比對用）
    SELECT s.name, min(s.student_id) AS student_id
      FROM students s
     GROUP BY s.name
    HAVING count(*) = 1
  ),
  cur AS (                 -- 目前的有效報名
    SELECT r.registration_id, r.student_id, r.host_student_id, r.answers,
           s.name                  AS sname,
           r.answers->>'guest_name' AS gname,
           CASE WHEN r.student_id IS NOT NULL THEN 'S:' || r.student_id
                ELSE 'G:' || COALESCE(r.answers->>'guest_name', '') || '|' || COALESCE(r.host_student_id, '')
           END AS pkey
      FROM registrations r
      LEFT JOIN students s ON s.student_id = r.student_id
     WHERE r.event_id = p_event_id
  ),
  ch0 AS (
    SELECT c.id, c.registration_id, c.change_type, c.changed_at, c.old_answers, c.new_answers,
           c.student_id,
           COALESCE(c.old_answers->>'guest_name', c.new_answers->>'guest_name',
                    regexp_replace(c.student_name, '\s*[（(][^（()）]*親友[）)]\s*$', '')) AS bname,
           COALESCE(c.host_student_id,
                    (SELECT u.student_id FROM uniq_name u
                      WHERE u.name = COALESCE(c.old_answers->>'host_name', c.new_answers->>'host_name'))) AS host_id,
           (c.student_id IS NULL
            AND (COALESCE(c.old_answers ? 'guest_name', false)
                 OR COALESCE(c.new_answers ? 'guest_name', false)
                 OR c.student_name ~ '親友[）)]\s*$')) AS guest_hint,
           (c.student_id IS NULL
            AND (c.host_student_id IS NOT NULL
                 OR COALESCE(c.old_answers ? 'host_name', false)
                 OR COALESCE(c.new_answers ? 'host_name', false)
                 OR c.student_name ~ '親友[）)]\s*$')) AS friend_hint
      FROM registration_changes c
     WHERE c.event_id = p_event_id
  ),
  ch1 AS (
    SELECT ch0.*,
           CASE
             WHEN ch0.student_id IS NOT NULL THEN 'S:' || ch0.student_id
             WHEN cr.pkey IS NOT NULL       THEN cr.pkey
             WHEN ch0.host_id IS NOT NULL   THEN 'G:' || COALESCE(ch0.bname, '') || '|' || ch0.host_id
           END AS strong_key
      FROM ch0
      LEFT JOIN cur cr ON cr.registration_id = ch0.registration_id
  ),
  ch2 AS (
    SELECT ch1.*,
           COALESCE(
             ch1.strong_key,
             CASE WHEN ch1.registration_id IS NOT NULL
                  THEN max(ch1.strong_key) OVER (PARTITION BY ch1.registration_id) END,
             CASE WHEN NOT ch1.guest_hint
                  THEN (SELECT min(cr.pkey) FROM cur cr WHERE cr.sname = ch1.bname) END,
             (SELECT min(cr.pkey) FROM cur cr WHERE cr.student_id IS NULL AND cr.gname = ch1.bname),
             CASE WHEN ch1.guest_hint AND NOT ch1.friend_hint
                  THEN 'G:' || COALESCE(ch1.bname, '') || '|' END,
             'N:' || COALESCE(ch1.bname, '')
           ) AS pkey
      FROM ch1
  ),
  people AS (
    SELECT ch2.pkey,
           max(ch2.changed_at) FILTER (WHERE ch2.change_type = 'cancelled') AS cancelled_at,
           min(ch2.changed_at) FILTER (WHERE ch2.change_type = 'created')   AS created_at,
           (array_agg(ch2.old_answers ORDER BY ch2.changed_at DESC)
              FILTER (WHERE ch2.change_type = 'cancelled'))[1]               AS last_old,
           max(ch2.host_id)          AS host_id,
           bool_or(ch2.guest_hint)   AS guest_hint,
           bool_or(ch2.friend_hint)  AS friend_hint
      FROM ch2
     GROUP BY ch2.pkey
  ),
  info AS (
    SELECT p.pkey,
           CASE WHEN p.pkey LIKE 'S:%' THEN substr(p.pkey, 3) END AS sid,
           CASE WHEN p.pkey LIKE 'S:%' THEN NULL
                ELSE COALESCE((SELECT max(cr.host_student_id) FROM cur cr WHERE cr.pkey = p.pkey),
                              p.host_id,
                              CASE WHEN p.pkey LIKE 'G:%'
                                   THEN NULLIF(substring(p.pkey FROM '\|([^|]*)$'), '') END)
           END AS host,
           COALESCE(p.guest_hint, false)  AS guest_hint,
           COALESCE(p.friend_hint, false) AS friend_hint
      FROM people p
  ),
  whole AS (               -- 整筆淨取消
    SELECT p.pkey,
           '[]'::jsonb AS session_ids,
           CASE WHEN v_multi THEN dashboard_session_ids(p.last_old) ELSE '[]'::jsonb END AS cancelled_session_ids,
           p.cancelled_at,
           p.created_at
      FROM people p
     WHERE p.cancelled_at IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM cur cr WHERE cr.pkey = p.pkey)
  ),
  sess_events AS (         -- 多場次：每次「移除場次」與「選了場次」
    SELECT ch2.pkey, x.sid, 'removed'::text AS kind, ch2.changed_at
      FROM ch2,
           LATERAL (SELECT jsonb_array_elements_text(dashboard_session_ids(ch2.old_answers)) AS sid
                    EXCEPT
                    SELECT jsonb_array_elements_text(dashboard_session_ids(ch2.new_answers))) x
     WHERE v_multi AND ch2.change_type IN ('modified', 'cancelled')
    UNION ALL
    SELECT ch2.pkey, x.sid, 'added'::text, ch2.changed_at
      FROM ch2,
           LATERAL jsonb_array_elements_text(dashboard_session_ids(ch2.new_answers)) x(sid)
     WHERE v_multi AND ch2.change_type IN ('created', 'modified')
  ),
  cur_sess AS (
    SELECT cr.pkey, x.sid
      FROM cur cr,
           LATERAL jsonb_array_elements_text(dashboard_session_ids(cr.answers)) x(sid)
  ),
  sess_cancel AS (         -- 場次淨取消：人還在，但這一場被移除後沒再加回來
    SELECT e.pkey, e.sid,
           max(e.changed_at) FILTER (WHERE e.kind = 'removed') AS cancelled_at,
           min(e.changed_at) FILTER (WHERE e.kind = 'added')   AS created_at
      FROM sess_events e
     WHERE EXISTS (SELECT 1 FROM cur cr WHERE cr.pkey = e.pkey)
       AND NOT EXISTS (SELECT 1 FROM cur_sess cs WHERE cs.pkey = e.pkey AND cs.sid = e.sid)
     GROUP BY e.pkey, e.sid
    HAVING max(e.changed_at) FILTER (WHERE e.kind = 'removed') IS NOT NULL
  ),
  nc AS (
    SELECT w.pkey, w.session_ids, w.cancelled_session_ids, w.cancelled_at, w.created_at
      FROM whole w
    UNION ALL
    SELECT sc.pkey, jsonb_build_array(sc.sid), '[]'::jsonb, sc.cancelled_at, sc.created_at
      FROM sess_cancel sc
  ),
  nc2 AS (
    SELECT nc.*, i.sid, i.host, i.guest_hint, i.friend_hint,
           (nc.pkey LIKE 'N:%') AS unmatched,
           CASE
             WHEN i.sid IS NOT NULL AND EXISTS (SELECT 1 FROM own o WHERE o.student_id = i.sid) THEN i.sid
             WHEN i.host IS NOT NULL THEN i.host
           END AS class_owner
      FROM nc
      JOIN info i ON i.pkey = nc.pkey
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'classes', COALESCE((SELECT jsonb_agg(DISTINCT o.class_name)
                                  FROM own o WHERE o.student_id = n.class_owner), '[]'::jsonb),
           'groups',  COALESCE((SELECT jsonb_object_agg(o.class_name, o.group_name)
                                  FROM own o
                                 WHERE o.student_id = n.class_owner
                                   AND o.group_name IS NOT NULL), '{}'::jsonb),
           'is_guest',  n.sid IS NULL AND (NOT n.unmatched OR n.guest_hint),
           'via_host',  n.host IS NOT NULL OR (n.unmatched AND n.friend_hint),
           'is_member', n.sid IS NOT NULL AND EXISTS (SELECT 1 FROM own o WHERE o.student_id = n.sid),
           'unmatched', n.unmatched AND n.class_owner IS NULL,
           'session_ids',           n.session_ids,
           'cancelled_session_ids', n.cancelled_session_ids,
           'cancelled_at', n.cancelled_at,
           'created_at',   n.created_at
         ) ORDER BY n.cancelled_at), '[]'::jsonb)
    INTO v_result
    FROM nc2 n;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION dashboard_net_cancels(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION dashboard_net_cancels(uuid) FROM anon, authenticated;


-- ============================================================
-- dashboard_roster()：{ 班名: { total: n, groups: { 組名: n } } }（在籍學員：active 且有班級）
-- ============================================================
CREATE OR REPLACE FUNCTION dashboard_roster()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH own AS (
    SELECT sc.student_id, sc.class_name, sc.group_name
      FROM student_classes sc
      JOIN students s ON s.student_id = sc.student_id AND s.active
  )
  SELECT COALESCE(jsonb_object_agg(c.class_name, jsonb_build_object(
           'total',  c.total,
           'groups', COALESCE((SELECT jsonb_object_agg(g.group_name, g.cnt)
                                 FROM (SELECT o.group_name, count(DISTINCT o.student_id) AS cnt
                                         FROM own o
                                        WHERE o.class_name = c.class_name AND o.group_name IS NOT NULL
                                        GROUP BY o.group_name) g), '{}'::jsonb)
         )), '{}'::jsonb)
    FROM (SELECT o.class_name, count(DISTINCT o.student_id) AS total
            FROM own o
           GROUP BY o.class_name) c
$$;

REVOKE EXECUTE ON FUNCTION dashboard_roster() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION dashboard_roster() FROM anon, authenticated;


-- ============================================================
-- dashboard_compare(event_id)：去年對照活動 { event_id, name, date_start, registered_at: [...] }
--   對照活動已清除個資（purged_at 有值）→ 改讀 event_stats_snapshots 的 rows.registered_at；
--   沒設對照活動、對照活動不存在、已清除又沒有快照 → NULL。
-- ============================================================
CREATE OR REPLACE FUNCTION dashboard_compare(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cmp_id uuid;
  v_cmp    record;
  v_times  jsonb;
BEGIN
  SELECT e.compare_event_id INTO v_cmp_id FROM events e WHERE e.event_id = p_event_id;
  IF v_cmp_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT e.event_id, e.name, e.date_start, e.purged_at INTO v_cmp
    FROM events e WHERE e.event_id = v_cmp_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_cmp.purged_at IS NOT NULL THEN
    SELECT (SELECT COALESCE(jsonb_agg(el->'registered_at' ORDER BY el->>'registered_at'), '[]'::jsonb)
              FROM jsonb_array_elements(
                     CASE WHEN jsonb_typeof(sn.snapshot->'rows') = 'array'
                          THEN sn.snapshot->'rows' ELSE '[]'::jsonb END) el
             WHERE el->>'registered_at' IS NOT NULL)
      INTO v_times
      FROM event_stats_snapshots sn
     WHERE sn.event_id = v_cmp_id;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
  ELSE
    SELECT COALESCE(jsonb_agg(to_jsonb(r.registered_at) ORDER BY r.registered_at), '[]'::jsonb)
      INTO v_times
      FROM registrations r
     WHERE r.event_id = v_cmp_id;
  END IF;

  RETURN jsonb_build_object(
    'event_id',      v_cmp.event_id,
    'name',          v_cmp.name,
    'date_start',    v_cmp.date_start,
    'registered_at', v_times
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION dashboard_compare(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION dashboard_compare(uuid) FROM anon, authenticated;


-- ============================================================
-- 2-1 dashboard_event_data(event_id)：看板資料（內部用，不開放）
--   { event: {...}, sessions: [...], rows: [...], net_cancels: [...], roster: {...} }
--   找不到活動回 NULL。
-- ============================================================
CREATE OR REPLACE FUNCTION dashboard_event_data(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ev       record;
  v_has_id   boolean;
  v_sessions jsonb;
BEGIN
  SELECT e.event_id, e.name, e.date_start, e.date_end, e.multi_session, e.target_count,
         e.volunteer_ratio, e.auto_lock_at, e.locked, e.compare_event_id, e.purged_at, e.created_at
    INTO v_ev
    FROM events e
   WHERE e.event_id = p_event_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (SELECT 1 FROM event_fields ef
                  WHERE ef.event_id = p_event_id
                    AND (ef.dashboard_role = 'identity' OR ef.field_key = 'identity'))
    INTO v_has_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'session_id',  es.session_id,
           'name',        es.dharma_name,
           'date',        es.date,
           'time_period', es.time_period,
           'sort_order',  es.sort_order
         ) ORDER BY es.sort_order, es.date, es.time_period), '[]'::jsonb)
    INTO v_sessions
    FROM event_sessions es
   WHERE es.event_id = p_event_id;

  RETURN jsonb_build_object(
    'event', jsonb_build_object(
      'event_id',           v_ev.event_id,
      'name',               v_ev.name,
      'date_start',         v_ev.date_start,
      'date_end',           v_ev.date_end,
      'multi_session',      COALESCE(v_ev.multi_session, false),
      'target_count',       v_ev.target_count,
      'volunteer_ratio',    v_ev.volunteer_ratio,
      'auto_lock_at',       v_ev.auto_lock_at,
      'locked',             COALESCE(v_ev.locked, false),
      'compare_event_id',   v_ev.compare_event_id,
      'purged_at',          v_ev.purged_at,
      'created_at',         v_ev.created_at,
      'has_identity_field', v_has_id
    ),
    'sessions',    v_sessions,
    'rows',        dashboard_event_rows(p_event_id),
    'net_cancels', dashboard_net_cancels(p_event_id),
    'roster',      dashboard_roster()
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION dashboard_event_data(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION dashboard_event_data(uuid) FROM anon, authenticated;


-- ============================================================
-- 2-2 admin_get_dashboard(event_id)：後台推動看板（只限管理員）
--   回傳 dashboard_event_data ＋ cross_class: { 班名: [姓名…] }（跨班學員，後台滑鼠提示用）
--   ＋ compare（見 dashboard_compare）。
-- ============================================================
CREATE OR REPLACE FUNCTION admin_get_dashboard(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_data  jsonb;
  v_cross jsonb;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' THEN
    RAISE EXCEPTION '只有管理員可以查看推動看板' USING ERRCODE = '42501';
  END IF;

  v_data := dashboard_event_data(p_event_id);
  IF v_data IS NULL THEN
    RAISE EXCEPTION '找不到這場活動，可能已被刪除' USING ERRCODE = 'P0002';
  END IF;

  WITH own AS (
    SELECT sc.student_id, sc.class_name
      FROM student_classes sc
      JOIN students s ON s.student_id = sc.student_id AND s.active
  ),
  r AS (
    SELECT COALESCE(s.name,
                    COALESCE(reg.answers->>'guest_name', '訪客')
                    || CASE WHEN reg.host_student_id IS NOT NULL
                            THEN '（' || COALESCE(h.name, reg.answers->>'host_name', '') || ' 親友）'
                            ELSE '' END) AS disp,
           CASE
             WHEN reg.student_id IS NOT NULL
                  AND EXISTS (SELECT 1 FROM own o WHERE o.student_id = reg.student_id)
               THEN reg.student_id
             WHEN reg.host_student_id IS NOT NULL
               THEN reg.host_student_id
           END AS class_owner
      FROM registrations reg
      LEFT JOIN students s ON s.student_id = reg.student_id
      LEFT JOIN students h ON h.student_id = reg.host_student_id
     WHERE reg.event_id = p_event_id
  ),
  rc AS (
    SELECT r.disp, array_agg(DISTINCT o.class_name) AS cls
      FROM r JOIN own o ON o.student_id = r.class_owner
     GROUP BY r.disp, r.class_owner
  )
  SELECT COALESCE(jsonb_object_agg(t.class_name, t.names), '{}'::jsonb)
    INTO v_cross
    FROM (SELECT c.class_name, jsonb_agg(rc.disp ORDER BY rc.disp) AS names
            FROM rc, unnest(rc.cls) AS c(class_name)
           WHERE array_length(rc.cls, 1) > 1
           GROUP BY c.class_name) t;

  RETURN v_data || jsonb_build_object(
    'cross_class', v_cross,
    'compare',     dashboard_compare(p_event_id)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_get_dashboard(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION admin_get_dashboard(uuid) FROM anon;
GRANT  EXECUTE ON FUNCTION admin_get_dashboard(uuid) TO authenticated;


-- ============================================================
-- 2-3 public_dashboard_list(token)：分享看板的活動清單（不用登入）
--   token 不存在或已作廢 → {"valid": false}
--   有效 → {"valid": true, "events": [{event_id, name, date_start, date_end}…]}（進行中一般活動，依開始日）
-- ============================================================
CREATE OR REPLACE FUNCTION public_dashboard_list(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_events jsonb;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM dashboard_share_links l
        WHERE l.token = p_token AND l.revoked_at IS NULL) THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'event_id',   e.event_id,
           'name',       e.name,
           'date_start', e.date_start,
           'date_end',   e.date_end
         ) ORDER BY e.date_start, e.name), '[]'::jsonb)
    INTO v_events
    FROM events e
   WHERE dashboard_is_in_progress(e.event_id);

  RETURN jsonb_build_object('valid', true, 'events', v_events);
END;
$$;

REVOKE EXECUTE ON FUNCTION public_dashboard_list(text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public_dashboard_list(text) TO anon, authenticated;


-- ============================================================
-- 2-4 public_dashboard_event(token, event_id)：分享看板單場資料（不用登入，不含任何姓名）
--   token 無效／已作廢、活動不是進行中 → {"valid": false}
--   有效 → dashboard_event_data ＋ compare ＋ cross_class_counts: { 班名: 跨班人數 } ＋ valid: true
-- ============================================================
CREATE OR REPLACE FUNCTION public_dashboard_event(p_token text, p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_data   jsonb;
  v_counts jsonb;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM dashboard_share_links l
        WHERE l.token = p_token AND l.revoked_at IS NULL) THEN
    RETURN jsonb_build_object('valid', false);
  END IF;
  IF p_event_id IS NULL OR NOT dashboard_is_in_progress(p_event_id) THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  v_data := dashboard_event_data(p_event_id);
  IF v_data IS NULL THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  SELECT COALESCE(jsonb_object_agg(t.class_name, t.cnt), '{}'::jsonb)
    INTO v_counts
    FROM (SELECT c.class_name, count(*) AS cnt
            FROM jsonb_array_elements(v_data->'rows') rw,
                 LATERAL jsonb_array_elements_text(rw->'classes') AS c(class_name)
           WHERE jsonb_array_length(rw->'classes') > 1
           GROUP BY c.class_name) t;

  RETURN v_data || jsonb_build_object(
    'valid',              true,
    'compare',            dashboard_compare(p_event_id),
    'cross_class_counts', v_counts
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public_dashboard_event(text, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public_dashboard_event(text, uuid) TO anon, authenticated;


-- ============================================================
-- 2-5 admin_regenerate_dashboard_share_link()：作廢目前的分享網址並產生新的（只限管理員）
--   回傳 {token, created_at}。第一次呼叫（還沒有網址）＝產生分享網址。
-- ============================================================
CREATE OR REPLACE FUNCTION admin_regenerate_dashboard_share_link()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token   text;
  v_created timestamptz;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' THEN
    RAISE EXCEPTION '只有管理員可以重新產生分享網址' USING ERRCODE = '42501';
  END IF;

  UPDATE dashboard_share_links SET revoked_at = now() WHERE revoked_at IS NULL;

  INSERT INTO dashboard_share_links DEFAULT VALUES
  RETURNING token, created_at INTO v_token, v_created;

  RETURN jsonb_build_object('token', v_token, 'created_at', v_created);
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_regenerate_dashboard_share_link() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION admin_regenerate_dashboard_share_link() FROM anon;
GRANT  EXECUTE ON FUNCTION admin_regenerate_dashboard_share_link() TO authenticated;


-- ============================================================
-- 2-6 kiosk_get_leader_overview(student_id)：刷卡頁「我負責的班級」（不用登入，只給遮名）
-- 回傳：
--   { roles: [ { class_name, group_name, role: 'class_leader'|'group_leader',
--                events: [ { event_id, name, date_start, date_end, multi_session, auto_lock_at, locked,
--                            sessions: [...], roster_count, group_rosters: {組名: n}（班長才有，學長 NULL）,
--                            registrations: [ {masked_name, group_name, session_ids} … ],
--                            net_cancel_count, session_net_cancel_counts: {session_id: n}（多場次才有） } … ] } … ],
--     missing_roles: [ {class_name, group_name} … ] }   ← 職務對應的班（組）已沒有任何在籍學員
-- 規則：
--   - 學員不存在或已停用 → roles 空。
--   - 幹部本人已不在該班（組）→ 該職務不回傳（班還在時）。
--   - 活動範圍同 dashboard_is_in_progress。
--   - registrations：本人在範圍內的報名＋代報者在範圍內的親友報名（與看板「兩班都算」「親友算代報者班上」一致）。
--   - 淨取消與看板共用 dashboard_net_cancels。
--   - 完整姓名、學員編號、電話、LINE、answers 一律不回傳。
-- ============================================================
CREATE OR REPLACE FUNCTION kiosk_get_leader_overview(p_student_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sid           text := NULLIF(btrim(p_student_id), '');
  v_roles         jsonb := '[]'::jsonb;
  v_missing       jsonb := '[]'::jsonb;
  v_role          record;
  v_ev            record;
  v_events        jsonb;
  v_nc_cache      jsonb := '{}'::jsonb;
  v_nc            jsonb;
  v_regs          jsonb;
  v_roster        int;
  v_group_rosters jsonb;
  v_sessions      jsonb;
  v_nc_count      int;
  v_nc_by_session jsonb;
BEGIN
  IF v_sid IS NULL OR NOT EXISTS (SELECT 1 FROM students s WHERE s.student_id = v_sid AND s.active) THEN
    RETURN jsonb_build_object('roles', '[]'::jsonb, 'missing_roles', '[]'::jsonb);
  END IF;

  FOR v_role IN
    SELECT DISTINCT cl.class_name, cl.group_name,
           EXISTS (SELECT 1 FROM student_classes sc
                     JOIN students s ON s.student_id = sc.student_id AND s.active
                    WHERE sc.class_name = cl.class_name
                      AND (cl.group_name IS NULL OR sc.group_name = cl.group_name)) AS class_exists,
           EXISTS (SELECT 1 FROM student_classes sc
                    WHERE sc.student_id = v_sid
                      AND sc.class_name = cl.class_name
                      AND (cl.group_name IS NULL OR sc.group_name = cl.group_name)) AS leader_in
      FROM class_leaders cl
     WHERE cl.student_id = v_sid
     ORDER BY cl.class_name, cl.group_name NULLS FIRST
  LOOP
    IF NOT v_role.class_exists THEN
      v_missing := v_missing || jsonb_build_array(jsonb_build_object(
                     'class_name', v_role.class_name, 'group_name', v_role.group_name));
      CONTINUE;
    END IF;
    IF NOT v_role.leader_in THEN
      CONTINUE;
    END IF;

    -- 在籍人數
    SELECT count(DISTINCT sc.student_id) INTO v_roster
      FROM student_classes sc
      JOIN students s ON s.student_id = sc.student_id AND s.active
     WHERE sc.class_name = v_role.class_name
       AND (v_role.group_name IS NULL OR sc.group_name = v_role.group_name);

    IF v_role.group_name IS NULL THEN
      SELECT COALESCE(jsonb_object_agg(g.group_name, g.cnt), '{}'::jsonb) INTO v_group_rosters
        FROM (SELECT sc.group_name, count(DISTINCT sc.student_id) AS cnt
                FROM student_classes sc
                JOIN students s ON s.student_id = sc.student_id AND s.active
               WHERE sc.class_name = v_role.class_name AND sc.group_name IS NOT NULL
               GROUP BY sc.group_name) g;
    ELSE
      v_group_rosters := NULL;
    END IF;

    v_events := '[]'::jsonb;
    FOR v_ev IN
      SELECT e.event_id, e.name, e.date_start, e.date_end, e.multi_session, e.auto_lock_at, e.locked
        FROM events e
       WHERE dashboard_is_in_progress(e.event_id)
       ORDER BY e.date_start, e.name
    LOOP
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'session_id',  es.session_id,
               'name',        es.dharma_name,
               'date',        es.date,
               'time_period', es.time_period,
               'sort_order',  es.sort_order
             ) ORDER BY es.sort_order, es.date, es.time_period), '[]'::jsonb)
        INTO v_sessions
        FROM event_sessions es
       WHERE es.event_id = v_ev.event_id;

      -- 本班（組）已報名（只給遮名、組別、場次）
      WITH own AS (
        SELECT DISTINCT ON (sc.student_id, sc.class_name) sc.student_id, sc.class_name, sc.group_name
          FROM student_classes sc
          JOIN students s ON s.student_id = sc.student_id AND s.active
         ORDER BY sc.student_id, sc.class_name, sc.group_name NULLS LAST
      ),
      r AS (
        SELECT reg.student_id, reg.answers, reg.registered_at,
               CASE
                 WHEN reg.student_id IS NOT NULL
                      AND EXISTS (SELECT 1 FROM own o WHERE o.student_id = reg.student_id)
                   THEN reg.student_id
                 WHEN reg.host_student_id IS NOT NULL
                   THEN reg.host_student_id
               END AS class_owner
          FROM registrations reg
         WHERE reg.event_id = v_ev.event_id
      )
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'masked_name', mask_name(COALESCE(s.name, r.answers->>'guest_name', '訪客')),
               'group_name',  o.group_name,
               'session_ids', dashboard_session_ids(r.answers)
             ) ORDER BY o.group_name NULLS LAST, r.registered_at), '[]'::jsonb)
        INTO v_regs
        FROM r
        JOIN own o ON o.student_id = r.class_owner AND o.class_name = v_role.class_name
        LEFT JOIN students s ON s.student_id = r.student_id
       WHERE v_role.group_name IS NULL OR o.group_name = v_role.group_name;

      -- 淨取消（同一場活動只算一次）
      IF NOT (v_nc_cache ? v_ev.event_id::text) THEN
        v_nc_cache := v_nc_cache || jsonb_build_object(v_ev.event_id::text, dashboard_net_cancels(v_ev.event_id));
      END IF;
      v_nc := v_nc_cache -> v_ev.event_id::text;

      SELECT count(*) INTO v_nc_count
        FROM jsonb_array_elements(v_nc) el
       WHERE jsonb_array_length(el->'session_ids') = 0
         AND el->'classes' ? v_role.class_name
         AND (v_role.group_name IS NULL OR el->'groups'->>v_role.class_name = v_role.group_name);

      IF COALESCE(v_ev.multi_session, false) THEN
        SELECT COALESCE(jsonb_object_agg(es.session_id::text, (
                 SELECT count(*)
                   FROM jsonb_array_elements(v_nc) el
                  WHERE el->'classes' ? v_role.class_name
                    AND (v_role.group_name IS NULL OR el->'groups'->>v_role.class_name = v_role.group_name)
                    AND (el->'session_ids' ? es.session_id::text
                         OR (jsonb_array_length(el->'session_ids') = 0
                             AND el->'cancelled_session_ids' ? es.session_id::text))
               )), '{}'::jsonb)
          INTO v_nc_by_session
          FROM event_sessions es
         WHERE es.event_id = v_ev.event_id;
      ELSE
        v_nc_by_session := NULL;
      END IF;

      v_events := v_events || jsonb_build_array(jsonb_build_object(
        'event_id',                  v_ev.event_id,
        'name',                      v_ev.name,
        'date_start',                v_ev.date_start,
        'date_end',                  v_ev.date_end,
        'multi_session',             COALESCE(v_ev.multi_session, false),
        'auto_lock_at',              v_ev.auto_lock_at,
        'locked',                    COALESCE(v_ev.locked, false),
        'sessions',                  v_sessions,
        'roster_count',              v_roster,
        'group_rosters',             v_group_rosters,
        'registrations',             v_regs,
        'net_cancel_count',          v_nc_count,
        'session_net_cancel_counts', v_nc_by_session
      ));
    END LOOP;

    v_roles := v_roles || jsonb_build_array(jsonb_build_object(
      'class_name', v_role.class_name,
      'group_name', v_role.group_name,
      'role',       CASE WHEN v_role.group_name IS NULL THEN 'class_leader' ELSE 'group_leader' END,
      'events',     v_events
    ));
  END LOOP;

  RETURN jsonb_build_object('roles', v_roles, 'missing_roles', v_missing);
END;
$$;

REVOKE EXECUTE ON FUNCTION kiosk_get_leader_overview(text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION kiosk_get_leader_overview(text) TO anon, authenticated;
