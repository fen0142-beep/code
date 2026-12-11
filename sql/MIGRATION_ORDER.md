# SQL 遷移執行順序

> 若要在新環境重建資料庫，依照以下順序執行。
> 每個檔案都設計為可重複執行（`CREATE TABLE IF NOT EXISTS`、`CREATE INDEX IF NOT EXISTS`）。

> ⚠️ **SOP（2026-09-02 起）：新增一筆 migration 時，以下 3 件事要在同一次改動裡一起做完，不要拆開／延後：**
> 1. 在本文件（`MIGRATION_ORDER.md`）新增一列，指到新的 `.sql` 檔案。
> 2. 把同一支 `.sql` 檔案的內容，比照既有格式（`-- [N/N] 檔名.sql（日期 追加，說明）` + 內容）append 進 `full_setup_all_in_one.sql` 最後面，供全新環境一次建置。
> 3. 在 `check_migration_version.sql` 的 `VALUES` 清單裡加一列對應的健檢項目，供既有分院比對自己漏了哪些。
>
> 背景：2026-09-02 良師父發現「SQL 都是寫好才下載執行」跟程式碼（git push 後其他分院 Sync fork 即可拿到）比起來，多一層「還要記得同步這兩份輔助檔案」的風險，要求清查落差。清查後找到 2 筆先前漏補的（第 80、91 項，其中第 80 項 `add_session_field_target_sessions.sql` 甚至已經漏了超過一個月都沒人發現，CHANGELOG.md 2026-07-20 那則還誤寫成「已包含在 full_setup_all_in_one.sql」，其實從未真的併入），已在同一次一併補齊（見下方「⚠️ 注意事項」）。往後新增 migration 請務必照上面 3 步驟一次做完，避免同一種疏漏再發生。

## 第一階段：基礎架構

| 順序 | 檔案 | 說明 |
|------|------|------|
| 1 | `schema.sql` | 主要資料表（students、events、registrations 等） |
| 2 | `admin_setup.sql` | 管理員帳號與 anon 基本 GRANT |
| 3 | `role_setup.sql` | 角色定義（admin / volunteer） |
| 4 | `volunteer_access_setup.sql` | 義工存取權限 |
| 5 | `monk_setup.sql` | 法師資料表 |
| 6 | `relationship_setup.sql` | 學員關係連結 |

## 第二階段：報名功能

| 順序 | 檔案 | 說明 |
|------|------|------|
| 7 | `registration_tracking_setup.sql` | 報名追蹤欄位 |
| 8 | `cancel_registration_setup.sql` | 取消報名功能 |
| 9 | `guest_registration_setup.sql` | 訪客報名 |
| 10 | `batch_e_setup.sql` | 批次 E 設定 |

## 第三階段：車輛系統

| 順序 | 檔案 | 說明 |
|------|------|------|
| 11 | `car_arrangement_setup.sql` | 車輛安排主表 |
| 12 | `small_car_leader_setup.sql` | 小車領隊 |
| 13 | `add_direction_to_car_assignments.sql` | 上下山方向欄位 |
| 14 | `fix_unique_for_direction.sql` | 方向唯一值修正 |
| 15 | `add_car_member_checkin.sql` | 車輛報到功能 |
| 16 | `add_pre_depart.sql` | 提早出發設定 |
| 17 | `add_late_return.sql` | 晚回設定 |

## 第四階段：欄位擴充

| 順序 | 檔案 | 說明 |
|------|------|------|
| 18 | `add_field_types.sql` | 自訂欄位類型 |
| 19 | `add_boolean_field_type.sql` | 布林欄位類型 |
| 20 | `add_date_field_type.sql` | 日期欄位類型 |
| 21 | `add_event_type.sql` | 活動類型欄位 |
| 22 | `add_host_student_id.sql` | 主辦人學員 ID |
| 23 | `add_placeholder_column.sql` | 佔位欄位 |
| 24 | `add_activities_fields.sql` | 活動頁欄位 |
| 25 | `add_related_links.sql` | 相關連結 |
| 26 | `add_cover_image_position.sql` | 封面圖位置 |
| 27 | `add_kiosk_open.sql` | Kiosk 開放設定 |
| 28 | `add_volunteer_open.sql` | 義工報名開放 |
| 29 | `add_walkin_mode.sql` | 現場報名模式 |
| 30 | `add_registration_source.sql` | 報名來源 |

## 第五階段：模板與重複活動

| 順序 | 檔案 | 說明 |
|------|------|------|
| 31 | `add_templates_table.sql` | 活動模板表 |
| 32 | `add_phase2_b.sql` | Phase 2b 欄位補充 |
| 33 | `add_phase3.sql` | Phase 3（功德主表） |
| 34 | `phase5_batch1_sessions.sql` | Phase 5 場次 |
| 35 | `phase5_session_fields.sql` | Phase 5 場次欄位 |
| 36 | `phase5_batch1_fix_policies.sql` | Phase 5 RLS 修正 |
| 37 | `add_is_recurring.sql` | 重複活動標記 |
| 38 | `create_recurring_templates.sql` | 重複活動模板 |
| 39 | `template_session_fields_migration.sql` | 模板場次欄位遷移 |
| 40 | `registration_session_checkins.sql` | 場次報到 |

## 第六階段：資料修正與維護

| 順序 | 檔案 | 說明 |
|------|------|------|
| 41 | `class_normalization.sql` | 班別名稱正規化 |
| 42 | `update_fields_and_transport.sql` | 欄位與交通更新 |
| 43 | `batch_update_transport.sql` | 批次交通資料更新 |
| 44 | `update_default_templates.sql` | 預設模板更新 |
| 45 | `dashboard_role_migration.sql` | Dashboard 角色遷移 |
| 46 | `show_transport_to_public_migration.sql` | 交通資訊公開遷移 |
| 47 | `recurring_batch2.sql` | 重複活動批次 2 |
| 48 | `recurring_batch3.sql` | 重複活動批次 3 |
| 49 | `events_lock.sql` | 活動鎖定機制 |

## 定時任務（Cron）

| 檔案 | 說明 |
|------|------|
| `weekly_gonxiu_cron.sql` | 每週功修自動建立 |
| `clean_guest_phone_cron.sql` | 定期清理訪客電話 |

## 第七階段：2026-06 起累積修正（schema.sql／原 1–49 清單之後，2026-07-18 補列）

> 這批是 6/07 之後陸續發生的，之前一直沒有回填進本文件——`schema.sql` 停在 5/23，
> 這段期間另外跑了將近 30 個 migration 才是資料庫的真實狀態。若要在新環境重建，
> 第一～六階段跑完後，接著依序執行以下檔案。全部檔案皆用 `IF NOT EXISTS` /
> `CREATE OR REPLACE FUNCTION` / `DROP POLICY IF EXISTS` 寫法，可重複執行不會出錯。

| 順序 | 檔案 | 說明 |
|------|------|------|
| 50 | `../fix_rls_clean.sql`（在上層 `puyi-signup/` 目錄，不在 `sql/` 內） | 2026-06-05：registrations 移除 anon UPDATE/DELETE；event_donors 完全封鎖 anon |
| 51 | `fix_recurring_fields_volunteers.sql` | 修復定期活動建立時漏複製動態欄位／義工存取 |
| 52 | `fix_rls_registrations_anon.sql` | registrations anon SELECT 收緊，改用 RPC |
| 53 | `fix_volunteer_event_access.sql` | 修復義工可自行擴權漏洞 |
| 54 | `kiosk_submit_registration.sql` | Kiosk 學員自助報名寫入用 RPC，2026-06-11 建立，2026-07-18 已從正式環境取回定義並補存成檔案 |
| 55 | `grant_student_classes.sql` | GRANT service_role 讀取 student_classes（比對未報名名單用） |
| 56 | `fix_friend_registration_rls.sql` | 修復代報親友報名 RLS（新增 kiosk_submit_friend_registration RPC） |
| 57 | `fix_get_student_by_qr_active.sql` | get_student_by_qr 移除 active 過濾，未在籍學員也能報名 |
| 58 | `fix_cancel_registration_rls.sql` | 前台取消報名改用 RPC |
| 59 | `fix_update_checkin_rls.sql` | updateRegistration／checkInOtherTransport 改用 RPC |
| 60 | `add_dormitory_phone_lineid.sql` | 安單寮號＋LINE 綁定＋學員電話三大功能欄位 |
| 61 | `add_show_dormitory_to_public.sql` | 寮號對外公開開關 |
| 62 | `add_dormitory_room_to_rpcs.sql` | 既有 RPC 補上 dormitory_room 欄位 |
| 63 | `add_line_notify_fields.sql` | LINE 車次通知相關欄位 |
| 64 | `grant_students_update_service_role.sql` | GRANT service_role 更新 students（LINE webhook 寫 line_user_id 用） |
| 65 | `add_chore_arrangement.sql` | 福慧出坡排坡系統主體（chores／chore_members 等表） |
| 66 | `add_chore_monk_phone.sql` | 坡務負責法師電話欄位 |
| 67 | `add_chore_checkin_rpc.sql` | 小組長免登入報到頁 RPC |
| 68 | `fix_car_token_security.sql` | 車次 Token 安全修復（RLS + RPC，2026-06-07 建立、2026-07-13 隨排坡系統再更新，內容以此時間點為準） |
| 69 | `add_chore_session_times.sql` | 排坡出坡／報到時間欄位 |
| 70 | `lock_expired_token_pages.sql` | 過期活動 token 頁面鎖定（含 get_head_leader_by_token／is_token_expired 新 RPC） |
| 71 | `fix_chores_anon_policy.sql` | 收緊 chores／chore_members anon 全表讀取，改 RPC |
| 72 | `enhance_chore_locations_rpc.sql` | get_chore_locations_by_event 回傳格式加強 |
| 73 | `add_all_cars_progress_by_token_rpc.sql` | 修復總領隊／小車看板 anon 讀不到資料 |
| 74 | `fix_head_leader_checkin_token.sql` | 修復總領隊／小車看板報到失敗 |
| 75 | `add_donor_dynamic_fields.sql` | 功德主管理改動態欄位（event_donor_fields 新表＋event_donors.answers＋backfill） |
| 76 | `fix_leader_scan_rpc.sql` | 修復 /leader 掃卡入口頁誤判 bug |
| 77 | `add_chore_temple_date.sql` | chores 表補 temple／chore_date 欄位（坡務總表匯出用） |
| 78 | `add_donor_ticket_copies.sql` | 出單機列印張數欄位 |
| 79 | `fix_students_phone_anon_leak.sql` | 安全修正：students 表 anon 讀取權限改白名單（整表 REVOKE + 只 GRANT 安全欄位），堵住 phone／line_user_id 全表外洩，不影響刷 QR 報名與領隊/坡務報到頁（已實測） |
| 80 | `add_session_field_target_sessions.sql` | 場次共用子欄位新增 show_if_session_ids（可鎖定只在特定場次顯示，忽略 show_if_period），不影響既有資料 |

## 第八階段：RPC 主檔整理（2026-07-22，函式健檢後的搬家）

> 背景：用 `D:\Claude\projects\資料庫函式健檢工具\` 掃描才發現，車輛／坡務／學員報名查詢／
> 週期性活動這幾組函式一直沒有固定主檔，同一支函式最多曾散落在 3 支不同的「這次改這個」
> 檔案裡（例如 `get_car_by_token` 同時活在第 62／68／70 項）。以下 4 支新檔案把各自的
> 「目前正式生效、且已合併補齊分歧欄位／補上未上線安全修正」的最終版本收攏成唯一主檔，
> **必須排在第七階段（第 50～80 項）之後執行**，用 `CREATE OR REPLACE` 蓋掉前面幾個舊檔案
> 留下的中間版本，新環境／舊環境都適用。舊檔案本身保留不刪（歷史紀錄＋部分 RLS policy
> 異動仍有效），但檔案開頭都已加註「已作廢」，往後修這幾支函式只回下面 4 支主檔改。

| 順序 | 檔案 | 說明 |
|------|------|------|
| 81 | `rpc_car.sql` | 車輛／隨車法師／領隊 token 主檔：`get_car_by_token`／`get_leader_cars`／`checkin_car_member`／`checkin_all_car`／`checkin_car_monk`／`get_head_leader_by_token`／`is_token_expired`（7 支）。已合併補齊 dormitory_room＋phone 欄位分歧，並補上第 70 項寫了但從未真正部署到正式環境的「活動結束鎖住」安全修正 |
| 82 | `rpc_chore.sql` | 坡務主檔：`get_chore_locations_by_event`／`get_chore_by_token`（2 支） |
| 83 | `rpc_kiosk_student.sql` | 學員報名查詢主檔：`kiosk_get_registrations_for_student`（1 支，含 dormitory_room 欄位） |
| 84 | `rpc_events.sql` | 週期性活動主檔：`create_recurring_events_in_range`（1 支，含複製動態欄位／義工存取設定的完整版本；`recurring_batch2.sql` 的 pg_cron 排程本身不受影響，仍照原檔執行） |

## 第九階段：回山活動功德主通知（2026-07-22）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 85 | `add_donor_dayof_fields.sql` | 新增 `events.has_donor_notify`（獨立開關，控制功德主通知功能）、`event_donors.lunch_table`／`is_table_leader`（活動當天午齋桌次、桌長標記） |

## 第十階段：多日回山排車＋大車移小車持久化（2026-08-04）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 86 | `add_multiday_transport_and_small_overrides.sql` | 新增 `events.multi_day_transport`（多日交通安排開關）、`car_assignments.service_date`（車輛服務日期，NULL=單日活動沿用舊行為）、新表 `car_small_overrides`（大車手動移小車的持久化，取代前端 `guestSmallOverrides` state）。只套用到之後新建的活動，不回填舊資料 |

## 第十一階段：多日回山活動分時段（2026-08-09）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 87 | `add_multi_slot_transport.sql` | 新增 `events.multi_slot_transport`（巢狀在 `multi_day_transport` 底下的分時段開關，預設 false，與 attend_dates 模式互斥）、`car_assignments.time_slot`（上午/中午/下午，NULL=非分時段活動沿用舊行為）。只套用到之後新建的活動，不回填舊資料 |

## 第十二階段：排車其他日期分頁＋分時段彈性選項（2026-08-10）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 88 | `add_other_date_bucket.sql` | 新增 `events.up_slot_options`／`down_slot_options`（分時段選項改後台可勾選，NULL=沿用舊寫死預設）、`car_assignments.is_other_date`（「其他日期」分頁車輛標記，service_date 固定 NULL）、新表 `registration_bucket_overrides`（跨分頁手動 override，含 isStale 判斷用的答案快照）。只套用到之後使用此功能的活動，不回填舊資料 |

## 第十三階段：分時段回程新增「晚上」選項（2026-08-12）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 89 | `add_evening_down_slot.sql` | 放寬 `car_assignments.time_slot` 的 CHECK 限制，允許回程新增『晚上』時段選項，2026-08-12 |

## 第十四階段：小車領隊連結限定單一天（2026-08-25）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 90 | `add_small_car_leader_service_date.sql` | 新增 `head_leader.service_date`（小車領隊限定的服務日期，NULL=不限定，維持原本行為，向下相容單日活動與舊資料）。對應的 `get_all_cars_progress_by_token`（篩選）／`get_head_leader_by_token`（吐出欄位）改動直接在各自主檔（`add_all_cars_progress_by_token_rpc.sql`／`rpc_car.sql`）原地修改，這支檔案只放 schema 變更 |

## 第十五階段：寮號欄位改成依活動開關顯示（2026-08-30）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 91 | `add_has_dormitory_flag.sql` | 新增 `events.has_dormitory`（此活動是否需要住宿安排，預設 false，跟既有 `show_dormitory_to_public` 獨立——後者控制學員/領隊端可見度，這個新欄位只控制後台「報名名單」／「編輯報名內容」要不要出現寮號欄位）。**含資料回填**：任何已經有寮號資料的活動自動打開此開關，避免既有已在使用寮號功能的活動升級後看不到欄位；尚未匯入安單資料但確定需要住宿的活動（例如已建立但還沒匯入的未來回山法會）不會被回填規則抓到，需要良師父自行到「活動設定」勾選 |

## 第十六階段：山上審核（2026-11-14）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 92 | `add_mountain_approval.sql` | 新增 `events.needs_mountain_approval`（需山上審核開關，預設 false）／`events.approval_rejected_text`（未核准時學員頁文字），`registrations.approval_status`（registered／ctis_registered／approved／rejected，預設 registered，含 CHECK 限制）／`approval_updated_at`／`approval_updated_by`。只加欄位，不加觸發器、不加新表、不改權限；既有活動與報名零影響。**跑完這支後，既有環境要再重跑一次第 83 項 `rpc_kiosk_student.sql`**（主檔原地加回傳欄位 `approval_status`，學員頁才讀得到審核狀態；權限不變） |

## 第十七階段：自動停止異動（2026-11-15）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 93 | `rpc_events.sql` → `add_event_auto_lock.sql` | **執行順序：先重跑第 84 項 `rpc_events.sql`**（主檔原地新增 `auto_lock_events()`，SECURITY DEFINER，已 REVOKE PUBLIC／anon／authenticated），**再跑 `add_event_auto_lock.sql`**（新增 `events.auto_lock_at TIMESTAMPTZ`，可空；排 pg_cron 工作 `auto_lock_events` 每 5 分鐘執行一次）。到時間把活動設為 `locked=true` 並清空 `auto_lock_at`，手動解除後不會再被鎖回去。沒填時間的活動不受影響。⚠️ 前端「儲存設定」會送出 `auto_lock_at`，**必須先跑完這兩支 SQL 才能部署前端**，否則所有活動的儲存都會失敗 |

## 第十八階段：排車後報名異動提醒（2026-12-07）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 94 | `add_car_change_ack.sql` | 新增 `registration_changes.car_acked_at TIMESTAMPTZ`（可空，排車頁「排車後異動提醒」按「已確認」的時間）。只加欄位，不加觸發器、不加新表、不改權限（沿用 authenticated 完整存取／anon 只能 INSERT）；既有資料零影響。**先跑這支再部署前端**：前端讀不到這個欄位時排車頁照常運作，只是不顯示提醒 |

## 第十九階段：活動封存＋報名個資保存期限（2026-12-07）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 95 | `rpc_events.sql` → `add_event_archive_and_retention.sql` | **執行順序（單一正確順序，沒有循環依賴）：先重跑第 84 項 `rpc_events.sql`**（主檔原地新增 `snapshot_event_stats(uuid)`、`purge_expired_event_data(boolean)`，皆 SECURITY DEFINER、已 REVOKE PUBLIC／anon／authenticated；plpgsql 執行時才檢查資料表，表還沒建也能先建函式），**再跑 `add_event_archive_and_retention.sql`**（`events` 加 `archived_at`／`archived_prev_status`／`purged_at`；新表 `event_stats_snapshots`、`event_purge_log`，RLS：authenticated 只能讀、anon 無權限；最後排 pg_cron 工作 `purge_expired_event_data` 每天台北 03:17 執行，排上時函式已存在）。保存期限：一般活動結束滿 3 年、定期活動（`is_recurring`）結束滿 3 個月，常數在 `rpc_events.sql` 的 `purge_expired_event_data` 開頭，分院要改就改那裡。⚠️ **排程第一次執行前先跑 `preview_event_purge.sql`**（只預覽、不刪除）確認會清掉哪些活動；不同意就先 `SELECT cron.unschedule('purge_expired_event_data');`。⚠️ **先跑 SQL 再部署前端**：前端活動清單會讀 `archived_at`／`purged_at`，欄位不存在時封存按鈕會失敗。測試專案可用 `test_event_retention.sql`＋`test_event_retention_cleanup.sql` 驗證（**只能在測試專案跑**） |

## 第二十階段：綜合看板 第 1 批（資料庫＋統計）（2026-12-07）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 96 | `add_dashboard_and_class_leaders.sql` → `rpc_dashboard.sql` | **執行順序：先跑 `add_dashboard_and_class_leaders.sql`**（`events` 加 `target_count`／`volunteer_ratio`（INTEGER，CHECK > 0）、`compare_event_id`（UUID → events，ON DELETE SET NULL，CHECK 不能是自己）；`registration_changes` 加 `student_id`／`host_student_id`（TEXT，不加外鍵）並回填舊資料（報名還在 → 直接帶入；已取消 → 唯一同名學員才補；只補 NULL，重跑不覆蓋）＋索引 `(event_id, student_id)`；新表 `class_leaders`（班級幹部，UNIQUE (student_id, class_name, COALESCE(group_name,''))，RLS：authenticated 全權、anon 無權限）、`dashboard_share_links`（分享看板網址，部分唯一索引保證同時只有一條有效，RLS：authenticated 只能讀、anon 無權限）），**再跑 `rpc_dashboard.sql`**（新主檔：內部函式 `mask_name`、`dashboard_session_ids`、`dashboard_is_in_progress`、`dashboard_event_rows`、`dashboard_net_cancels`、`dashboard_roster`、`dashboard_compare`、`dashboard_event_data`，皆 REVOKE PUBLIC／anon／authenticated；`admin_get_dashboard`、`admin_regenerate_dashboard_share_link` 只 GRANT authenticated 且函式內檢查管理員；`public_dashboard_list`、`public_dashboard_event`、`kiosk_get_leader_overview` GRANT anon、authenticated）。不改 `rpc_events.sql`（`dashboard_event_rows` 與 `snapshot_event_stats` 的 rows 判斷規則相同，改一邊要同步改另一邊）。⚠️ **先跑 SQL 再部署前端**：前端寫報名異動紀錄會帶 `student_id`／`host_student_id`，欄位不存在時紀錄寫入失敗。測試專案可用 `test_dashboard.sql`＋`test_dashboard_cleanup.sql` 驗證（**只能在測試專案跑**） |

## 第二十一階段：CTIS 批次匯入 Excel 匯出 第 1 批（資料庫）（2026-12-08）

| 順序 | 檔案 | 說明 |
|------|------|------|
| 97 | `add_ctis_export.sql` | 新表 `event_ctis_settings`（每場活動一筆 CTIS 匯出設定：`template_name`、`columns`、`time_settings`、`include_rejected`；event_id → events ON DELETE CASCADE）、`ctis_column_memory`（全系統共用的欄位對應記憶，PK `norm_header`）、`ctis_cell_overrides`（預覽手改的格子，PK (registration_id, norm_header)，registration_id → registrations ON DELETE CASCADE，報名取消／活動清除時一併刪除）；三張表 RLS：authenticated 全權、anon 無權限（比照 `class_leaders`）。`students` 加 `ctis_student_id`（部分唯一索引，只限有值者唯一）、`origin_host_student_id`（從親友建立的學員：當初代報者的學員編號）；兩欄**不加進** anon 欄位白名單，未登入者讀不到。`event_templates` 加 `ctis_columns JSONB`（可空）。不需要新的資料庫函式。⚠️ **先跑 SQL 再部署前端**。測試專案可用 `test_ctis_export.sql`＋`test_ctis_export_cleanup.sql` 驗證（**只能在測試專案跑**） |

### 不需要執行的檔案（一次性測試／除錯用，已在正式環境清除）

`debug_identity_values.sql`、`test_dormitory_chore_tabs.sql`、`test_dormitory_chore_tabs_cleanup.sql`、
`test_head_leader_board.sql`、`test_head_leader_board_cleanup.sql`、`temp_grant_for_chore_roster_test.sql`、
`test_event_retention.sql`、`test_event_retention_cleanup.sql`、`test_dashboard.sql`、`test_dashboard_cleanup.sql`、
`test_ctis_export.sql`、`test_ctis_export_cleanup.sql`
——這些是驗證假資料或除錯查詢用，不是 schema migration，新環境不用跑。

### 不列入排程的獨立小工具

`fix_event_donors_anon_leak.sql`——`event_donors` 的 anon 權限修復，[52/81] `fix_rls_clean.sql`
已經做過（DROP POLICY + REVOKE），這支不重複排進上面的階段順序。只給「只跑過 `schema.sql`、
沒跑完整套 migration」的舊環境單獨執行救急用，見該檔案開頭註解。

## ⚠️ 注意事項

- ~~`kiosk_submit_registration` RPC 目前沒有存檔~~ **已於 2026-07-18 補上**：從普宜精舍正式
  Supabase 用 `SELECT pg_get_functiondef('kiosk_submit_registration'::regproc);` 取回函式定義，
  存成 `sql/kiosk_submit_registration.sql`（含明確 GRANT EXECUTE，見第 54 項）。
- 2026-06-05 安全修正：`registrations` 移除 anon UPDATE/DELETE，`event_donors` 完全封鎖 anon。
  已列入第七階段第 50 項（`fix_rls_clean.sql`，位於上層 `puyi-signup/` 目錄，不在 `sql/` 內）。
  `fix_rls_critical.sql`（同目錄）是草稿版，多一段未採用的 car_assignments 方案，不需執行。
- 本文件每次有新 migration 都要記得回填，上次漏掉 6/07～7/17 這一大段，就是這次精舍反映
  匯入失敗、追查發現「他版本比較舊」才挖出來的——`schema.sql` 本身沒有同步更新的問題也一併記在這裡：
  `schema.sql` 只到 5/23，之後的表格／欄位/RPC 異動都只存在於個別 migration 檔，沒有回寫主檔，
  新環境務必照順序把 sql/ 全部檔案跑過一輪，不能只跑 `schema.sql` 就當作建好資料庫。
- **2026-07-22 安全性提醒**：第 70 項 `lock_expired_token_pages.sql` 寫的「活動結束後鎖住
  公開 token 頁面」邏輯，經直接查正式環境 `pg_get_functiondef` 核對，`get_car_by_token`／
  `get_leader_cars` 這兩支從來沒有真的部署上線過（只有 checkin_* 三支和 get_chore_by_token
  有生效）。已在第 81 項 `rpc_car.sql` 補上線。已經 Fork 這份程式碼但還沒重新跑過 SQL 的
  分院，**若已經上線一段時間，建議提醒對方補跑第 81～84 項**，否則這個個資外洩缺口
  仍然存在於他們自己的正式環境。
- ~~2026-08-30 發現：`full_setup_all_in_one.sql` 落後這份文件一項~~ **已於 2026-09-02 補齊**：
  整理第 91 項（`add_has_dormitory_flag.sql`）時發現第 90 項
  `add_small_car_leader_service_date.sql`（2026-08-25）沒被併進 `full_setup_all_in_one.sql`，
  但實際動手清查時發現第 90 項後來已經有人補上了（`[92/92]`），真正還缺的是另外兩項：
  第 80 項 `add_session_field_target_sessions.sql`（2026-07-20，CHANGELOG 當初誤寫成「已包含
  在 full_setup_all_in_one.sql」，其實從未併入）跟第 91 項 `add_has_dormitory_flag.sql`
  （2026-08-30）。這次已把兩者都補進 `full_setup_all_in_one.sql`（`[93/93]`／`[94/94]`），
  並在 `check_migration_version.sql` 補上第 90、91 項的健檢列（原本這份健檢表也只做到
  第 89 項）。清查方式：逐一比對本文件列出的每個檔名，跟 `full_setup_all_in_one.sql`
  裡的 `[N/N]` 標記是否一一對應，確認過現在沒有其他遺漏（測試／除錯用檔案除外，見上方
  「不需要執行的檔案」清單）。往後怎麼避免再漏，見本文件最上方新增的 SOP 提醒。
