-- ============================================================
-- add_ctis_export.sql（2026-12-08，CTIS 批次匯入 Excel 匯出 第 1 批：資料庫結構）
-- 職責：
--   1. 新表 event_ctis_settings（每場活動一筆 CTIS 匯出設定：模板欄位、對應、時間設定）。
--   2. 新表 ctis_column_memory（全系統共用的欄位對應記憶，以去日期後的欄名為鍵）。
--   3. 新表 ctis_cell_overrides（預覽時手改的格子；親友的 CTIS 學編也存這裡）。
--      跟著報名 ON DELETE CASCADE：報名取消／活動清除／刪除時一併刪掉，不留個資。
--   4. students 加 ctis_student_id（A 開頭學員的 CTIS 學編，只限有值者唯一）、
--      origin_host_student_id（從親友建立的學員：當初代報者的學員編號，自動認人用）。
--   5. event_templates 加 ctis_columns（另存範本時一併存欄位對應）。
-- 權限：三張新表比照 class_leaders——開 RLS、REVOKE ALL FROM anon、authenticated 全權。
--   students 兩個新欄位「不」加進 anon 的欄位白名單（fix_students_phone_anon_leak.sql），
--   未登入者讀不到。
-- 不需要新的資料庫函式（RPC）：後台登入後直接讀寫表格。
-- 可重複執行：CREATE TABLE IF NOT EXISTS／ADD COLUMN IF NOT EXISTS／CREATE INDEX IF NOT EXISTS／
--   DROP POLICY IF EXISTS。不改舊資料。
-- ⚠️ 先跑本檔再部署前端（CTIS 匯出分頁會讀寫這三張表）。
-- ============================================================

-- ── 1. event_ctis_settings ───────────────────────────────────
CREATE TABLE IF NOT EXISTS event_ctis_settings (
  event_id         UUID        PRIMARY KEY REFERENCES events(event_id) ON DELETE CASCADE,
  template_name    TEXT,
  columns          JSONB       NOT NULL DEFAULT '[]'::jsonb,
  time_settings    JSONB       NOT NULL DEFAULT '{}'::jsonb,
  include_rejected BOOLEAN     NOT NULL DEFAULT false,
  updated_at       TIMESTAMPTZ DEFAULT now()
);
COMMENT ON TABLE  event_ctis_settings                  IS 'CTIS 匯出設定（每場活動一筆）';
COMMENT ON COLUMN event_ctis_settings.template_name    IS '上傳的模板檔名（只存檔名，不存檔案）';
COMMENT ON COLUMN event_ctis_settings.columns          IS '模板欄位清單（依原順序）：[{ header, note, rule, mapping }]';
COMMENT ON COLUMN event_ctis_settings.time_settings    IS '活動時間設定：{ meals, shuttle, default }';
COMMENT ON COLUMN event_ctis_settings.include_rejected IS '山上審核活動是否匯出「未核准」者';

ALTER TABLE event_ctis_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON event_ctis_settings FROM anon;
GRANT ALL ON event_ctis_settings TO authenticated;

DROP POLICY IF EXISTS "authenticated full access on event_ctis_settings" ON event_ctis_settings;
CREATE POLICY "authenticated full access on event_ctis_settings"
  ON event_ctis_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── 2. ctis_column_memory ────────────────────────────────────
CREATE TABLE IF NOT EXISTS ctis_column_memory (
  norm_header TEXT        PRIMARY KEY,
  mapping     JSONB       NOT NULL,
  updated_at  TIMESTAMPTZ DEFAULT now()
);
COMMENT ON TABLE  ctis_column_memory             IS 'CTIS 欄位對應記憶（全系統共用）';
COMMENT ON COLUMN ctis_column_memory.norm_header IS '去掉日期前綴後的欄名，例：掃塔法會、早齋';
COMMENT ON COLUMN ctis_column_memory.mapping     IS '最近一次使用的對應';

ALTER TABLE ctis_column_memory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ctis_column_memory FROM anon;
GRANT ALL ON ctis_column_memory TO authenticated;

DROP POLICY IF EXISTS "authenticated full access on ctis_column_memory" ON ctis_column_memory;
CREATE POLICY "authenticated full access on ctis_column_memory"
  ON ctis_column_memory FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── 3. ctis_cell_overrides ───────────────────────────────────
CREATE TABLE IF NOT EXISTS ctis_cell_overrides (
  registration_id UUID        NOT NULL REFERENCES registrations(registration_id) ON DELETE CASCADE,
  norm_header     TEXT        NOT NULL,
  value           TEXT        NOT NULL,
  updated_at      TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (registration_id, norm_header)
);
COMMENT ON TABLE  ctis_cell_overrides       IS 'CTIS 預覽手改的格子（跟著報名一起刪除）；親友的 CTIS 學編也存這裡（norm_header＝學員編號）';
COMMENT ON COLUMN ctis_cell_overrides.value IS '手改的值（空字串＝刻意清空）';

ALTER TABLE ctis_cell_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ctis_cell_overrides FROM anon;
GRANT ALL ON ctis_cell_overrides TO authenticated;

DROP POLICY IF EXISTS "authenticated full access on ctis_cell_overrides" ON ctis_cell_overrides;
CREATE POLICY "authenticated full access on ctis_cell_overrides"
  ON ctis_cell_overrides FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── 4. students 新欄位 ───────────────────────────────────────
ALTER TABLE students ADD COLUMN IF NOT EXISTS ctis_student_id        TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS origin_host_student_id TEXT;

COMMENT ON COLUMN students.ctis_student_id        IS 'A 開頭學員的 CTIS 學編（只限有值者唯一）；anon 讀不到';
COMMENT ON COLUMN students.origin_host_student_id IS '從親友建立的學員：當初代報者的學員編號（CTIS 匯出自動認人用；刻意不加外鍵）；anon 讀不到';

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_ctis_student_id
  ON students (ctis_student_id) WHERE ctis_student_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_students_origin_host
  ON students (origin_host_student_id) WHERE origin_host_student_id IS NOT NULL;

-- anon 對 students 是「欄位白名單」（fix_students_phone_anon_leak.sql：
-- GRANT SELECT (student_id, qr_code, name, active, created_at) ON students TO anon），
-- 新欄位不在白名單內，anon 自動讀不到，這裡不另外 GRANT。

-- ── 5. event_templates 新欄位 ────────────────────────────────
ALTER TABLE event_templates ADD COLUMN IF NOT EXISTS ctis_columns JSONB;
COMMENT ON COLUMN event_templates.ctis_columns IS 'CTIS 匯出欄位對應（另存範本時一併存，套用範本時帶入；NULL＝沒有）';
