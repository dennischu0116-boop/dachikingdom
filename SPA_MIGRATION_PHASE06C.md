# 大清帝國 SPA 遷移 Phase 06C 報告

## 1. 分支與同步基準

- Repository：`dennischu0116-boop/dachikingdom`
- 開發分支：`migration/spa`
- 開始前 `main`：`2f67eafc88d9860e7febd18bc1ff999522112cc3`
- 開始前 `migration/spa`：`db62dad9cc80f28a1ebf6d303bab52b2def3ad53`
- 開始前相對 `main`：領先 30、落後 0；工作樹乾淨。
- Phase 06C 程式實作提交：`3947aca`（完整 SHA 可由 `git rev-parse 3947aca` 取得）。
- 結束前同步：`main` 於本階段期間前進至 `7141b2aa5445e9728182ced74dc2773464c3d4f2`；以 merge commit `ecc1fc0` 納入 Pages 雲端覆蓋第 9 參數修正與對應測試。
- 最終交付 SHA：本報告提交並推送後以遠端 `migration/spa` HEAD 為準；精確不可自我嵌入的 commit SHA 同時記錄於交付訊息及 GitHub Actions run。
- 遊戲版本：`v1.7.8`；排行規則版本：`dynasty-v1`。

開始時重新 fetch，`main` 沒有新提交。結束前再次 fetch 發現兩個 Pages 雲端覆蓋修正提交；因其屬存檔安全／重試修正，依階段性同步政策安全合併。沒有重新處理廣告分支、502／503 或改動廣告版位。舊 SPA01、GAS 正式入口、`dachikingdom.pages.dev` 廣告網站均未修改或部署。

## 2. 完成內容

### 2.1 SPA Global API Bridge

新增 `src/global-api/client.ts`，並由 `scripts/generate-game.mjs` 在 Firebase Bridge 後安裝。Web Adapter 現在分工如下：

- Firebase Bridge：Firebase Auth、Firestore 五槽存檔及既有本機／Emulator 能力。
- Global API Bridge：Workers/D1 王朝排行榜、王朝詳情、頭像、歷史紀錄、公開公告及公告管理。
- 排行提交：仍由 `ClientPlatform.html` 固定拒絕，`rankedWrites=false`、`rankedVerification=false`。

Global API client 具備：

- `VITE_GLOBAL_API_BASE_URL` 明確設定；production 只接受無帳密、無 query/hash/path 的 HTTPS origin，本機開發只額外允許 localhost HTTP。
- 8 秒預設逾時與 `AbortController`。
- 唯讀榜 30 秒、公告 60 秒、頭像 5 分鐘的記憶體快取；管理寫入後清除快取。
- 429、503、timeout、offline 與未設定 API 的繁體中文降級訊息。
- 不自動重試，避免重試風暴；玩家可自行按「重新整理」。
- 公告管理自 Firebase SDK 即時取得 ID Token；不信任 AppState 的 UID/session placeholder。
- 管理寫入帶隨機 idempotency header，供後端／Phase 07 追蹤；目前公告 CRUD 本身使用 server ID、唯一鍵及 D1 batch。

`ClientPlatform.html` 的共用契約新增 `leaderboard.getDynastyDetails`。GAS Adapter 保持原 GAS transport；Web Adapter 使用 Global API；CrazyGames Mock 在設定全域 API 時可共用相同唯讀契約，未設定時維持隔離 fixture／offline 降級。

### 2.2 全球排行榜前端

沿用既有「天下王朝排行榜」UI，未重製遊戲介面。`AppState.html`／`AppModals.html` 新增：

- 九項榜：`UNITY`、`TREASURY`、`MINISTER`、`CHILD`、`REIGN`、`FOREIGN`、`ENDLESS`、`MERIT`、`CHALLENGE`。
- 一般／挑戰模式、`dynasty-v1`、既有難度與計分顯示。
- D1 keyset cursor 分頁，每頁 20 筆及「載入下一頁」。
- 王朝／皇帝搜尋。
- 點選後延遲載入王朝公開詳情、九項歷史紀錄及自訂頭像。
- 每筆明確標示「歷史」或「已驗證」；historical 不會被前端升格。
- 官網明確提示「目前僅開放查詢，提交與可信驗證尚未開放」。
- 空榜、載入中、舊快取、連線失敗與手動重試狀態。
- 手機版維持單欄內容、可捲動 modal 與最小 44px 的分頁按鈕；既有桌面表格保留。

Workers `readLeaderboard()` 繼續使用 `(mode, metric, rules_version, sort_primary, sort_secondary, achieved_at, dynasty_id)` 索引與有界 `limit+1` 查詢，不下載全榜到前端排序。回傳新增安全的 `source` 與既有 `verificationStatus`。

### 2.3 王朝詳情、頭像及歷史

- `GET /api/v1/dynasties/:id`：增加 `source`、建立／更新時間；`publicDetail` 改用欄位 allowlist，不回傳 owner identity、UID、email、完整存檔或可信事件內部資料。
- `GET /api/v1/dynasties/:id/avatar`：維持 mime、base64 data、content hash 契約，前端延遲讀取。
- `GET /api/v1/dynasties/:id/history`：有界回傳最多 100 筆 metric、score、tie、達成時間、來源、規則版本與 historical／verified；不公開 `detail_json`。

### 2.4 全球公告與管理員 CRUD

新增 `workers/src/announcements.ts` 與端點：

| 方法 | 路徑 | 權限 |
| --- | --- | --- |
| GET | `/api/v1/announcements` | 公開；只回傳發布中且在排程範圍內的公告 |
| GET | `/api/v1/admin/announcements/capability` | 有效 JWT；回傳是否為管理員 |
| GET | `/api/v1/admin/announcements` | `announcement_admin`／`security_admin` |
| POST | `/api/v1/admin/announcements` | 管理員 |
| PUT | `/api/v1/admin/announcements/:id` | 管理員 |
| DELETE | `/api/v1/admin/announcements/:id` | 管理員 |

安全界線：

- Firebase JWT 仍驗證 RS256、JWKS、issuer、audience、subject、效期、provider 與 Project ID namespace。
- 公告權限由 `(platform, identity_namespace, platform_subject)` 找到 D1 identity，再查 `admins.enabled` 與 role；不信任前端 email、UID 或 `allowed` flag。
- Anonymous Firebase、CrazyGames fixture、未登錄玩家與一般玩家不能管理公告。
- 標題 100 字、內容 1,500 字、狀態白名單、排程時間型別／先後驗證；未知欄位不寫入。
- 寫入採 D1 batch 同步寫公告及 `admin_audit_log`，日誌只含 action、target、status、pinned 等有界欄位。
- 管理寫入以 actor hash 做 D1 30 次／分鐘限流；公開 GET 使用既有有界 isolate limiter。
- React 以 text node 顯示公告，沒有 `dangerouslySetInnerHTML`；fixture 的 `<script>` 字串只會當純文字。
- 公開公告回應 `public, max-age=60, stale-if-error=300`；排行榜為 30 秒，降低 D1 reads。

`announcementAdminWrites` capability 已代表 API 實作完成；是否有人具備權限仍由 D1 `admins` 決定。此階段沒有建立遠端管理員、沒有部署資料庫。

## 3. 歷史資料遷移準備

`workers/src/history.ts` 新增 fixture/staging converter，覆蓋：

- `gas_legacy`
- `gas_dynasty`
- `firestore_legacy`
- `firestore_dynasty`

轉換會驗證來源、來源紀錄 ID、王朝 key、規則版本、metric、分數與達成時間，再交給既有 `mergeHistoricalPeaks()` 去重。`UNITY` 取較小年份、其他榜取較大峰值、`FOREIGN` 才使用第二 tie value，最後依達成時間及來源穩定判定。所有輸出固定 `verificationStatus='historical'`。

自動測試只用虛構 fixture 驗證四來源轉換、跨來源重複、峰值合併與規則版本隔離；沒有讀取、下載或搬移 GAS／Firestore 正式玩家資料。

## 4. 安全與故障降級結果

| 項目 | 結果 |
| --- | --- |
| 排行正式寫入 | `rankedWrites=false`、`rankedVerification=false`，POST 仍回 `UNVERIFIED_RANK_SUBMISSION_BLOCKED` |
| 身分偽造 | JWT 簽章／issuer／audience／project namespace 回歸通過 |
| 公告越權 | 未登入 401；一般、Anonymous、Mock 皆無管理權；管理員 CRUD 通過 |
| 公開資料 | detail allowlist；history 不回傳內部 detail；日誌不含 token／UID／body／完整 URL query |
| CORS | 精確 origin allowlist；未知 origin 無 allow-origin |
| XSS | 公告只以 React text node 顯示；無 HTML 注入 API |
| 請求大小 | 不只信任 `Content-Length`，串流本文超過 64 KiB 亦回 413 |
| 429／503／timeout | client 每次只送一次，不自動重試；錯誤不影響遊戲、Firebase／本機存檔、下載／匯入 |
| API 未設定 | Web Adapter 的全球功能顯示明確錯誤；Auth、存檔與離線遊玩維持可用 |
| Firestore 排行直寫 | Emulator Rules 仍拒絕，未部署遠端 Rules |
| Mock 隔離 | production 禁止 fixture JWKS／Mock token；CrazyGames Mock 不具 verified 資格 |

已知限制：公告 POST 若使用者在「伺服器已寫入但回應遺失」後手動再次按新增，可能建立第二筆公告；client 不會自動重試。Phase 07 若要跨網路 exactly-once，可把既有 `idempotency_requests` response replay 完整接入公告 POST，不能以放寬權限處理。

## 5. 效能與免費營運

本機 Miniflare 虛構資料實測（不是遠端 Cloudflare telemetry）：

| 王朝數 | median | p95 | payload 欄位估計 | 單次索引頁 |
| ---: | ---: | ---: | ---: | --- |
| 100 | 17.655 ms | 24.162 ms | 11,092 bytes | 最多 21 entry + 21 PK lookup |
| 1,000 | 16.454 ms | 22.323 ms | 111,893 bytes | 同上 |
| 10,000 | 17.672 ms | 23.742 ms | 1,128,894 bytes | 同上 |

數值來自 `workers/performance-results.json`。網路、edge CPU、SQLite page/index overhead、實際 D1 billed rows 與當期官方免費額度均未實測，不應把上述數字當成正式 SLA 或帳單。

降級政策：Workers/D1／免費額度不可用時只停全球榜與公告；遊戲核心、本機自動存檔、Firebase 五槽存檔、TXT 下載及匯入不依賴該 API。前端不輪詢排行榜；公告僅在啟動、重新聚焦及五分鐘可見狀態下更新，另有一分鐘 client cache。

## 6. 測試結果

| 驗證 | 結果 |
| --- | --- |
| `npm run verify:production` | 通過；GAS bundle 1,674,392 bytes。第一次執行發現舊驗證固定四參數，已改為接受同一介面的 cursor，不涉及玩法 |
| `npm run verify:spa` | 通過；case、平台 Adapter、TypeScript、Vite、素材與存檔相容 |
| `npm run test:platform` | 通過；GAS/Web/Offline/CrazyGames Mock，加上真實 Global API client request mapping、cache、429/503/timeout no-retry |
| `npm run verify:workers` | 通過；API、JWT、D1、公告權限、historical converter、trusted fail-closed、100/1,000/10,000 效能 |
| `npm run verify:all` | 通過；GAS production、SPA 與 Workers 集中回歸完整成功 |
| `npm run build:pages && npm run verify:pages` | 通過；既有 Pages/GAS proxy 與 AdSense guard 未受影響，未部署 |
| `npm run verify:emulator` | 通過；Rules、排行直寫拒絕、帳號隔離、SPA 啟動、登入、存檔、公告、離線及桌面／手機 |
| `npm run test:firebase:spark` | 通過；`daqingkingdom-spa-test` Anonymous fixture 建立後刪除、匿名存檔寫入拒絕、公開榜／公告讀取；未接觸 production |
| `git diff --check` | 通過（交付前最終重跑） |

GitHub Actions [run 50460816712](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50460816712) 對 `4721a50758c36d6c5c304b56bcd584579760a906` 全部通過：Linux `verify:all` 1m04s、Windows GAS／SPA／Workers 3m00s、Firebase Emulator 1m39s。

## 7. Phase 07 部署清單

完整清單見 `docs/PHASE07_DEPLOYMENT_CHECKLIST.md`。重點：

1. 建立獨立新 Pages 專案，候選 `daqingkingdom.pages.dev`；不得替換 `dachikingdom.pages.dev` 或 GAS。
2. 建立 production Workers／D1，套用 migrations，精確設定 CORS 與 Firebase Project allowlist。
3. Pages 設定 `VITE_GLOBAL_API_BASE_URL` 及 Firebase production Web config；secret 不入 Git。
4. 以受控維運流程建立第一位 D1 管理員，不提供前端自行升權機制。
5. historical import 需另行授權、備份、staging、digest、去重與抽樣；全部先標 historical。
6. 發布前實測 desktop/mobile、Google Auth、五槽存檔、九榜、公告 CRUD、429/503/offline 與 rollback。
7. 正式 telemetry 確認 Workers request/CPU、D1 reads/writes/storage 與免費額度後再決定 cache／retention；不得自行啟用付費。

## 8. 未完成事項與風險

- 未建立、部署或連線遠端 Workers/D1/Pages；因此沒有真實 edge latency、D1 billing telemetry 或 production CORS 實測。
- 沒有匯入正式歷史排行；production 榜部署初期可能為空，不能用 fixture 填充。
- 正式公告管理員尚未建立；Phase 07 必須先確認 production identity namespace，再由受控流程授權。
- CrazyGames 正式 Game ID/JWT/SDK 尚未設定；Mock 只驗證共用契約，不能視為正式平台驗收。
- 完整遊戲歷程防作弊仍是長期工作；未支援 trusted events 繼續 fail closed，不影響唯讀榜上線。
- 官方 SPA 的 Google AdSense、新網址審核、CrazyGames SDK 與廣告均屬後續階段，本階段未載入。
- 公告 exactly-once response replay 與 production D1 maintenance/retention job 尚待 Phase 07 依實際營運決定。

## 9. 範圍保證

本階段沒有修改玩法、平衡、機率、九項排行公式、存檔格式或五槽限制；沒有合併／修改 `main`、舊 SPA01、正式 GAS、現有廣告 Pages、Firebase 遠端 Rules 或正式玩家資料；沒有部署 Cloudflare、建立遠端 D1、啟用付費服務、廣告或正式 CrazyGames SDK。
