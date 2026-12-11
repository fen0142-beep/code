-- 職責：週期性活動（recurring events）相關 RPC 主檔（本檔為這批函式唯一主檔）。
-- 2026-07-22 建立：create_recurring_events_in_range 原本沒有固定主檔，散落在
-- recurring_batch2.sql（早期版本，只建活動不複製動態欄位/義工存取設定）跟
-- fix_recurring_fields_volunteers.sql（補上複製邏輯，是目前正確版本）兩支檔案，
-- 用資料庫函式健檢工具比對才發現。這裡把正確版本原封不動搬過來，往後這支函式
-- 只在這支檔案改。
-- 2026-11-15：新增 auto_lock_events()（自動停止異動，見檔尾）。
-- 2026-12-07：新增 snapshot_event_stats()、purge_expired_event_data()（報名個資保存期限，見檔尾）。
-- 可安全重跑：CREATE OR REPLACE。

CREATE OR REPLACE FUNCTION create_recurring_events_in_range(
  p_template_id uuid,
  p_date_start  date,
  p_date_end    date
)
RETURNS int
LANGUAGE plpgsql
AS $$
DECLARE
  tmpl         recurring_templates%ROWTYPE;
  cur_date     date;
  event_name   text;
  new_event_id uuid;
  created_cnt  int := 0;
  field_rec    jsonb;
  vol_id       text;
  sort_idx     int;
BEGIN
  SELECT * INTO tmpl FROM recurring_templates WHERE template_id = p_template_id;
  IF NOT FOUND THEN RETURN 0; END IF;

  cur_date := p_date_start;

  WHILE cur_date <= p_date_end LOOP
    IF (tmpl.frequency = 'weekly'  AND EXTRACT(DOW FROM cur_date)::int = tmpl.day_of_week)
    OR (tmpl.frequency = 'monthly' AND EXTRACT(DAY FROM cur_date)::int = tmpl.day_of_month)
    THEN
      IF tmpl.prepend_date THEN
        event_name := to_char(cur_date, 'YYYY/MM/DD') || ' ' || tmpl.name;
      ELSE
        event_name := tmpl.name;
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM events
        WHERE template_id = p_template_id
          AND date_start  = cur_date
      ) THEN
        -- 建活動，並拿回 event_id
        INSERT INTO events (
          name, date_start, date_end,
          location, location_tag, event_type, status,
          walkin_mode, kiosk_open, offline_registration, show_on_activities,
          is_recurring, template_id
        ) VALUES (
          event_name, cur_date, cur_date,
          tmpl.location, tmpl.location_tag, tmpl.event_type, 'active',
          tmpl.walkin_mode, tmpl.kiosk_open, tmpl.offline_registration, tmpl.show_on_activities,
          true, p_template_id
        )
        RETURNING event_id INTO new_event_id;

        -- ── 複製動態欄位 ────────────────────────────────────────
        IF tmpl.fields IS NOT NULL AND jsonb_array_length(tmpl.fields) > 0 THEN
          sort_idx := 1;
          FOR field_rec IN SELECT * FROM jsonb_array_elements(tmpl.fields) LOOP
            INSERT INTO event_fields (
              event_id, field_key, field_label, field_type,
              options, show_if, sort_order, required,
              placeholder, dashboard_role, option_meta
            ) VALUES (
              new_event_id,
              field_rec->>'field_key',
              field_rec->>'field_label',
              field_rec->>'field_type',
              COALESCE(field_rec->'options', '[]'::jsonb),
              field_rec->'show_if',
              sort_idx,
              COALESCE((field_rec->>'required')::boolean, true),
              field_rec->>'placeholder',
              field_rec->>'dashboard_role',
              field_rec->'option_meta'
            );
            sort_idx := sort_idx + 1;
          END LOOP;
        END IF;

        -- ── 複製義工存取設定 ─────────────────────────────────────
        IF tmpl.volunteer_ids IS NOT NULL AND jsonb_array_length(tmpl.volunteer_ids) > 0 THEN
          FOR vol_id IN SELECT jsonb_array_elements_text(tmpl.volunteer_ids) LOOP
            INSERT INTO volunteer_event_access (volunteer_id, event_id)
            VALUES (vol_id::uuid, new_event_id)
            ON CONFLICT DO NOTHING;
          END LOOP;
        END IF;

        created_cnt := created_cnt + 1;
      END IF;
    END IF;

    cur_date := cur_date + 1;
  END LOOP;

  RETURN created_cnt;
END;
$$;

-- ============================================================
-- auto_lock_events()（2026-11-15 新增，自動停止異動）
-- 由 add_event_auto_lock.sql 建立的 pg_cron 工作「auto_lock_events」每 5 分鐘呼叫。
-- 把 auto_lock_at 已到時間的活動設為 locked=true，並清空 auto_lock_at（已經 locked 的也清空），
-- 因此鎖定後手動解除不會被再次鎖回去。效果與後台手動按「🔒 停止異動」相同。
-- 用 plpgsql：函式內容到執行時才檢查欄位，先跑本檔、再跑 add_event_auto_lock.sql 也能建立成功。
-- 權限：只給 pg_cron（以資料庫擁有者身分執行）用，不開放前台／登入者透過 RPC 呼叫。
-- ============================================================
CREATE OR REPLACE FUNCTION auto_lock_events()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  locked_cnt int;
BEGIN
  UPDATE events
     SET locked = true,
         auto_lock_at = NULL
   WHERE auto_lock_at IS NOT NULL
     AND auto_lock_at <= now();
  GET DIAGNOSTICS locked_cnt = ROW_COUNT;
  RETURN locked_cnt;
END;
$$;

REVOKE EXECUTE ON FUNCTION auto_lock_events() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION auto_lock_events() FROM anon, authenticated;

-- ============================================================
-- snapshot_event_stats(p_event_id)（2026-12-07 新增，報名個資保存期限）
-- 替一場活動存一份「不含個資」的統計快照到 event_stats_snapshots（與綜合看板規格共用）。
-- 已有快照就不重做（回傳 false）；新建成功回傳 true。
-- 快照內容（schema_version = 1）：完全不含姓名、電話、學員編號、answers 原文。
--   { generated_at,
--     rows: [ { classes:[班名…], groups:{班名:組名}, is_volunteer, is_guest, via_host,
--               session_ids:[…], registered_at } … ],
--     roster_counts: { 班名: 在籍人數 }, cancelled_count, donor_count }
-- classes：本人在籍（students.active）有班 → 本人所有班；本人沒有班但有 host_student_id
--   → 代報者的班（看板規格「親友算代報者班上」）；都沒有 → 空陣列。
-- is_volunteer：身分別欄位（event_fields.dashboard_role='identity'，找不到用 field_key='identity'）答案 = '義工'。
-- 權限：只給排程與 SQL Editor 用（SECURITY DEFINER；已 REVOKE PUBLIC／anon／authenticated）。
-- ============================================================
CREATE OR REPLACE FUNCTION snapshot_event_stats(p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_identity_key text;
  v_rows         jsonb;
  v_roster       jsonb;
  v_cancelled    int;
  v_donors       int;
BEGIN
  IF EXISTS (SELECT 1 FROM event_stats_snapshots WHERE event_id = p_event_id) THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM events WHERE event_id = p_event_id) THEN
    RETURN false;
  END IF;

  SELECT ef.field_key INTO v_identity_key
    FROM event_fields ef
   WHERE ef.event_id = p_event_id AND ef.dashboard_role = 'identity'
   ORDER BY ef.sort_order
   LIMIT 1;
  v_identity_key := COALESCE(v_identity_key, 'identity');

  -- 每筆報名一列（只留統計需要的欄位）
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
           'session_ids',  COALESCE((SELECT jsonb_agg(el->>'session_id')
                                       FROM jsonb_array_elements(
                                              CASE WHEN jsonb_typeof(r.answers->'sessions') = 'array'
                                                   THEN r.answers->'sessions' ELSE '[]'::jsonb END) el
                                      WHERE el->>'session_id' IS NOT NULL), '[]'::jsonb),
           'registered_at', r.registered_at
         ) ORDER BY r.registered_at), '[]'::jsonb)
    INTO v_rows
    FROM r;

  -- 各班在籍人數（快照當下）
  SELECT COALESCE(jsonb_object_agg(t.class_name, t.cnt), '{}'::jsonb)
    INTO v_roster
    FROM (
      SELECT sc.class_name, count(DISTINCT sc.student_id) AS cnt
        FROM student_classes sc
        JOIN students s ON s.student_id = sc.student_id AND s.active
       GROUP BY sc.class_name
    ) t;

  SELECT count(*) INTO v_cancelled
    FROM registration_changes
   WHERE event_id = p_event_id AND change_type = 'cancelled';

  SELECT count(*) INTO v_donors
    FROM event_donors
   WHERE event_id = p_event_id;

  INSERT INTO event_stats_snapshots (event_id, schema_version, snapshot)
  VALUES (
    p_event_id,
    1,
    jsonb_build_object(
      'generated_at',    now(),
      'rows',            v_rows,
      'roster_counts',   v_roster,
      'cancelled_count', v_cancelled,
      'donor_count',     v_donors
    )
  )
  ON CONFLICT (event_id) DO NOTHING;

  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION snapshot_event_stats(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION snapshot_event_stats(uuid) FROM anon, authenticated;

-- ============================================================
-- purge_expired_event_data(p_dry_run)（2026-12-07 新增，報名個資保存期限自動清除）
-- 由 add_event_archive_and_retention.sql 建立的 pg_cron 工作「purge_expired_event_data」
-- 每天台北時間 03:17 以 p_dry_run = false 呼叫；SQL Editor 預覽請跑 preview_event_purge.sql（true）。
-- 規則：
--   - 結束日 = date_end，沒有就用 date_start；兩者都沒有就跳過。日期一律用台北時間。
--   - 一般活動：結束滿 c_retention_general；定期活動（is_recurring）：結束滿 c_retention_recurring。
--     「滿」＝ 結束日＋期限 <= 今天（例：2026-01-26 結束，3 年後的 2029-01-26 當天到期）。
--   - 不論是否封存都適用；排除 canary 監控活動；已清除過（purged_at 有值）不再處理。
-- 步驟：
--   1. （非預覽才做）替所有「已結束、尚未清除、還沒有快照」的活動補快照（不論是否到期）。
--   2. 找出到期活動；預覽只回傳清單與各表將刪筆數，不刪任何東西。
--   3. （非預覽）逐場：確認快照 → 刪除 head_leader、car_assignments、chores、registrations、
--      registration_changes、event_donors → 寫 event_purge_log → 設 events.purged_at。
--      每場用 BEGIN…EXCEPTION 包住，一場失敗只回滾那一場，不影響其他場。
--   保留：events 本身、event_fields、event_sessions、event_session_fields、event_donor_fields、
--         volunteer_event_access、event_stats_snapshots。
-- 權限：只給排程與 SQL Editor 用（SECURITY DEFINER；已 REVOKE PUBLIC／anon／authenticated）。
-- ============================================================
CREATE OR REPLACE FUNCTION purge_expired_event_data(p_dry_run boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- ★ 保存期限：分院要改就改這兩行（PostgreSQL interval 寫法，例如 '5 years'、'6 months'）
  c_retention_general   CONSTANT interval := interval '3 years';   -- 一般活動：結束滿 3 年清除
  c_retention_recurring CONSTANT interval := interval '3 months';  -- 定期活動（is_recurring）：結束滿 3 個月清除
  -- canary 監控活動永遠不清
  c_canary_event_id     CONSTANT uuid := 'ca000000-0000-0000-0000-000000000001';

  v_today     date := (now() AT TIME ZONE 'Asia/Taipei')::date;
  ev          record;
  v_retention interval;
  v_label     text;
  v_counts    jsonb;
  v_events    jsonb := '[]'::jsonb;
  v_errors    jsonb := '[]'::jsonb;
  v_snap_cnt  int := 0;
  n_reg int; n_chg int; n_don int; n_car int; n_chore int; n_head int;
BEGIN
  -- ── 1. 補快照（預覽不做）─────────────────────────────────
  IF NOT p_dry_run THEN
    FOR ev IN
      SELECT e.event_id
        FROM events e
       WHERE e.event_id <> c_canary_event_id
         AND e.purged_at IS NULL
         AND COALESCE(e.date_end, e.date_start) < v_today
         AND NOT EXISTS (SELECT 1 FROM event_stats_snapshots s WHERE s.event_id = e.event_id)
    LOOP
      BEGIN
        IF snapshot_event_stats(ev.event_id) THEN
          v_snap_cnt := v_snap_cnt + 1;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        v_errors := v_errors || jsonb_build_object(
          'event_id', ev.event_id, 'step', 'snapshot', 'error', SQLERRM);
      END;
    END LOOP;
  END IF;

  -- ── 2／3. 到期活動 ────────────────────────────────────────
  FOR ev IN
    SELECT e.event_id, e.name,
           COALESCE(e.date_end, e.date_start) AS end_date,
           COALESCE(e.is_recurring, false)    AS is_rec
      FROM events e
     WHERE e.event_id <> c_canary_event_id
       AND e.purged_at IS NULL
       AND COALESCE(e.date_end, e.date_start) IS NOT NULL
       AND (COALESCE(e.date_end, e.date_start)
            + CASE WHEN COALESCE(e.is_recurring, false)
                   THEN c_retention_recurring ELSE c_retention_general END)::date <= v_today
     ORDER BY COALESCE(e.date_end, e.date_start), e.name
  LOOP
    v_retention := CASE WHEN ev.is_rec THEN c_retention_recurring ELSE c_retention_general END;
    v_label     := replace(v_retention::text, 'mons', 'months');  -- '3 years'／'3 months'

    IF p_dry_run THEN
      SELECT count(*) INTO n_reg   FROM registrations        WHERE event_id = ev.event_id;
      SELECT count(*) INTO n_chg   FROM registration_changes WHERE event_id = ev.event_id;
      SELECT count(*) INTO n_don   FROM event_donors         WHERE event_id = ev.event_id;
      SELECT count(*) INTO n_car   FROM car_assignments      WHERE event_id = ev.event_id;
      SELECT count(*) INTO n_chore FROM chores               WHERE event_id = ev.event_id;
      SELECT count(*) INTO n_head  FROM head_leader          WHERE event_id = ev.event_id;
      v_counts := jsonb_build_object(
        'registrations', n_reg, 'registration_changes', n_chg, 'event_donors', n_don,
        'car_assignments', n_car, 'chores', n_chore, 'head_leader', n_head);
      v_events := v_events || jsonb_build_object(
        'event_id', ev.event_id, 'name', ev.name, 'end_date', ev.end_date,
        'recurring', ev.is_rec, 'retention', v_label, 'will_delete', v_counts);
      CONTINUE;
    END IF;

    BEGIN
      PERFORM snapshot_event_stats(ev.event_id);
      IF NOT EXISTS (SELECT 1 FROM event_stats_snapshots WHERE event_id = ev.event_id) THEN
        RAISE EXCEPTION '活動 % 沒有統計快照，不清除', ev.event_id;
      END IF;

      DELETE FROM head_leader          WHERE event_id = ev.event_id; GET DIAGNOSTICS n_head  = ROW_COUNT;
      DELETE FROM car_assignments      WHERE event_id = ev.event_id; GET DIAGNOSTICS n_car   = ROW_COUNT;
      DELETE FROM chores               WHERE event_id = ev.event_id; GET DIAGNOSTICS n_chore = ROW_COUNT;
      DELETE FROM registrations        WHERE event_id = ev.event_id; GET DIAGNOSTICS n_reg   = ROW_COUNT;
      DELETE FROM registration_changes WHERE event_id = ev.event_id; GET DIAGNOSTICS n_chg   = ROW_COUNT;
      DELETE FROM event_donors         WHERE event_id = ev.event_id; GET DIAGNOSTICS n_don   = ROW_COUNT;

      v_counts := jsonb_build_object(
        'registrations', n_reg, 'registration_changes', n_chg, 'event_donors', n_don,
        'car_assignments', n_car, 'chores', n_chore, 'head_leader', n_head);

      INSERT INTO event_purge_log (event_id, event_name, retention, counts)
      VALUES (ev.event_id, ev.name, v_label, v_counts);

      UPDATE events SET purged_at = now() WHERE event_id = ev.event_id;

      v_events := v_events || jsonb_build_object(
        'event_id', ev.event_id, 'name', ev.name, 'end_date', ev.end_date,
        'recurring', ev.is_rec, 'retention', v_label, 'deleted', v_counts);
    EXCEPTION WHEN OTHERS THEN
      v_errors := v_errors || jsonb_build_object(
        'event_id', ev.event_id, 'name', ev.name, 'step', 'purge', 'error', SQLERRM);
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'dry_run',            p_dry_run,
    'today_taipei',       v_today,
    'retention_general',  replace(c_retention_general::text, 'mons', 'months'),
    'retention_recurring', replace(c_retention_recurring::text, 'mons', 'months'),
    'snapshots_created',  v_snap_cnt,
    'event_count',        jsonb_array_length(v_events),
    'events',             v_events,
    'errors',             v_errors
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION purge_expired_event_data(boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION purge_expired_event_data(boolean) FROM anon, authenticated;
