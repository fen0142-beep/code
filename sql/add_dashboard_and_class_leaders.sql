-- ============================================================
-- add_dashboard_and_class_leaders.sql（2026-12-07，綜合看板 第 1 批：資料庫結構）
-- 職責：
--   1. events 加 target_count（目標人數）、volunteer_ratio（義工配比）、
--      compare_event_id（去年對照活動）。
--   2. registration_changes 加 student_id、host_student_id（取消紀錄能對回是哪一位），
--      並回填舊資料（只補 NULL，重跑不覆蓋）。
--   3. 新表 class_leaders（班級幹部：班長／學長）。
--   4. 新表 dashboard_share_links（分享看板網址，同時只有一條有效）。
-- 函式在 rpc_dashboard.sql（本檔先跑，再跑 rpc_dashboard.sql）。
-- 不動 event_stats_snapshots（已由 add_event_archive_and_retention.sql 建立）。
-- 可重複執行：ADD COLUMN IF NOT EXISTS／CREATE TABLE IF NOT EXISTS／CHECK 先查 pg_constraint／
--   DROP POLICY IF EXISTS；回填只補 NULL。
-- ⚠️ 先跑本檔（與 rpc_dashboard.sql）再部署前端：前端寫取消紀錄時會帶 student_id／
--   host_student_id，欄位不存在時紀錄會寫入失敗。
-- ============================================================

-- ── 1. events 新欄位 ────────────────────────────────────────
ALTER TABLE events ADD COLUMN IF NOT EXISTS target_count     INTEGER;
ALTER TABLE events ADD COLUMN IF NOT EXISTS volunteer_ratio  INTEGER;
ALTER TABLE events ADD COLUMN IF NOT EXISTS compare_event_id UUID REFERENCES events(event_id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'events'::regclass AND conname = 'events_target_count_check') THEN
    ALTER TABLE events ADD CONSTRAINT events_target_count_check CHECK (target_count > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'events'::regclass AND conname = 'events_volunteer_ratio_check') THEN
    ALTER TABLE events ADD CONSTRAINT events_volunteer_ratio_check CHECK (volunteer_ratio > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'events'::regclass AND conname = 'events_compare_event_not_self') THEN
    ALTER TABLE events ADD CONSTRAINT events_compare_event_not_self CHECK (compare_event_id <> event_id);
  END IF;
END $$;

COMMENT ON COLUMN events.target_count     IS '綜合看板：目標人數（NULL=未設定）';
COMMENT ON COLUMN events.volunteer_ratio  IS '綜合看板：義工配比的信眾那一邊，例如 6 代表 6：1；應有義工＝信眾報名人數÷配比，無條件進位（NULL=未設定）';
COMMENT ON COLUMN events.compare_event_id IS '綜合看板：去年對照活動（畫去年同期曲線用；對照活動被刪除時自動設為 NULL）';

-- ── 2. registration_changes 新欄位＋回填 ────────────────────
ALTER TABLE registration_changes ADD COLUMN IF NOT EXISTS student_id      TEXT;
ALTER TABLE registration_changes ADD COLUMN IF NOT EXISTS host_student_id TEXT;

COMMENT ON COLUMN registration_changes.student_id      IS '被異動者的學員編號（訪客為 NULL；刻意不加外鍵，學員刪除後紀錄仍保留）';
COMMENT ON COLUMN registration_changes.host_student_id IS '親友代報者的學員編號（刻意不加外鍵）';

-- 回填 ①：報名還在 → 直接帶入（只補 NULL 的欄位）
UPDATE registration_changes rc
   SET student_id      = COALESCE(rc.student_id, r.student_id),
       host_student_id = COALESCE(rc.host_student_id, r.host_student_id)
  FROM registrations r
 WHERE r.registration_id = rc.registration_id
   AND ((rc.student_id IS NULL AND r.student_id IS NOT NULL)
     OR (rc.host_student_id IS NULL AND r.host_student_id IS NOT NULL));

-- 回填 ②：報名已不存在（已取消）→ 用姓名比對學員，只有唯一同名才補 student_id
UPDATE registration_changes rc
   SET student_id = u.student_id
  FROM (
    SELECT s.name, min(s.student_id) AS student_id
      FROM students s
     GROUP BY s.name
    HAVING count(*) = 1
  ) u
 WHERE rc.student_id IS NULL
   AND rc.host_student_id IS NULL
   AND rc.student_name = u.name
   AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.registration_id = rc.registration_id);

CREATE INDEX IF NOT EXISTS idx_reg_changes_event_student ON registration_changes(event_id, student_id);

-- anon 對 registration_changes 的 INSERT 是表層級 GRANT（registration_tracking_setup.sql：
-- GRANT INSERT ON registration_changes TO anon），新欄位自動可寫，不需另外 GRANT。

-- ── 3. class_leaders（班級幹部）─────────────────────────────
CREATE TABLE IF NOT EXISTS class_leaders (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id TEXT        NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
  class_name TEXT        NOT NULL,
  group_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
COMMENT ON TABLE  class_leaders            IS '班級幹部：group_name 為 NULL＝班長；有值＝該組學長。職務與班級名單分開保存，重新匯入名單不會洗掉';
COMMENT ON COLUMN class_leaders.group_name IS 'NULL＝班長；有值＝該組學長';

CREATE UNIQUE INDEX IF NOT EXISTS uq_class_leaders_role
  ON class_leaders (student_id, class_name, COALESCE(group_name, ''));

ALTER TABLE class_leaders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON class_leaders FROM anon;
GRANT ALL ON class_leaders TO authenticated;

DROP POLICY IF EXISTS "authenticated full access on class_leaders" ON class_leaders;
CREATE POLICY "authenticated full access on class_leaders"
  ON class_leaders FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── 4. dashboard_share_links（分享看板網址）─────────────────
CREATE TABLE IF NOT EXISTS dashboard_share_links (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  token      TEXT        NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  created_at TIMESTAMPTZ DEFAULT now(),
  revoked_at TIMESTAMPTZ
);
COMMENT ON TABLE  dashboard_share_links            IS '分享看板網址（不用登入，/dashboard-share/<token>）；同時只有一筆有效；寫入只透過 admin_regenerate_dashboard_share_link()';
COMMENT ON COLUMN dashboard_share_links.revoked_at IS '作廢時間（NULL＝有效）';

CREATE UNIQUE INDEX IF NOT EXISTS uq_dashboard_share_links_active
  ON dashboard_share_links ((true)) WHERE revoked_at IS NULL;

ALTER TABLE dashboard_share_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dashboard_share_links FROM anon, authenticated;
GRANT SELECT ON dashboard_share_links TO authenticated;

DROP POLICY IF EXISTS "authenticated can read dashboard_share_links" ON dashboard_share_links;
CREATE POLICY "authenticated can read dashboard_share_links"
  ON dashboard_share_links FOR SELECT TO authenticated USING (true);
