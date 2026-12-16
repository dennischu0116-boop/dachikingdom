# 《大清帝國》SPA 遷移第六階段 A 報告

完成日期：2026-12-16（Asia/Taipei）

開發分支：`migration/spa`

第五階段基準：`4a53b5083ca45d8a076c0942ae6087358c8d70fd`

## 1. 分支同步基準

開始時 `origin/migration/spa` 等於第五階段基準，工作樹乾淨。`origin/main` 已前進至 `17365f4b36ca3808a704baae425a1f84b75bace9`，包含雲端槽位 UI、戰鬥載入、存檔進度／切換保護及測試時間修正。這些變更不改排行榜公式或存檔格式，已安全合併，合併提交為 `b3ba46681ca8d35c9bef283a81aab7169e7d14a1`。

唯一衝突位於 `AppState.html` 的 `prepareRankedAttempt`：保留 main 的逾時與回傳驗證，同時保留第五階段 `qingPlatform.rankVerification.beginAttempt` 抽象層。`scripts/verify-production.mjs` 的 fixture 同步改用平台介面。未合併回 main，未修改 SPA01。

階段結束 fetch 時 main 又新增 `5dc6089a4d54499356edb831db6fca984ef89b2b`（戰鬥驗證與存檔切換）。因涉及 `beginRankedAttempt`、存檔安全與核心 UI，已依政策優先同步，合併提交為 `60dc46d`。衝突只在 `scripts/verify-production.mjs` fixture；保留 main 的 20 秒 inline 戰鬥核對／短鎖重試，同時讓實際遊戲與測試仍透過 `qingPlatform.rankVerification.beginAttempt`，未倒退成核心直接呼叫 `qingCloudGas`。結束基準為 main `5dc6089`，沒有已知未同步 main 提交。

## 2. Workers 後端架構

新增獨立 `workers/` TypeScript 模組：

- `workers/src/index.ts`：v1 router、公開讀取、預留寫入拒絕、結構化日誌與降級錯誤。
- `workers/src/http.ts`：統一 envelope、錯誤碼、CORS、64 KiB request limit、分頁大小檢查。
- `workers/src/auth.ts`：Firebase ID Token、CrazyGames 正式驗證器骨架與測試 fixture。
- `workers/src/db.ts`：九項 metric、keyset cursor、D1 有界查詢、冪等、限流、容量錯誤映射。
- `workers/src/history.ts`：四種舊來源去重及歷史最高合併，結果固定標示 `historical`。
- `workers/wrangler.toml`：development／test／production 分離；D1 ID 全為無效占位符，`RANKED_WRITES_ENABLED=false`。
- `workers/migrations/0001_initial.sql`：完整 schema／index。
- `scripts/build-workers.mjs`：只做本機 esbuild bundle，不呼叫部署。
- `workers/README.md`：Windows、macOS、Linux 共用的本機操作方式。

本機流程：`npm run workers:migrate:local` 後執行 `npm run dev:workers`。migration 指令固定帶 `--local`；沒有 Cloudflare 登入、遠端 D1 或部署動作。

日誌只有 `requestId`、HTTP method、path、status、duration、environment；不記錄 token、Firebase UID、CrazyGames userId、IP、payload 或 API key。

## 3. D1 Schema 與索引

| 資料表 | 用途 | 關鍵限制／索引 |
|---|---|---|
| `players` | 內部玩家主體 | 不含平台帳號字串 |
| `player_identities` | 平台身分 | `UNIQUE(platform, platform_subject)`，兩平台命名空間獨立 |
| `dynasties` | 王朝、所有權、公開詳細資料 | owner FK；mode + rules index；不含完整存檔 |
| `dynasty_search_terms` | 王朝／帝號前綴搜尋 | `(term, dynasty_id)` range index |
| `dynasty_avatars` | 延遲讀取頭像 | 與王朝分表；18,000 字元上限 |
| `leaderboard_rules` | mode + 規則版本 | `(version, mode)` 複合主鍵 |
| `leaderboard_entries` | 九項歷史最高與名次 | 每王朝／metric／版本唯一；分頁、王朝、驗證狀態三組 index |
| `ranked_attempts` | 排行挑戰序號及承諾 | owner、sequence、expiry、status；不儲完整存檔 |
| `challenge_verifications` | 挑戰驗證結果 | attempt index；verifier version／decision／reason |
| `idempotency_requests` | 寫入去重 | actor + endpoint + key 主鍵，request hash 衝突回 409 |
| `rate_limit_buckets` | 可信寫入限流 | bucket + window 主鍵與 expiry index |
| `announcements` | 公告 | published／時間窗 index |
| `admins` | 管理員角色 | 平台 identity FK；不信任客戶端旗標 |
| `admin_audit_log` | 管理稽核 | actor 與 target 時序 index |
| `import_batches`／`import_records` | 歷史匯入批次／來源去重 | source digest、source record ID、reason code |

不把 Firebase 五槽存檔或任何完整玩家存檔搬入 D1；Firebase 與 CrazyGames 也不自動連結帳號或共享存檔。

## 4. API 契約

成功格式：`{ok:true,data,meta:{apiVersion,requestId,generatedAt,nextCursor?}}`。

失敗格式：`{ok:false,error:{code,message},meta:{...}}`。

已實作公開／有界讀取：

| API | 驗證 | Phase 06A 行為 |
|---|---|---|
| `GET /api/v1/health` | 無 | 檢查 D1；不可用回 503 |
| `GET /api/v1/capabilities` | 無 | 明示排行寫入／驗證為 false |
| `GET /api/v1/leaderboards` | 無 | mode、metric、rulesVersion、limit≤50、cursor、prefix search |
| `GET /api/v1/leaderboards/me` | 必須 | 只查該平台 subject 所有的王朝 |
| `GET /api/v1/dynasties/:id` | 無 | 只回公開 detail，不回 owner subject |
| `GET /api/v1/dynasties/:id/avatar` | 無 | 頭像分離延遲讀取 |
| `GET /api/v1/announcements` | 無 | published + 生效時間窗，最多 50 |

`POST /dynasties`、`POST /ranked-attempts`、`POST /ranked-attempts/complete`、`POST /leaderboards/submit` 與公告管理 CRUD 僅保留路由；前四者先驗證身分，再固定回 `WRITE_NOT_ENABLED` 或 `UNVERIFIED_RANK_SUBMISSION_BLOCKED`。即使環境變數被誤設，本階段也沒有啟用寫入程式路徑。

主要錯誤碼包括：`AUTH_REQUIRED`、`INVALID_ID_TOKEN_*`、`CRAZYGAMES_AUTH_NOT_CONFIGURED`、`MOCK_IDENTITY_FORBIDDEN`、`INVALID_CURSOR`、`INVALID_PAGE_SIZE`、`REQUEST_TOO_LARGE`、`RATE_LIMITED`、`IDEMPOTENCY_KEY_REUSED`、`UNVERIFIED_RANK_SUBMISSION_BLOCKED`、`DATABASE_UNAVAILABLE`、`SERVICE_CAPACITY_EXCEEDED`。

## 5. 身分驗證

### Firebase

`verifyFirebaseIdToken` 驗證：RS256、header `kid`、Google Secure Token JWKS、完整簽章、允許的 Project ID（audience）、`https://securetoken.google.com/{projectId}` issuer、非空且 ≤128 的 subject、`exp`、`iat`、`auth_time`。客戶端 UID 完全不用；不建立服務帳戶、不需要私鑰。測試覆蓋合法 token、偽造簽章、未知 audience、空 subject、過期 token。

### CrazyGames

依 2026-12-16 官方 User 文件預留 `Authorization: CrazyGames <token>`：RS256、`kid`、`https://userportal.crazygames.com/.well-known/jwks.json`、`userId`、`gameId`、期限。必須由 Developer Portal 的正式 Game ID 精確比對；目前沒有 Game ID，所以正式 verifier 回 `CRAZYGAMES_AUTH_NOT_CONFIGURED`。

本機 fixture 使用 `Bearer cgtest:<subject>:<HMAC>`，只在 `APP_ENV=test`、`MOCK_AUTH_ENABLED=true` 且測試程序注入 secret 時有效。production 明確拒絕。沒有載入 CrazyGames SDK。

## 6. 排行排序與分頁

九項維持 `UNITY`、`TREASURY`、`MINISTER`、`CHILD`、`REIGN`、`FOREIGN`、`ENDLESS`、`MERIT`、`CHALLENGE`；一般模式拒絕 `CHALLENGE`。

既有契約來自 `CodeDynastyLeaderboard.js`：

- `dynastyRankValue_`／`dynastyRankAchievedAt_`：九項取值與達成時間。
- `getDynastyLeaderboard`：`UNITY` 升冪，其餘降冪；`FOREIGN` 同分先比 stage 數；再比達成時間、`dynastyId`。
- `dynastyRankMerge_`：合法歷史最高合併。
- `getDynastyLeaderboardAvatar`：自訂頭像延遲讀取。
- `getExpeditionLeaderboard` 與 Firebase Bridge 同名函式：無盡遠征／戰功 tie-break。
- `dynastyChallengeResult`：挑戰難度倍率與計分，未修改。

D1 將最終 `rank_position` materialize，使用 `idx_leaderboard_page(mode,metric,rules_version,rank_position,dynasty_id)` 及 keyset cursor；每次最多讀 `limit+1`，禁止前端下載全表排序。搜尋改用 `dynasty_search_terms` 有界 prefix range。名次重算只允許未來可信匯入／驗證程序，Phase 06A 沒有玩家寫入。

## 7. Firestore 安全缺口及本機修正

### 發現

1. `firestore.rules` 原本允許所有 signed-in 使用者（包含 Anonymous Auth）直接 create/update 自己的 `leaderboards`／`dynastyLeaderboards`；規則只驗 owner 與欄位形狀，無法驗證玩法、分數、`rankProof` 或 sequence。
2. `src/firebase/bridge.ts` 的 `qingFirebase.invoke` 與 `google.script.run` shim 直接對外暴露 `submitLeaderboardScore`、`submitDynastyLeaderboardScore`、`importExistingLeaderboardScores`，可繞過 Web Adapter 的拒絕。
3. `getDynastyLeaderboard`／`getExpeditionLeaderboard` 仍把 Firestore 全 collection 下載後排序；Phase 06A Workers API 已提供有界替代，但尚未切換正式前端。
4. `importExistingLeaderboardScores` 可將最多 200 筆客戶端資料寫為目前 UID，沒有可信來源證明。

### 修正（僅 repository／本機 Emulator，未部署）

- `firestore.rules` 保留兩套排行榜公開 read，但 create/update/delete 全部 `false`。
- `invokeBridgeMethod` 同時攔截三個排行寫入／匯入方法；Firebase Bridge 與 GAS shim 都回 `UNVERIFIED_RANK_SUBMISSION_BLOCKED`。
- Emulator 測試先確認匿名／登入玩家直接寫入失敗，再用 rules-disabled fixture seed，確認公開讀取不受影響。
- 五槽雲端存檔仍只允許 Google provider、本人 UID、1–5 槽、revision +1 與 slot identity 不變；公告 published read／admin CRUD、帳號隔離規則未放寬。
- GAS 的 `submitDynastyLeaderboardScore`、`beginRankedAttempt` 與原規則完全保留，GAS 正式版不受 Firestore 規則影響。

遠端 `daqingkingdom-spa-test` 現有 Rules 未部署、未修改，因此必須分開標示：**本機新 Rules 已測；遠端既有 Rules 未驗證為已更新，仍可能保有舊寫入能力。**

## 8. 歷史資料遷移方案

來源分為 `gas_legacy`、`gas_dynasty`、`firestore_legacy`、`firestore_dynasty`。流程：

1. 只接受離線匯出檔；先計算 batch digest，寫入 staging，不直接讀正式玩家資料。
2. 以來源 + source record ID 去重；用既有 `dynastyId` 為第一識別，缺少時才使用受控 mapping table，不以同名自動合併。
3. 保留來源標記、source record ID、原規則版本、匯入批次及 payload digest。
4. 每個 `(dynasty, metric, rulesVersion)` 合併歷史最高：`UNITY` 取最低，其他取最高；同分沿用既有 tie-break。
5. 不同規則版本不互相比較、不覆蓋。
6. 全部舊資料固定 `verification_status=historical`；只有未來新 verifier 接受的 attempt 才能標示 `verified`。
7. 刪除 Firebase 存檔不刪除合法歷史排行；王朝與存檔生命週期分離。
8. 先用虛構資料 dry-run、產出 accepted／duplicate／rejected 報告，再由人工核對；Phase 06A 沒有正式匯入。

`mergeHistoricalPeaks` 已用四來源虛構 fixture 驗證去重、最高值、UNITY 最低值及 `historical` 標記。

## 9. 免費方案成本分析

官方資料查閱日期：2026-12-16。

| 服務 | 官方免費額度／限制 | 本設計影響 |
|---|---|---|
| Workers Free | 100,000 requests/day；HTTP request CPU 10 ms | 公開查詢有界；JWT crypto 需在後續真實 edge 壓測確認 CPU |
| D1 Free | 5,000,000 rows read/day、100,000 rows written/day、5 GB total | index 降低掃描；公開讀取不寫 D1 rate bucket |
| Firestore Spark | 1 GiB、50,000 reads/day、20,000 writes/day、20,000 deletes/day、10 GiB outbound/month | 仍只承擔五槽存檔與現有公告；排行榜逐步轉 Workers/D1 |

官方來源：

- <https://developers.cloudflare.com/workers/platform/limits/>
- <https://developers.cloudflare.com/workers/platform/pricing/>
- <https://developers.cloudflare.com/d1/platform/pricing/>
- <https://firebase.google.com/docs/firestore/quotas>
- <https://docs.crazygames.com/sdk/user/>

成本估算（不是遠端帳務實測）：一頁 20 名約讀 ≤21 個排行 index entry + ≤21 次 dynasty PK lookup，約 42 rows read；若全部請求都是此查詢，D1 讀取額度約可容納 119,000 頁／日，但 Workers 100,000 requests/day 會先成為上限。寫入會同時計入資料表與索引，後續一次驗證提交粗估 8–20 rows written；以最保守 20 計算約 5,000 次／日，仍需用實際 D1 `meta.rows_written` 校正。

降級順序：快取最後成功公開資料（後續前端工作）→顯示「排行榜／公告暫時無法使用」→禁止重試風暴→繼續完整離線遊玩與本機／Firebase 存檔→下載／匯入仍可用。不可把失敗成績排隊後自動標成可信；必須重新取得有效 attempt。

## 10. 效能及安全測試結果

`workers/performance-results.json` 為實際本機 Miniflare D1 結果；延遲不含 edge／網路，容量不含 SQLite page、索引與 metadata，因此容量是估算。

| 王朝數 | fixture seed | query median | query p95 | payload 容量估算 | 查詢計畫／掃描 |
|---:|---:|---:|---:|---:|---|
| 100 | 94.42 ms | 43.161 ms | 53.968 ms | 11,092 B | covering index；估 ≤21 + 21 PK |
| 1,000 | 250.53 ms | 35.663 ms | 42.011 ms | 111,893 B | covering index；估 ≤21 + 21 PK |
| 10,000 | 2,676.85 ms | 43.884 ms | 58.553 ms | 1,128,894 B | covering index；估 ≤21 + 21 PK |

Cloudflare D1 local API 沒有在此測試回報 production billing `rows_read`；掃描列數以 SQL 上限與 `EXPLAIN QUERY PLAN` 推估，已明確標示估算。10,000 王朝、九項全滿的容量粗估約 8–20 MB（含 detail 形狀差異但不含真實頭像），仍需 Phase 06B／部署前用相同 fixture 取得 D1 meta 與實體 page 數。

安全／契約自動測試覆蓋：D1 migration、統一 envelope、CORS allowlist、64 KiB、九項能力、一般模式禁 CHALLENGE、20+1 keyset pagination、prefix search、JWT 合法／偽造／過期／錯誤 project、CrazyGames gameId、跨平台 subject 隔離、Mock 禁入 production、冪等 replay／hash conflict、限流、未驗證寫入拒絕、資料庫中斷 503、quota 錯誤映射與歷史合併。

完整驗證結果：

- `npm run verify:production`：通過（v1.7.5；最終同步後 GAS bundle 1,614,761 bytes）。
- `npm run verify:spa`：通過（747 個路徑無大小寫衝突、TypeScript、Vite、靜態素材）。
- `npm run verify:all`：通過；已包含 production、SPA、Workers。
- `npm run verify:case`：通過。
- `npm run test:platform`：通過（GAS／Web／Offline／CrazyGames Mock）。
- `npm run verify:workers`：通過（型別、API／安全契約、100／1,000／10,000 效能）。
- `npm run verify:emulator`：通過。首次因執行環境 home cache 不可寫而未啟動；改用 `/tmp` 的 `FIREBASE_EMULATORS_PATH` 後重跑成功。Firebase CLI 只警告未來 v16 將要求 Java 25；目前 v15 + Java 21 測試成功。
- `npm run test:firebase:spark`：通過；只對 `daqingkingdom-spa-test` 建立並刪除虛構匿名帳號，匿名雲端存檔遭拒、公開讀取成功，沒有輸出 config／API key。
- `npx wrangler types --config workers/wrangler.toml --env test`：通過，確認 test D1 binding 與環境隔離設定可解析；只輸出暫存型別，未部署。
- GitHub Actions run [49736569502](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/49736569502)：全部通過。Linux `verify:all` 1m16s、Windows（含 `verify:workers`）2m17s、Firebase Emulator 1m54s。

## 11. 尚未完成的功能及風險

- Workers 與 D1 沒有部署，SPA 尚未改接 Workers；目前只是可測的後端基礎。
- 正式排行榜寫入、ranked attempt 完成、名次 materialization、公告管理 API 都預設拒絕／未實作。
- CrazyGames 尚無正式 Game ID；只有 verifier 契約與本機 fixture，沒有 SDK。
- Firebase 遠端 Rules 未部署；遠端舊 Rules 的直接寫入風險仍須未來經授權部署修正。
- D1 公開 rate limit 是 isolate best-effort，不能作為安全邊界；可信寫入需用 D1 bucket／Cloudflare Rate Limiting（若免費條件適合）與濫用監控。
- 公開 prefix search 不等同舊版任意 substring；完整相容需建立受控 n-gram/token index，不能退回全表掃描。
- `rank_position` 需可信重排 job／transaction；併發、規則切版及歷史插入仍要在 Phase 06B 完成。
- 雜湊、簽章、server RNG 只能證明資料來源／隨機數，不能證明整段遊戲狀態合法。
- 沒有任何正式玩家資料、Firebase Rules、Indexes、Cloudflare 或 D1 遠端資源遭讀寫／部署。

第四階段人工測試仍保留：

1. 第二個真實 Google 帳戶的玩家隔離。
2. 真實公告管理員 CRUD。
3. 真實系統層斷網（非 SDK disableNetwork）後的遊玩與復原。

Firebase Web API Key 限制仍應由擁有者在 Google Cloud Console 限定 Firebase APIs 與正式／測試網域；不得把實際 key 寫入報告、終端輸出或 Git，也不在本階段輪替。

## 12. 第六階段 B 具體實作計畫

### 影響排行的操作盤點

| 領域 | 現有入口／函式 | 必須驗證的資料 | 建議方式 |
|---|---|---|---|
| 年度結算 | `AppState.html: nextYear`、`calculateYearlyIncome`／`calculateYearlyExpenses` | 年、國庫、人口、軍隊、穩定、人物年齡、事件佇列 | 決定性年度 event + 前後 state commitment；伺服器重播核心 |
| 國庫／資源 | 徵稅、招募、科技研究、商店／物品交易；`applyImperialItemTransaction` | 花費、收入、上限與來源 | 增量 ledger + 不變量；重要結算伺服器重播 |
| 人物能力 | 任命、培訓、退休、死亡；`peakNonRoyalMinister` | minister score、任期、來源 | 事件重播 + server-issued random draws |
| 皇室子嗣 | 生育、命名、教育、任官；`rollNewChildEducationTalent`／`rollChildEducation` | aptitude、能力、親屬與最高值 | 事件重播；出生／教育 RNG 由 attempt stream 提供 |
| 在位年數 | `nextYear`、繼承／退位流程 | dynastyYear、emperor reign、死亡／繼承 | sequence 單調、年度狀態機重播 |
| 戰爭 | `CampaignWarView.attack`、防守結算、`warBattlePreview` | 兵力、將領、花費、勝負、統一時間 | server RNG + 戰鬥純函式重播；不可只收結果 |
| 遠征 | Expedition A/B/C 流程、`getExpeditionLeaderboard` | stage、merit、難度、部署、撤退／重抽 | attempt event replay；stage transition 驗證 |
| 挑戰功勳 | `dynastyChallengeResult`、`calculateChallengePoints` | challenge config、進度、倍率、九項最高 | 伺服器重算公式，禁止 client score |
| 隨機事件 | `generateDynamicEvent`、年度／朝會／微服／後宮事件 | 候選池、choice、effect、reward | server-seeded ordered draw + event replay；記錄消耗序號 |
| 科技／物品／增益 | `calculateTechBonuses`、`claimImperialItemReward`、特殊人物／妃嬪增益 | unlock、庫存、claim id、buff 時序 | ledger + claim idempotency + 重播 |

### 驗證協定

1. `beginRankedAttempt` 發出 server attempt ID、規則版本、初始 state commitment、sequence=0、短效 expiry；伺服器保存 RNG stream commitment，不把未來值一次送給 client。
2. `prepareRankedAttempt` 每個需要隨機的操作提交 action key、normalized input、上一 sequence；伺服器檢查狀態機、原子增加 sequence，回傳該步所需 rolls。
3. client `rankProof` 只作 attempt/sequence transport，不能自行宣稱 eligible；最終資格只取伺服器 verification record。
4. 事件採 append-only、idempotency key、前後 state digest。高風險操作（年度、戰爭、遠征、挑戰結算）伺服器重播；低風險 UI 行為不送出。
5. 定期 checkpoint 只縮短重播，不取代從可信 checkpoint 到結果的完整驗證；公式／資料表用 rules version 固定。
6. 匯入存檔、舊存檔回滾、sequence 倒退、同一 pending key 改部署、重複挑戰、重抽都使該 attempt 無資格；仍可離線繼續玩。
7. server RNG + hash + signature 僅防竄改／重抽，必須搭配合法 action、資源守恆、狀態轉移與完整 sequence 驗證。
8. 完成後由 verifier 直接計算九項候選值，transaction 合併歷史最高、重排受影響 page，才允許 `verified` entry。

### 交付順序

1. 抽出不改數值的純計分／normalization 契約測試，鎖定 GAS 現有公式。
2. 實作 attempt／event D1 repository、idempotency、expiry、sequence concurrency tests。
3. 先驗證年度結算與單場戰爭，再擴至遠征／隨機事件／科技物品。
4. 實作 server verifier 與九項 materialization；歷史資料保持 `historical`。
5. Web Adapter 改接 Workers read API；失敗自動降級但不影響存檔。
6. 完成 Firebase／CrazyGames 真實 token staging 測試後，才考慮受控開啟寫入；仍不得直接部署正式環境。

## 結論

Phase 06A 已把公開排行榜／公告的本機 Workers + D1 基礎、平台 JWT 邊界、歷史資料分級與未驗證寫入拒絕落實為可執行程式與測試。遊戲玩法、平衡、計分公式、存檔格式、五槽限制、下載／匯入與 GAS 正式能力均未改動；正式寫入維持關閉，等待 Phase 06B 的可信事件驗證。
