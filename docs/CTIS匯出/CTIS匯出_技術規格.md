# CTIS 批次匯入 Excel 匯出 — 技術規格（第一版）

> 2026-12-08（民國 115 年 12 月 8 日）21:10 Cowork 撰寫，走 dev-factory 第 3 步。狀態：⏸ 等星星審核（審核點 #2）
> 依據：`docs\CTIS匯出_研究與使用者故事.md` 第二版（13:26 核准）；程式碼以 GitHub `nirvana0720/code` 的 `0408b1f` 為準（星星電腦送修，Cowork 在雲端讀程式碼）。

---

## 0. 與已核准故事不同的地方（請先看）

**故事 G 的親友做法改一個細節。** 故事寫「填入 CTIS 學編後，把這筆報名掛到他名下」。查程式後發現，親友報名（`student_id` 空白）在很多地方被當成「親友」特別處理：排車把親友排在代報者旁邊（`carrangeHelpers.js`、`autoArrange.js`、`CarrangementDetailPage.jsx`）、刷卡頁「您代報的親友」清單、報名名單顯示「○○（△△ 親友）」、功德主用親友姓名比對（`donors.js`）。如果把這筆報名改掛到新學員名下，這些地方都會把他當成一般學員，代報者在刷卡頁就看不到、改不了他的報名，排車也不再自動跟代報者同車。

**改成：** 填入學編時，系統一樣新建一位非在籍學員（學員編號＝CTIS 學編），但**這一場的報名維持親友身分不動**，只把學編記在這筆報名的 CTIS 匯出資料上。之後的活動，代報者再幫他代報時，系統用「姓名＋代報者」自動認出他，匯出時直接帶出學編。他本人也可以自己刷卡報名，那時就是一般學員。效果跟原本想要的一樣（以後可以直接批次匯入），但不會動到現有的親友流程。

---

## 1. 資料模型變動（新 SQL 檔：`sql/add_ctis_export.sql`）

可重複執行（`IF NOT EXISTS`），不改舊資料。

### 1.1 `event_ctis_settings`（每場活動一筆 CTIS 匯出設定）
| 欄位 | 型別 | 說明 |
|---|---|---|
| event_id | UUID PK，FK events ON DELETE CASCADE | |
| template_name | TEXT | 上傳的模板檔名（只存檔名，不存檔案） |
| columns | JSONB NOT NULL DEFAULT '[]' | 模板欄位清單，依原順序：`[{ header, note, rule: {...}, mapping: {...} }]`，見 §3.2 |
| time_settings | JSONB NOT NULL DEFAULT '{}' | 活動時間設定，見 §3.4 |
| include_rejected | BOOLEAN NOT NULL DEFAULT false | 山上審核活動是否匯出「未核准」者 |
| updated_at | TIMESTAMPTZ DEFAULT now() | |

### 1.2 `ctis_column_memory`（全系統共用的欄位對應記憶）
| 欄位 | 型別 | 說明 |
|---|---|---|
| norm_header | TEXT PK | 去掉日期前綴後的欄名，例：`掃塔法會`、`早齋` |
| mapping | JSONB NOT NULL | 最近一次使用的對應（同 §3.2 mapping） |
| updated_at | TIMESTAMPTZ DEFAULT now() | |

### 1.3 `ctis_cell_overrides`（預覽時手改的格子）
| 欄位 | 型別 | 說明 |
|---|---|---|
| registration_id | UUID，FK registrations ON DELETE CASCADE | |
| norm_header | TEXT | 同上 |
| value | TEXT NOT NULL | 手改的值（空字串＝刻意清空） |
| updated_at | TIMESTAMPTZ DEFAULT now() | |
| PK (registration_id, norm_header) | | |

報名被取消、活動被清除（保存期限）或刪除時，跟著報名一起自動刪掉，不會留下個資。親友的 CTIS 學編也存在這裡（norm_header＝`學員編號`）。

### 1.4 `students` 加兩欄
| 欄位 | 型別 | 說明 |
|---|---|---|
| ctis_student_id | TEXT，唯一（只限有值的） | A 開頭學員的 CTIS 學編 |
| origin_host_student_id | TEXT | 從親友建立的學員：當初代報者的學員編號（自動認人用） |

### 1.5 `event_templates` 加一欄
`ctis_columns JSONB`（可空）：另存範本時一併存欄位對應，套用範本時帶入。

### 1.6 權限
三張新表：開 RLS、`REVOKE ALL FROM anon`、`authenticated` 全權（比照 `class_leaders`）。`students` 的兩個新欄位**不加進** anon 的欄位白名單（`fix_students_phone_anon_leak.sql` 第 60 行那份），未登入者讀不到。

### 1.7 三份同步文件（SQL SOP 第 3 步）
`MIGRATION_ORDER.md` 第 97 項、`full_setup_all_in_one.sql` 下一段 `[N/N]`、`check_migration_version.sql` 第 97 項（檢查三張表與 `students.ctis_student_id` 存在）。

**不需要新的資料庫函式（RPC）**：全部是後台登入後直接讀寫表格，沿用既有做法。

---

## 2. 資料存取（新檔 `src/lib/api/ctis.js`，由 `src/lib/supabase.js` 統一出口匯出）

| 函式 | 作用 |
|---|---|
| `getCtisSettings(eventId)` | 讀設定；沒有就回空設定 |
| `saveCtisSettings(eventId, { template_name, columns, time_settings, include_rejected })` | upsert 設定，同時把每欄 mapping 寫進 `ctis_column_memory`（upsert） |
| `getCtisMemory()` | 讀全部記憶 |
| `getCtisOverrides(eventId)` | 讀本活動所有報名的手改格子 |
| `saveCtisOverride(registrationId, normHeader, value)`／`clearCtisOverride(...)` | 存／清除一格 |
| `getCtisExportData(eventId)` | 一次讀齊：報名（沿用 `getEventRegistrationsDetail` 的欄位＋`students.ctis_student_id`）、動態欄位、場次欄位、排車（`car_assignments`＋`car_members`）、親友自動認人用的學員（`origin_host_student_id` 不為空者） |
| `assignCtisIdToGuest(registrationId, { ctisId, name, phone, hostStudentId })` | 親友填學編：學編不存在→新增學員（`qr_code`＝學編、`active`＝true、`origin_host_student_id`＝代報者）；已存在→不新增；最後寫一筆 override（學員編號） |
| `setStudentCtisId(studentId, ctisId)` | A 開頭學員存 CTIS 學編 |
| `markExportedAsCtisRegistered(regIds)` | 沿用 `approvalApi.setApprovalStatus(regIds, 'ctis_registered')` |

新增學員前一定先查學編是否已存在（`importStudents` 是 upsert，會覆蓋，所以**不用它**，直接 insert）。

---

## 3. 邏輯（純函式，全部可單元測試，放 `src/lib/ctis/`）

| 檔案 | 職責 |
|---|---|
| `ctisHeader.js` | `normalizeHeader('01/15(五)掃塔法會')`→`{ norm:'掃塔法會', date:'2027-01-15' }`（年份依活動日期推，跨年要對）；欄名比對用 |
| `ctisTemplate.js` | 讀模板 Excel：找含「學員編號」「姓名」的標題列、找「備註說明」下一列當說明；回傳 `[{ header, note, rule }]`；不是 CTIS 模板就丟白話錯誤 |
| `ctisNoteRule.js` | 把第 8 列說明解析成檢查規則 `rule`：`required`、`allowed[]`（"法師"/"信眾"…）、`format`（date／time／one／number／text）、`requiredIf`（例：身分別1＝義工、搭車＝1、需要停車證＝1） |
| `ctisSuggest.js` | 每欄建議 mapping：先查記憶，再查內建規則（`src/config/ctisRules.js`），都沒有→「師父填」 |
| `ctisTransport.js` | 交通計算：搭車、搭車資訊、需要停車證、車牌（見 §3.3） |
| `ctisTimes.js` | 抵寺／離寺／出發／護持日時、用齋（見 §3.4） |
| `ctisBuildRows.js` | 組出整張表：每人每欄的值、來源（系統／手改／空）、學編從哪來；分出「可匯出」與「需手動報名」兩群 |
| `ctisValidate.js` | 依 rule 檢查每格：紅（必填空、格式錯、不在允許清單、條件必填空）、黃（系統猜的：拆姓名、車牌兩方向不同、學編靠姓名認出） |
| `ctisExport.js` | 產生 xlsx：第 1 列模板原標題，其後資料；**每格 `t:'s'`（文字）**；檔名 `民國年_活動名稱_CTIS匯入_MMDD.xlsx` |
| `ctisFieldsFromTemplate.js` | 故事 C：從欄位清單產生要新增的動態欄位（型別依 rule.format／allowed） |

設定值集中在 **`src/config/ctisRules.js`**：內建欄名規則表、各餐預設時間（早齋 06:00、午齋 11:30、藥石 17:30，每場可改）、複姓清單、交通選項關鍵字、身分別預設對照。分院要調只改這檔。

### 3.1 mapping 的五種類型
```
{ kind: 'student', source: 'student_id'|'name'|'dharma_name'|'surname'|'given_name'|'seq' }
{ kind: 'field',   fieldKey: 'identity', sessionId?: ..., optionMap?: { '學員':'信眾' }, oneIfAnswered?: true }
{ kind: 'calc',    calc: 'arrive_date'|'arrive_time'|'leave_date'|'leave_time'|'depart_date'|'depart_time'
                         |'serve_start_date'|'serve_start_time'|'serve_end_date'|'serve_end_time'
                         |'ride'|'ride_info'|'parking'|'plate'|'meal'|'attend_all', meal?: 'breakfast'|'lunch'|'dinner' }
{ kind: 'manual',  fixed?: '整欄統一值' }
{ kind: 'blank' }
```
法名：系統目前沒有法名欄位 → 預設「留空」（若活動有對應的動態欄位可改成 field）。

### 3.2 內建規則表（第一次見到的欄位怎麼建議）
| 欄名（去日期後） | 建議 |
|---|---|
| No | student/seq |
| 學員編號、姓名 | student |
| 姓、名 | student/surname、given_name |
| 法名 | blank |
| 身分別1 | field identity，optionMap 義工→義工、法師→法師、其他→信眾 |
| 欲發心組別 | field volunteer_group（找不到就找 label 含「發心組別」的） |
| 護持起日／起時／迄日／迄時 | calc serve_* |
| 出發日／時、抵寺日／時、離寺日／時 | calc depart_*／arrive_*／leave_* |
| 掛單日、退單日 | field stay_start／stay_end（is_lodging／stay_overnight 為是才填） |
| 搭車、搭車資訊、需要停車證、車牌號碼 | calc ride／ride_info／parking／plate |
| 早齋、午齋、藥石 | calc meal |
| 欄名與某動態欄位的 label 相同 | field 該欄位 |
| 說明是「需填1」的其他欄（法會項目） | calc attend_all（有報名就 1） |
| 其他 | manual |

### 3.3 交通（`ctisTransport.js`）
- 每個方向的交通種類：**先看排車結果**（這人在該方向的 `car_members`，大車＝`car_type='large'`、小車＝`small`），沒排車再看答案，沿用 `carrangeHelpers` 的 `isLargeCar`／`isSmallCar`／`isOtherTransport`。
- 「搭精舍車（大車）」→大車；精舍小車、「搭學員的車」、「自行開車」→小車；「其他」或沒填→不搭車。
- 搭車＝任一方向是大車或小車 → `1`，否則空白。
- 搭車資訊＝`{去程日期}{大車|小車}/{回程日期}{大車|小車}`，沒有的方向那一半空著（`去/`、`/回`）。日期：排車的 `service_date`，沒有就用活動開始日（去程）／結束日（回程）；多日活動取去程第一天、回程最後一天。
- 需要停車證＝任一方向「自行開車」→ `1`；車牌號碼＝去程車牌，沒有就用回程；兩方向都有且不同 → 黃。

### 3.4 時間與用齋（`ctisTimes.js`）
活動時間設定 `time_settings`：
```
{ meals: { breakfast:'06:00', lunch:'11:30', dinner:'17:30' },
  shuttle: { depart_date, depart_time, arrive_date, arrive_time, leave_date, leave_time },   // 精舍車
  default:  { arrive_date, arrive_time, leave_date, leave_time } }                          // 其他人
```
- 抵寺／離寺：有填 `arrive_time`／`leave_time`（datetime）的人用自己的；搭精舍車（去程／回程分開看）用 shuttle；其他人用 default。
- 出發：去程搭精舍車用 shuttle.depart；其他人空白。
- 護持起／迄：身分別為義工才填，等於抵寺／離寺。
- 用齋（每一天、每一餐一欄）：該欄日期＋餐時間，介於抵寺與離寺之間（含等於）→ `1`。欄名讀不出日期時用活動開始日。
- 日期一律 `YYYY-MM-DD`（西元）、時間 `HH:mm`。

### 3.5 學編從哪來（`ctisBuildRows.js`）
1. 一般學員：9 碼學員編號（不是 A 開頭）。
2. A 開頭學員：`students.ctis_student_id`；沒有 → 需手動報名。
3. 親友：手改格（override）有學編就用；沒有就找 `origin_host_student_id`＝這筆的代報者、且姓名相同的學員 → 用他的學員編號（標黃「系統認出」）；都沒有 → 需手動報名。

### 3.6 匯出對象
本活動目前全部報名；山上審核活動排除「未核准」（`include_rejected` 打勾才含）。手改格只存「跟系統值不同」的；報名資料改了以後手改格保持，加一個小記號。

---

## 4. 前端（新資料夾 `src/components/ctis/`，每檔 ≤ 400 行）

| 檔案 | 內容 |
|---|---|
| `CtisExportTab.jsx` | 分頁主體：讀資料、切換三個區塊（① 模板與欄位對應 ② 活動時間設定 ③ 預覽與匯出） |
| `CtisTemplateUpload.jsx` | 上傳模板、重新上傳時列出「新增／消失的欄位」 |
| `CtisColumnMapTable.jsx`／`CtisColumnMapRow.jsx` | 每欄一列：欄名、山上說明、分類下拉、細項（選欄位、選項對照、統一值） |
| `CtisCreateFieldsModal.jsx` | 故事 C「依模板建立報名欄位」：勾選要新增的欄位；已有報名時先提醒 |
| `CtisTimeSettings.jsx` | 各餐時間、精舍車時間、其他人預設時間 |
| `CtisPreviewTable.jsx` | 預覽表（紅／黃、篩選只看有問題的、格子可改）、統計列、匯出按鈕 |
| `CtisManualList.jsx` | 需手動報名清單（姓名、電話、代報者）、複製清單、填入 CTIS 學編 |

**修改既有檔：**
- `src/pages/admin/EventDetailPage.jsx`：分頁清單加 `{ key:'ctis', label:'📤 CTIS 匯出', adminOnly:true }`，加一行 `{tab==='ctis' && <CtisExportTab event={event} fields={fields} />}`。**不加其他邏輯。**
- `src/components/students/EditStudentModal.jsx`：加「CTIS 學編」輸入（只有 A 開頭學員顯示）；`src/lib/api/students.js` 的 `updateStudentFull` 多收 `ctis_student_id`。
- `src/lib/api/eventCopy.js`：複製新年度時一併複製 `event_ctis_settings`（日期類的 time_settings 一起平移；不複製手改格）。
- `src/lib/templateFromEvent.js`、`src/lib/api/templates.js`、`EventDetailPage` 套用範本那段（第 865 行附近）：存／帶 `ctis_columns`。套用範本那段只加一行呼叫，邏輯放 `ctis.js`。
- `src/lib/supabase.js`：匯出 `api/ctis.js`。

---

## 5. 需要的測試

**單元測試（`test/unit_ctis.mjs`，加進 `run_unit.mjs`）**
- 成功：欄名去日期（含跨年 12/31→01/01）；第 8 列說明解析（允許清單、日期／時間／1、條件必填）；建議分類（記憶優先、內建規則、label 相同）；搭車三種組合（來回、僅去、僅回）、大車／小車判斷以排車為準；停車證＋車牌；用齋邊界（抵寺剛好等於餐時間＝1、離寺早一分鐘＝空）；護持只給義工；學編三種來源；拆姓名含複姓；xlsx 每格是文字。
- 失敗：不是 CTIS 模板→錯誤訊息；必填空、格式錯、值不在允許清單、條件必填空→紅。
- 邊界：沒有交通欄位的活動；多日活動；模板重新上傳欄位增減；手改格保留；A 開頭沒有 CTIS 學編→需手動報名；親友姓名相同但代報者不同→不自動認。

**資料庫測試（測試專案 `puyi-signup-test`，`sql/test_ctis_export.sql`＋cleanup）**
- 三張表 anon 讀不到；`students.ctis_student_id` anon 讀不到；刪報名時手改格一起刪；`ctis_student_id` 重複被擋。

**正式網站驗收（Cowork 用 Chrome，用「測試」類活動，不改真實報名）**
- 上傳本次 116 年臘八模板 → 分類建議正確 → 預覽 → 匯出檔用 Excel 開，欄名順序一字不差、每格是文字。

---

## 6. 會被動到的檔案（完整清單）

新增（24）：`sql/add_ctis_export.sql`、`sql/test_ctis_export.sql`、`sql/test_ctis_export_cleanup.sql`、`src/config/ctisRules.js`、`src/lib/api/ctis.js`、`src/lib/ctis/` 10 檔（§3）、`src/components/ctis/` 8 檔（§4）、`test/unit_ctis.mjs`

修改（12）：`sql/MIGRATION_ORDER.md`、`sql/full_setup_all_in_one.sql`、`sql/check_migration_version.sql`、`src/lib/supabase.js`、`src/pages/admin/EventDetailPage.jsx`、`src/components/students/EditStudentModal.jsx`、`src/lib/api/students.js`、`src/lib/api/eventCopy.js`、`src/lib/templateFromEvent.js`、`src/lib/api/templates.js`、`test/run_unit.mjs`、`CHANGELOG.md`

不動：排車、刷卡頁、報名名單、山上審核、功德主、看板的任何邏輯。

---

## 7. 安全性注意事項

- 新分頁只給管理員（`adminOnly`）。資料表層面跟系統其他後台表一樣是「登入者都可讀寫」，義工帳號理論上能用技術手段讀到，屬於全系統既有的取捨（同 `class_leaders`），不另做。
- 未登入者讀不到三張新表、讀不到學員的 CTIS 學編。
- 模板只在瀏覽器裡讀，不上傳檔案；資料庫只存欄名和說明文字，不存模板裡的範例資料。
- 匯出每格強制文字，避免學員填的內容（例如以 `=` 開頭）在 Excel 被當成公式執行。
- 手改格跟著報名刪除，保存期限清除時不會殘留個資。
- 新增學員前先查重複，不用 upsert，避免覆蓋既有學員。
- 錯誤訊息用白話，不把資料庫原始錯誤整段顯示。

---

## 8. 分批交給 Claude Code

1. **第 1 批：資料庫＋邏輯**（不出現畫面）：`add_ctis_export.sql`＋三份同步文件＋測試 SQL、`ctisRules.js`、`src/lib/ctis/` 全部、`api/ctis.js`、`unit_ctis.mjs`。先在測試專案跑 SQL 與單元測試全過，再跑正式環境、健檢第 97 項 ✅，才 push。
2. **第 2 批：設定畫面**：CTIS 匯出分頁的 ① 模板與欄位對應、② 活動時間設定、依模板建立報名欄位。
3. **第 3 批：預覽與匯出**：③ 預覽、匯出、需手動報名清單、填學編、學員編輯視窗的 CTIS 學編、複製新年度／範本帶入。

需要本機：Claude Code 寫程式、跑測試、雙擊部署 bat——**等星星的電腦修好或換好新電腦再開始第 1 批。**
