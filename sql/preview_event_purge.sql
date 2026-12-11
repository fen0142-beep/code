-- preview_event_purge.sql（2026-12-07）
-- 只預覽、不刪除：列出「現在已到保存期限、排程下次執行會清除」的活動與各表筆數。
-- 結果是一個 JSON：events 陣列每一項有活動名稱（name）、結束日（end_date）、
--   保存期限（retention）、將刪筆數（will_delete）。
-- 若不同意清除，先停用排程再討論：SELECT cron.unschedule('purge_expired_event_data');
SELECT purge_expired_event_data(true);
