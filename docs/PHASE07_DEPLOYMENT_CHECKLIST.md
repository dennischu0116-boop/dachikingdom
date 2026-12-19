# Phase 07 SPA／Workers／D1 部署前清單

本文件只記錄未來部署步驟。Phase 06C 沒有建立或部署 Cloudflare 資源，也沒有變更 Firebase 遠端設定。

## 1. 專案邊界

- 新 SPA 使用獨立 Cloudflare Pages 專案，候選網址為 `https://daqingkingdom.pages.dev`。
- 保留現有 `https://dachikingdom.pages.dev` 廣告網站與 GAS 正式入口；不得以新 SPA 覆蓋。
- Workers／D1 只承載全球排行榜與公告。Firebase Auth 與 Firestore 五槽存檔仍由官網 SPA 使用。
- CrazyGames 與官網帳號、存檔保持獨立；兩者只共用 Workers API 契約。

## 2. 建立前需由專案擁有者確認

- Cloudflare 帳號內的新 Pages 專案名稱、Workers route／custom domain 與 D1 database 名稱。
- Workers production origin，以及 Pages production／preview 的精確 CORS allowlist。
- Firebase production Project ID allowlist；不得加入測試、demo 或其他專案 ID。
- D1 `admins` 內第一位公告管理員的既有 Firebase identity。不得由前端自行授權。
- 歷史資料匯入批次、來源 digest、規則版本及抽樣核對結果。
- Cloudflare 與 Firebase 當期免費額度；正式數字應在部署當日依官方文件重新確認。

## 3. Workers／D1

1. 以新的 production D1 建立資源，不沿用本機 Miniflare 資料。
2. 將 `workers/wrangler.toml` 的 production placeholder 改為實際 database binding 與明確 allowlist；不要提交 token。
3. 按順序套用 `workers/migrations/0001_initial.sql` 至最新 migration。
4. 設定 `APP_ENV=production`、`API_VERSION=v1`、`RANKED_WRITES_ENABLED=false`、`MOCK_AUTH_ENABLED=false`。
5. 設定允許的 Firebase Project ID；正式環境禁止 `FIREBASE_JWKS_JSON` fixture 與 Mock token。
6. 建立管理員時先建立對應 `players`／`player_identities`，再由受控維運流程寫入 `admins`；保留稽核紀錄。
7. 先以 fixture／空資料驗證 health、capabilities、九項榜分頁、王朝詳情／頭像／歷史、公告公開讀取及管理員 CRUD。
8. 驗證 `rankedWrites=false` 與 `rankedVerification=false` 後才允許前端指向該 API。

## 4. Pages SPA

- Build command：`npm ci && npm run build:spa`
- Output directory：`dist`
- Node.js：22
- `VITE_GLOBAL_API_BASE_URL`：新 Workers API 的 HTTPS origin，不含尾端 `/`。
- Firebase Web config 由 Pages secret／environment variables 提供，不提交 `.env.*.local`。
- `VITE_FIREBASE_ENVIRONMENT=production`，並設定 production Project ID；preview 不得誤連正式 Firebase，應使用隔離測試設定或停用 Firebase。
- Firebase Auth authorized domains 加入新 Pages production domain；preview domain 是否加入須另行評估，避免無界授權。

## 5. 發布前安全驗收

- CORS：production 與必要 preview origin 可用，未知 origin 無 `Access-Control-Allow-Origin`。
- JWT：issuer、audience、簽章、效期、provider 與 Firebase project namespace 全部驗證；匿名身分不能管理公告。
- 公告：一般玩家的 GET 可用；一般／匿名／Mock 身分的 POST、PUT、DELETE 均回 403；管理操作寫入 `admin_audit_log`。
- XSS：公告標題與內容以 React text node 呈現，不使用 `dangerouslySetInnerHTML`。
- 公開資料：王朝 detail 僅回傳 allowlist 欄位；不回傳 UID、email、token、完整存檔或內部驗證資料。
- 限流與錯誤：429／503／timeout 不觸發自動重試風暴，也不阻止遊戲、Firebase 存檔或下載備份。
- 排行：historical 與 verified 顯示清楚；fixture 不進 production；正式寫入 capability 仍為 false。

## 6. 歷史資料匯入（另行授權）

- 只透過 staged import 流程處理 GAS legacy、GAS dynasty、Firestore legacy、Firestore dynasty。
- 先離線轉換、去重、規則版本分組與來源 digest，再抽樣比對原始資料。
- 所有舊資料寫為 `verification_status=historical`；不得因來源曾在正式系統存在而升格為 verified。
- 正式匯入前備份 D1，記錄 import batch；匯入失敗不得部分發布。

## 7. 觀測、回復與免費額度

- 觀測 Workers request、CPU、D1 rows read/write、database size、429 與 5xx；日誌不得包含 token、UID、email、完整 URL query 或 request body。
- 前端不輪詢排行榜；公告最短五分鐘更新且 client 有一分鐘快取。
- D1／Workers 額度耗盡時關閉全球讀取並顯示降級訊息，遊戲與存檔保持可用。
- 回復方式：Pages 回退上一個 deployment；Workers 回退上一個已驗證 bundle；D1 migration 必須事前另備回復計畫，禁止直接刪除玩家資料。

## 8. Phase 07 最小 smoke test

- 桌面及手機開啟 SPA、開始遊戲、本機存檔、下載／匯入。
- Firebase Google 登入、登出、重新整理恢復與五槽存檔。
- 九項榜分頁、搜尋、空榜、王朝詳情、頭像、historical／verified 標示。
- 公告公開讀取；管理員新增、修改、排程、封存／刪除；一般玩家拒絕。
- 模擬 offline、timeout、429、503；確認不阻止正常遊玩。
- 確認 GAS 與 `dachikingdom.pages.dev` 未被路由或部署設定替換。

