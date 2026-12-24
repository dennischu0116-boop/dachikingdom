# 大清帝國 Workers API（Phase 06C，本機驗證）

此模組是官網 SPA 與未來 CrazyGames 共用的排行榜／公告後端。Phase 06C 已完成唯讀榜、王朝詳情／頭像／歷史及受 JWT／D1 管理員權限保護的公告 CRUD；仍僅使用本機 Wrangler + D1。設定中的遠端 ID 都是無效占位符，沒有建立或部署任何 Cloudflare 資源。

## 本機啟動

需求：Node.js 22、`npm ci`。不需要信用卡或 Cloudflare 登入。

```bash
npm run workers:migrate:local
npm run dev:workers
```

預設 Wrangler 網址為 `http://localhost:8787`。測試資料庫使用獨立指令：

```bash
npm run workers:migrate:test
```

Windows PowerShell、Windows 命令提示字元、macOS 與 Linux 均使用相同 npm 指令。所有 migration 指令都明確帶有 `--local`；Phase 06A 禁止移除此參數或執行 `wrangler deploy`。

## 驗證

```bash
npm run typecheck:workers
npm run test:workers
npm run test:workers:performance
npm run verify:workers
```

`test:workers` 會建立暫時 Miniflare D1，套用 `migrations/0001_initial.sql`，測試 API、JWT、平台隔離、分頁、冪等與拒絕未驗證寫入。`test:workers:performance` 使用 100／1,000／10,000 個虛構王朝，結果寫入 `performance-results.json`。

## 公開 API

- `GET /api/v1/health`
- `GET /api/v1/capabilities`
- `GET /api/v1/leaderboards?mode=&metric=&rulesVersion=&limit=&cursor=&search=`
- `GET /api/v1/leaderboards/me?rulesVersion=`（需要 Firebase 或 CrazyGames 身分）
- `GET /api/v1/dynasties/:id`
- `GET /api/v1/dynasties/:id/avatar`
- `GET /api/v1/dynasties/:id/history`
- `GET /api/v1/announcements`

公告管理（須通過 JWT，且 D1 `admins` 已啟用）：

- `GET /api/v1/admin/announcements/capability`
- `GET /api/v1/admin/announcements`
- `POST /api/v1/admin/announcements`
- `PUT /api/v1/admin/announcements/:id`
- `DELETE /api/v1/admin/announcements/:id`

回傳統一採 `{ ok, data, meta }`；錯誤採 `{ ok:false, error:{code,message}, meta }`。`meta` 固定含 `apiVersion`、`requestId`、`generatedAt`，分頁時另含 `nextCursor`。

以下排行路由只保留契約，Phase 06C 仍預設拒絕：

- `POST /api/v1/dynasties`
- `POST /api/v1/ranked-attempts`
- `POST /api/v1/ranked-attempts/complete`
- `POST /api/v1/leaderboards/submit`

## 身分與安全界線

- Firebase：`Authorization: Bearer <Firebase ID Token>`。伺服器驗證 RS256、`kid`、Google JWKS、issuer、audience、subject、`exp`、`iat` 與 `auth_time`，不接受前端 UID，也不使用服務帳戶私鑰。
- CrazyGames 正式介面：`Authorization: CrazyGames <user token>`。依官方 IN_GAME_AUTH 文件使用 JWKS、RS256、`kid`、`userId`、`gameId` 與期限。沒有正式 Game ID 時回傳 `CRAZYGAMES_AUTH_NOT_CONFIGURED`。
- CrazyGames fixture：只在 `APP_ENV=test` 且 `MOCK_AUTH_ENABLED=true` 時接受 HMAC fixture；密鑰由測試程序注入，未提交。production 一律拒絕。
- `player_identities` 以 `(platform, platform_subject)` 唯一識別，Firebase 與 CrazyGames 不自動連結。
- CORS 使用明確來源清單；請求上限 64 KiB；日誌不記 token、UID、IP、請求內容或個資。
- 公開 GET 使用 isolate 內固定窗口限流，避免每次讀取都消耗 D1 寫入額度。可信寫入啟用後，使用 D1 `rate_limit_buckets` 與 `idempotency_requests`。

## 排行榜查詢

排行榜只讀取 `limit + 1`（上限 50），依 `(mode, metric, rules_version, rank_position, dynasty_id)` 索引做 keyset pagination。搜尋使用 `dynasty_search_terms(term, dynasty_id)` 的前綴範圍，不下載完整排行榜、不在前端排序。`rank_position` 由未來可信驗證／重排工作建立；Phase 06A 不接受玩家寫入。

排序契約保持現有 GAS 規則：`UNITY` 越小越好；其他項目越大越好；`FOREIGN` 同分再比關卡數；之後依達成時間、王朝 ID。計分公式仍由既有遊戲碼決定，本模組沒有改動。

## 降級

若 D1、Workers 或免費額度不可用，API 回傳穩定的 `DATABASE_UNAVAILABLE` 或 `SERVICE_CAPACITY_EXCEEDED`，前端應顯示排行榜／公告暫時無法讀取，但不可阻止離線遊玩、本機自動存檔、五槽 Firebase 存檔、TXT 下載或匯入存檔。
