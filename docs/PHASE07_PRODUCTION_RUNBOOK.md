# Phase 07 正式環境操作手冊

本手冊只適用於新 SPA。不得覆蓋 `dachikingdom.pages.dev`、GAS 正式入口或舊 SPA01。所有遠端命令必須在專案擁有者逐項確認後執行。

## 1. 固定邊界

- Pages 候選名稱：`daqingkingdom`，候選網址：`https://daqingkingdom.pages.dev`。
- Worker 候選名稱：`daqingkingdom-api`。
- D1 候選名稱：`daqingkingdom-db`。
- Firebase production Project ID：`daqingkingdom-spa`。
- Firebase test Project ID：`daqingkingdom-spa-test`，不可加入 production Worker allowlist。
- `rankedWrites=false`、`rankedVerification=false`；正式 D1 不寫 fixture 或歷史玩家資料。

## 2. 登入與名稱查核（唯讀）

```bash
npx wrangler login
npx wrangler whoami
npx wrangler pages project list
npx wrangler deployments list --name daqingkingdom-api
npx wrangler d1 list --json
npx firebase login
npx firebase projects:list
```

確認 `daqingkingdom`、`daqingkingdom-api`、`daqingkingdom-db`、`daqingkingdom-spa` 未被其他用途占用。登入本身不等於允許建立資源；建立前仍須確認帳號、免費方案及精確名稱。

## 3. Firebase Spark production

1. Firebase Console 建立 `daqingkingdom-spa`，確認方案為 Spark，不綁定帳單帳戶。
2. 建立 Web App，啟用 Google 與 Anonymous Auth，Firestore 選擇合適區域後不可任意變更。
3. Authentication → Settings → Authorized domains 加入 `daqingkingdom.pages.dev`；不要加入無界 preview domain。
4. 將 Web config 只填入本機 `.env.production.local` 及 Cloudflare Pages production variables，不提交 Git。
5. 本機先執行 `npm run verify:phase07:env`。
6. 經再次確認後，只向 production project 部署：

```bash
npx firebase deploy --project daqingkingdom-spa --only firestore:rules,firestore:indexes
```

部署後以一般、匿名與兩個不同 Google 測試帳號驗證五槽存檔隔離。不得讀取或修改既有正式玩家資料。

## 4. D1 與 Worker

經再次確認後依序建立並記錄實際 ID：

```bash
npx wrangler d1 create daqingkingdom-db
npx wrangler d1 migrations apply daqingkingdom-db --remote --env production --config workers/wrangler.toml
npx wrangler deploy --env production --config workers/wrangler.toml
```

建立 D1 後把回傳的非機密 database ID 寫入 `workers/wrangler.toml`，再執行 migration。Worker production 必須只允許：

- Origin：`https://daqingkingdom.pages.dev`
- Firebase Project ID：`daqingkingdom-spa`
- `APP_ENV=production`
- `RANKED_WRITES_ENABLED=false`
- `MOCK_AUTH_ENABLED=false`

部署後先驗證 `/api/v1/health`、`/capabilities`、空排行榜與空公告。禁止把 fixture 寫入 production D1。

## 5. 第一位公告管理員

1. 管理員先在 production SPA 使用 Google 登入；由 Firebase Console Authentication 使用者列表取得該帳號 UID，不在聊天、報告或 Git 中記錄。
2. 在本機環境變數填入 UID 與固定 project ID，產生暫存 SQL：

```bash
PHASE07_FIREBASE_PROJECT_ID=daqingkingdom-spa PHASE07_FIREBASE_UID='本機填入' \
  node scripts/phase07-admin-sql.mjs grant > /tmp/phase07-admin.sql
npx wrangler d1 execute daqingkingdom-db --remote --env production \
  --config workers/wrangler.toml --file /tmp/phase07-admin.sql
```

此操作會建立或綁定該 Firebase identity、授予 `announcement_admin`，並寫入 `admin_audit_log`。SQL 可安全重跑；固定授權／撤銷稽核 ID 會避免網路中斷後產生重複稽核。一般玩家、Anonymous 與 Mock 仍無權限。撤銷時把 `grant` 改為 `revoke`，重新產生 SQL 後執行。操作完成應刪除暫存 SQL。

## 6. Pages

Cloudflare Pages 設定：

- Project：`daqingkingdom`
- Production branch：`migration/spa`（Phase 07 驗收期間；未授權不得改成 `main`）
- Build command：`npm ci && npm run build:spa`
- Output：`dist`
- Node.js：22

Production variables 依 `.env.production.example` 填寫，`VITE_GLOBAL_API_BASE_URL` 使用已確認 Worker HTTPS origin。Preview 環境不得連 production Firebase；保持 Firebase disabled 或另用 `daqingkingdom-spa-test`。

## 7. 驗收、觀測與回復

- 桌面及手機：啟動、一般／挑戰模式、年度結算、本機存檔、下載／匯入。
- Firebase：Google 登入／登出／重新整理恢復、Anonymous、五槽新增／讀取／覆蓋／改名／刪除、版本衝突與雙帳號隔離。
- Worker：九項唯讀榜、空資料、分頁、搜尋、公告讀取、一般玩家拒絕、管理員 CRUD、公告 POST 斷線重送不重複。
- 降級：offline、timeout、429、503 不影響遊戲、本機存檔、下載／匯入。
- 觀測：Workers request/CPU、D1 rows read/write/storage、5xx/429；不得記錄 token、UID、email、request body 或完整 query。
- 回復：Pages 回退上一 deployment；Worker 回退上一已驗證 version；D1 migration 必須先做 forward-fix／備份評估，不直接刪除資料。
- Firebase Rules 回復只使用已提交且測試通過的前一版，明確指定 `--project daqingkingdom-spa`。

真實延遲與免費額度消耗只能在部署後以 Cloudflare/Firebase 儀表板量測；本機 Miniflare 數據不得當作正式數據。
