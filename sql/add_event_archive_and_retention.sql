-- ============================================================
-- add_event_archive_and_retention.sql（2026-12-07，活動封存＋報名個資保存期限）
-- 職責：
--   1. events 加 archived_at／archived_prev_status／purged_at（封存與清除狀態）。
--   2. 新表 event_stats_snapshots（不含個資的統計快照，與綜合看板共用）、
--      event_purge_log（清除紀錄）。兩表啟用 RLS：authenticated 只能讀；anon 沒有權限；
--      寫入只透過 rpc_events.sql 的 SECURITY DEFINER 函式。
--   3. pg_cron 工作「purge_expired_event_data」每天台北時間 03:17 執行
--      purge_expired_event_data(false)（pg_cron 用 UTC，所以寫 '17 19 * * *'）。
-- ⚠️ 執行順序：先跑 rpc_events.sql（建立 snapshot_event_stats／purge_expired_event_data），
--   再跑本檔。函式是 plpgsql，表還不存在時也能先建立；本檔最後才排程，排上時函式已存在。
-- ⚠️ 排程第一次執行前，請先跑 preview_event_purge.sql 看會清掉哪些活動；
--   若要先暫停：SELECT cron.unschedule('purge_expired_event_data');
-- 可重複執行：ADD COLUMN IF NOT EXISTS／CREATE TABLE IF NOT EXISTS／DROP POLICY IF EXISTS；
--   排程先 unschedule 同名工作再 schedule。
-- pg_cron：正式環境已啟用；全新環境在 full_setup_all_in_one.sql [47/81] 已
--   CREATE EXTENSION IF NOT EXISTS pg_cron，本檔不重複。
-- ============================================================

-- ── 1. events 新欄位 ────────────────────────────────────────
ALTER TABLE events ADD COLUMN IF NOT EXISTS archived_at          TIMESTAMPTZ;
ALTER TABLE events ADD COLUMN IF NOT EXISTS archived_prev_status TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS purged_at            TIMESTAMPTZ;

COMMENT ON COLUMN events.archived_at          IS '封存時間（NULL=未封存）；封存的活動從後台清單與報名頁隱藏，資料全部保留，可取消封存';
COMMENT ON COLUMN events.archived_prev_status IS '封存前的 status，取消封存時還原（沒有就還原成 closed）';
COMMENT ON COLUMN events.purged_at            IS '報名個資依保存期限清除的時間（NULL=尚未清除）；由 purge_expired_event_data() 設定';

-- ── 2. 統計快照 ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS event_stats_snapshots (
  event_id       UUID        PRIMARY KEY REFERENCES events(event_id) ON DELETE CASCADE,
  schema_version INT         NOT NULL,
  snapshot       JSONB       NOT NULL,
  created_at     TIMESTAMPTZ DEFAULT now()
);
COMMENT ON TABLE event_stats_snapshots IS '活動統計快照（不含姓名、電話、學員編號、answers 原文）；由 snapshot_event_stats() 寫入';

-- ── 3. 清除紀錄 ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS event_purge_log (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id   UUID,                    -- 不加外鍵：活動日後被永久刪除時紀錄仍保留
  event_name TEXT,
  retention  TEXT,                    -- '3 years'／'3 months'
  counts     JSONB,                   -- 各表刪了幾筆
  purged_at  TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_event_purge_log_event ON event_purge_log(event_id);
COMMENT ON TABLE event_purge_log IS '報名個資保存期限清除紀錄；由 purge_expired_event_data() 寫入';

-- ── 4. RLS：authenticated 只能讀；anon 沒有權限 ─────────────
ALTER TABLE event_stats_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_purge_log       ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON event_stats_snapshots FROM anon, authenticated;
REVOKE ALL ON event_purge_log       FROM anon, authenticated;
GRANT SELECT ON event_stats_snapshots TO authenticated;
GRANT SELECT ON event_purge_log       TO authenticated;

DROP POLICY IF EXISTS "authenticated can read event_stats_snapshots" ON event_stats_snapshots;
CREATE POLICY "authenticated can read event_stats_snapshots"
  ON event_stats_snapshots FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated can read event_purge_log" ON event_purge_log;
CREATE POLICY "authenticated can read event_purge_log"
  ON event_purge_log FOR SELECT TO authenticated USING (true);

-- ── 5. 排程：每天台北 03:17（UTC 19:17）────────────────────
DO $$
BEGIN
  PERFORM cron.unschedule('purge_expired_event_data');
EXCEPTION WHEN OTHERS THEN
  -- 第一次跑、還沒有這個工作會跳例外，直接略過
  NULL;
END $$;

SELECT cron.schedule(
  'purge_expired_event_data',
  '17 19 * * *',  -- pg_cron 用 UTC：19:17 UTC = 台北 03:17
  $$SELECT purge_expired_event_data(false);$$
);
