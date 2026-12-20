# 《大清帝國》SPA 遷移 Phase 07 最終部署查核報告

查核日期：2026-12-21（Asia/Taipei）  
Repository：`dennischu0116-boop/dachikingdom`  
查核分支：`migration/spa`  
查核性質：唯讀部署查核；本次未重新部署、未修改遠端設定、未接觸玩家資料。

## 0. 狀態標記與結論

- **通過**：有本次遠端唯讀結果、正式人工結果或同一部署 commit 的自動測試證據。
- **未通過**：已確認不符合目前驗收條件。
- **尚未查核**：缺少可重現證據、遠端唯讀權限或必要人工操作。
- **不適用**：目前架構或部署方式沒有該項目。

### 最終結論

| 項目 | 結果 | 說明 |
| --- | --- | --- |
| Phase 07 基礎設施部署 | **通過** | 新 SPA Pages、Workers API、D1 與 Firebase production 專案均已建立；公開端點正常。 |
| Phase 07 完整人工驗收 | **未通過** | 正式五槽完整流程、第二 Google 帳戶隔離、公告管理員 CRUD 與系統層斷網尚未完成。 |
| 正式站與最新 `main` 一致 | **未通過** | 正式 SPA 為 v1.7.8；最新 `main` 已到 v1.7.10，差兩個提交。 |
| 正式結束 Phase 07 | **未通過** | 應先同步／重新驗證 v1.7.9–v1.7.10，並完成剩餘人工驗收。 |
| 直接進入 Phase 08 | **未通過** | 架構已具備準備條件，但不建議跳過上述 Phase 07 關卡。 |

完整防作弊仍是長期項目，但依既定決策不作為 SPA 部署結案的必要條件。`rankedWrites=false`、`rankedVerification=false` 已安全維持。

## 1. GitHub 狀態

### 1.1 分支與工作樹

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| 最新 `origin/main` | **通過** | `15ff6a01ec02021784bcfa31450cbbf51ca3a6c8` |
| 最新 `origin/migration/spa` | **通過** | `cdeccb26f5b72af8949c55948ae47fdac53c2c22` |
| 本機分支／遠端一致 | **通過** | 本機 `migration/spa` 與 `origin/migration/spa` 相同，ahead/behind 為 `0/0`。 |
| 相對最新 `main` | **未通過** | `migration/spa` 領先 37、落後 2；共同基底為 `7141b2aa5445e9728182ced74dc2773464c3d4f2`。 |
| 工作樹 | **通過** | 查核開始時乾淨；沒有未提交或未推送的既有修改。 |

落後的兩個 `main` 提交：

1. `1c3f587`：v1.7.9 宮廷與邊疆危機平衡修正；涉及 `AppState.html`、`ClientCore.html`、`ClientCourt.html`、`ClientRules.html` 等正式玩法／存檔相關共用程式。
2. `15ff6a0`：v1.7.10 顯示與深色主題修正；涉及 UI、偏好與版本驗證。

本次依限制沒有合併或修改 `main`，也沒有把上述變更同步到 `migration/spa`。

### 1.2 GitHub Actions

| 查核項目 | 結果 | 證據 |
| --- | --- | --- |
| 最新 migration CI | **通過** | [GitHub Actions run 50655663078](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50655663078) |
| 對應 commit | **通過** | `cdeccb26f5b72af8949c55948ae47fdac53c2c22` |
| Linux | **通過** | `verify:all` 成功。 |
| Windows | **通過** | case、GAS、SPA、Workers 成功。 |
| Firebase Emulator | **通過** | Rules 與瀏覽器整合測試成功。 |

### 1.3 正式站部署版本

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| Pages deployment ID | **通過** | `436ec2ae-b369-4d83-b1ec-fda6a0c00da3` |
| Pages source | **通過** | `cdeccb2`，分支標記 `migration/spa`。 |
| 正式遊戲版本 | **通過** | 正式頁面桌面／手機實測皆顯示 v1.7.8。 |
| 最新 main 版本 | **未通過** | `main` 已為 v1.7.10，尚未出現在新 SPA 正式站。 |

本報告提交前的分支 SHA 為 `cdeccb26f5b72af8949c55948ae47fdac53c2c22`；本報告提交後的最終 SHA 以本檔所在提交及交付訊息為準，避免 Git commit 自我引用。

## 2. Cloudflare 部署

### 2.1 Pages

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| 正式網址 | **通過** | <https://daqingkingdom.pages.dev/>，HTTP 200。 |
| Pages 專案 | **通過** | `daqingkingdom`。 |
| 部署方式 | **通過** | Cloudflare Pages Direct Upload；Git Provider 顯示 `No`，不是 Worker Builds。 |
| Production branch metadata | **通過** | `migration/spa`。 |
| 正式 deployment URL | **通過** | <https://436ec2ae.daqingkingdom.pages.dev/> |
| 建置輸出 | **通過** | `dist`；部署前執行 `npm run build:spa` 與 `scripts/verify-build.mjs`。文件中的可重建指令為 `npm ci && npm run build:spa`。 |
| Pages dashboard build command | **不適用** | Direct Upload 不使用 Pages Git build command；未設定自動 Git 建置。 |
| Production 環境變數 | **通過** | 由 Git 忽略的 `.env.production.local` 在本機 build 時注入；檔案權限 `600`，`verify:phase07:env` 通過。 |
| Preview 隔離 | **通過** | 查核時沒有 Preview deployment；沒有 Preview 指向 production Firebase 的證據。日後新增 Preview 時仍須使用測試專案或停用 Firebase。 |
| 桌面啟動 smoke | **通過** | 正式網址可載入、雲端按鈕存在、無水平溢位。 |
| 390×844 手機 smoke | **通過** | 正式網址可載入、雲端按鈕存在、無水平溢位。 |

部署 bundle 可確認指向 `daqingkingdom-spa` 與正式 Workers origin。bundle 內的 `daqingkingdom-spa-test` 字串是 production guard 的「預期測試 Project ID」，不是目前連線目標；Emulator 已由 production env 驗證為停用。

### 2.2 Workers API

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| 正式網址 | **通過** | <https://daqingkingdom-api.dennischu0116.workers.dev/> |
| Worker 名稱 | **通過** | `daqingkingdom-api` |
| 生效版本 | **通過** | `e6e0885c-6b80-413f-a461-6f5c3e5fd20e`，100% 流量。 |
| Health | **通過** | `/api/v1/health` 回 200、`database=available`、`environment=production`。 |
| Capabilities | **通過** | 九項榜、公告、王朝詳情、頭像與 Firebase Auth 已啟用；CrazyGames 正式 Auth 未啟用。 |
| CORS | **通過** | 只允許 `https://daqingkingdom.pages.dev`；未知 Origin 不回 `Access-Control-Allow-Origin`。 |
| Production allowlist | **通過** | Firebase Project ID 只允許 `daqingkingdom-spa`。 |
| 測試功能隔離 | **通過** | `MOCK_AUTH_ENABLED=false`；production 沒有 fixture JWKS binding。 |
| 排行寫入 | **通過** | `RANKED_WRITES_ENABLED=false`；capability 的 `rankedWrites=false`、`rankedVerification=false`。 |

### 2.3 D1

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| 資料庫 | **通過** | `daqingkingdom-db` |
| Database ID | **通過** | `745b1ff3-4a2d-4015-8d5c-a8e0020fc3c4` |
| Worker binding | **通過** | `env.DB` 綁定上述資料庫。 |
| Region／複寫 | **通過** | APAC；read replication disabled。 |
| Migration | **通過** | `0001_initial.sql`、`0002_trusted_events.sql`、`0003_trusted_annual_core.sql`、`0004_trusted_resume_epochs.sql` 已套用；沒有待套用 migration。 |
| 正式資料 | **通過** | `players`、identity、dynasty、leaderboard、announcement、admin、audit、import batch／record 均為 0 筆。 |
| fixture／正式歷史排行 | **通過** | 未匯入。 |

### 2.4 舊入口與付費狀態

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| 舊 Pages | **通過** | <https://dachikingdom.pages.dev/> 仍回 HTTP 200，且仍為獨立 Git-connected Pages 專案。 |
| GAS 正式入口 | **尚未查核** | 本 repository／部署紀錄沒有可安全辨識的正式 `/exec` URL；同 commit 的 GAS build CI 通過，但本次未直接呼叫正式 GAS。 |
| Cloudflare 付費服務 | **尚未查核** | 設定未啟用付費專屬功能；本次沒有 Billing dashboard 唯讀證據，不能宣稱帳單為 0。 |

## 3. Firebase

### 3.1 專案與 Auth

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| Production Project ID | **通過** | `daqingkingdom-spa` |
| Test Project ID | **通過** | `daqingkingdom-spa-test` |
| Project 隔離 | **通過** | production Worker allowlist 只有 production；Emulator／test 設定分離。 |
| Google 登入 | **通過** | 使用者在正式 `daqingkingdom.pages.dev` 親自完成真實 Google 登入。 |
| 登出 | **尚未查核** | production 尚未回報實際登出結果；測試專案與 Emulator 已通過。 |
| 重新整理恢復登入 | **尚未查核** | production 尚未回報；測試專案與 Emulator 已通過。 |
| 匿名遊玩 | **通過** | 未登入即可載入正式 SPA；本機／離線玩法不強制登入。 |
| Anonymous Auth provider | **通過** | 使用者已在 production Console 啟用；本次沒有建立 production 匿名測試帳號。 |
| Authorized domain | **通過** | 使用者已加入 `daqingkingdom.pages.dev`，且真實 Google 登入成功可作為運作證據。 |
| Firebase 方案 | **通過** | 使用者確認 production 與 test 均維持 Spark；本次未啟用 Blaze。 |

Firebase CLI 在本環境沒有授權帳號，因此本次沒有重新下載 Auth 設定或讀取 Console 用量；所有無法以公開端點、local config 或使用者人工結果證明的項目均保留為「尚未查核」。

### 3.2 Firestore Rules、Indexes 與隔離

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| Rules repository version | **通過** | Google provider、owner UID、五槽文件 ID、slot identity 與 revision +1 皆有檢查。 |
| 排行直接寫入封鎖 | **通過** | `leaderboards`、`dynastyLeaderboards` 的 create/update/delete 固定拒絕；Emulator CI 通過。 |
| 跨帳號存檔隔離 | **通過** | Rules 綁定 `request.auth.uid == userId`；兩虛構帳號 Emulator 測試通過。 |
| Remote Rules 精確版本 | **尚未查核** | 使用者已手動發布，但本環境無 Firebase CLI 授權，無法回讀並與 Git 版本做精確 diff。 |
| Composite Index | **通過** | 使用者已在 production Console 建立並確認 Enabled；repository 定義包含三個排行榜欄位。 |
| 第二個真實 Google 帳戶 | **尚未查核** | Phase 04 遺留事項。 |

Firestore Rules 紅隊式稽核摘要：

```json
{
  "score": 4,
  "summary": "所有權、Google provider、五槽、revision、slot identity 與排行寫入封鎖均正確；沒有自行升權路徑。主要剩餘風險是玩家自己的 save document 未採完整欄位 allowlist、型別與字串/陣列容量驗證。",
  "findings": [
    {
      "check": "Storage Abuse / Type Safety",
      "severity": "minor",
      "issue": "save create/update 可攜帶未列入 schema 的額外欄位，Rules 未逐欄限制型別與容量；影響主要限於該玩家自己的文件及 Spark 配額。",
      "recommendation": "後續另案加入 hasOnly、必要欄位型別與合理容量上限，並保持舊存檔相容。"
    }
  ]
}
```

本次只記錄風險，沒有修改或放寬 Rules。

### 3.3 存檔與離線

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| 五槽新增／讀取／覆蓋／改名／刪除 | **尚未查核** | production 尚未完成整套人工流程；Spark test 與 Emulator 已通過。 |
| revision 衝突保護 | **通過** | Rules 與 Emulator／test project 實測已通過；production 尚未人工製造衝突。 |
| 本機自動存檔 | **通過** | CI／Emulator 瀏覽器測試通過。 |
| TXT 下載／Base64、URL-safe、JSON 匯入 | **通過** | 既有回歸測試通過，格式未變更。 |
| 舊存檔匯入 | **通過** | Emulator 瀏覽器回歸可匯入並繼續遊玩。 |
| 離線復原 | **通過** | Emulator 中斷 Firestore 時本機進度保留，恢復後可續用。 |
| production 系統層斷網 | **尚未查核** | Phase 04 遺留事項。 |

### 3.4 Phase 04 三項遺留人工驗收

| 項目 | 結果 |
| --- | --- |
| 第二個真實 Google 帳戶隔離 | **尚未查核** |
| 真實公告管理員 CRUD | **尚未查核** |
| 真實系統層斷網／恢復 | **尚未查核** |

## 4. 排行榜與公告

### 4.1 全球排行榜

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| 九項 API | **通過** | capabilities 列出 `UNITY`、`TREASURY`、`MINISTER`、`CHILD`、`REIGN`、`FOREIGN`、`ENDLESS`、`MERIT`、`CHALLENGE`。 |
| 正式讀取 | **通過** | 正確的 `standard + UNITY + dynasty-v1` 查詢回 200 空陣列。 |
| 分頁／搜尋 | **通過** | Workers 契約與 CI 測試通過；正式資料為空，無法以 production records 驗證多頁結果。 |
| 王朝詳情／頭像／歷史 | **通過** | API 契約、公開欄位 allowlist、延遲頭像與 history 上限測試通過；正式資料為空。 |
| historical／verified | **通過** | D1 schema、API 與前端標示明確區分；歷史轉換固定為 historical。 |
| 正式歷史資料匯入 | **通過** | 明確未匯入；`import_batches`、`import_records`、dynasty 與 leaderboard 均為 0。 |
| `rankedWrites` | **通過** | `false` |
| `rankedVerification` | **通過** | `false` |

### 4.2 公告與管理員

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| 公開公告讀取 | **通過** | production API 回 200 空清單。 |
| 管理 API 契約 | **通過** | capability 與 Workers tests 覆蓋新增、修改、刪除、權限及冪等。 |
| production 管理員 | **未通過** | `admins` 為 0 筆，尚未授權第一位管理員。 |
| production 管理員 CRUD | **尚未查核** | 無管理員，因此未進行真實新增／修改／刪除。 |
| 一般玩家／匿名升權 | **通過** | 權限由 server-side D1 identity + admins 決定；前端無自行授權入口，Emulator／Workers 測試拒絕。 |

### 4.3 API 故障降級

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| timeout／429／503 | **通過** | Global API client 不自動重試；顯示可恢復錯誤，測試通過。 |
| API 失敗時遊戲可玩 | **通過** | 遊戲核心、本機存檔、下載／匯入及 Firebase 存檔不依賴排行榜／公告 API。 |
| production 真實 429／503 注入 | **尚未查核** | 本次沒有修改正式 route 或注入故障。 |

## 5. 安全性與營運成本

### 5.1 安全

| 查核項目 | 結果 | 實際狀態 |
| --- | --- | --- |
| Firebase JWT | **通過** | RS256、JWKS、issuer、audience、subject、效期、provider 與 Project namespace 測試通過。 |
| JWKS／Mock production 隔離 | **通過** | production `MOCK_AUTH_ENABLED=false`，無 fixture JWKS binding。 |
| CORS | **通過** | 正式 origin 精確允許；惡意 origin 無 allow-origin。 |
| D1 管理權限 | **通過** | 管理員由 D1 server-side identity 決定；目前 0 位管理員。 |
| 公開資料保護 | **通過** | 王朝 detail/history 使用 allowlist，不公開 UID、email、token、完整存檔或可信事件內部資料。 |
| 私密資訊入 Git | **通過** | secret pattern 掃描沒有命中；`.env.production.local` 未被追蹤且權限 `600`。 |
| 測試專案誤連 production | **通過** | production env 驗證通過；Worker 只允許 production Firebase Project ID。 |
| 請求本文／日誌 | **通過** | 64 KiB 有界讀取；結構化日誌不記 token、UID、完整 URL 或 body，測試通過。 |

### 5.2 實際 Cloudflare 用量

查核時 D1 `info` 回傳的最近 24 小時實際資料：

| 指標 | 實際值 | 狀態 |
| --- | ---: | --- |
| Database size | 393,216 bytes | **通過** |
| Read queries (24h) | 18 | **通過** |
| Write queries (24h) | 62 | **通過** |
| Rows read (24h) | 187 | **通過** |
| Rows written (24h) | 131 | **通過** |
| Workers requests | 無可用 CLI telemetry | **尚未查核** |
| Workers CPU | 無可用 CLI telemetry | **尚未查核** |
| Workers 429／5xx 統計 | 無可用 CLI telemetry | **尚未查核** |

D1 的寫入主要包含 schema migration 與平台內部記錄；正式業務資料表目前仍為 0 筆。本次只執行 aggregate/count 唯讀查詢，沒有資料變更。

### 5.3 Firebase 用量與費用

| 查核項目 | 結果 | 說明 |
| --- | --- | --- |
| Firestore reads／writes | **尚未查核** | 本環境無 Firebase Console／CLI telemetry 權限。 |
| Firestore storage | **尚未查核** | 同上。 |
| Auth active users／操作量 | **尚未查核** | 只確認一個真實 Google 登入成功，不推算 MAU。 |
| Firebase 實際費用 | **通過** | 使用者確認為 Spark；沒有 Blaze 設定。帳務圖表未由本次回讀。 |
| Cloudflare 實際費用 | **尚未查核** | 沒有 Billing dashboard 證據；不能只依低用量推測帳單。 |

## 6. 遊戲相容性

本節重用 commit `cdeccb26` 的 CI、Phase 04 真實 Spark 測試、Emulator 瀏覽器測試，以及本次正式站唯讀 smoke test。

| 功能 | 結果 | 證據範圍 |
| --- | --- | --- |
| 桌面／手機啟動 | **通過** | 正式站實測載入、雲端按鈕存在、無水平溢位。 |
| 核心玩法 | **通過** | `verify:production`、SPA 與 Emulator CI。 |
| 登入 | **通過** | production 真實 Google 登入由使用者完成。 |
| 登出／恢復 | **尚未查核** | production 尚未回報；test／Emulator 通過。 |
| 雲端五槽 | **尚未查核** | production 完整 CRUD 尚未人工驗收；test／Emulator 通過。 |
| 年度結算 | **通過** | GAS／SPA 共用規則及差分測試通過。 |
| 戰爭、失城收復、遠征 | **通過** | production verification、battle ledger、expedition 測試通過。 |
| 皇室、人物、宮廷 | **通過** | shared rules／person rules 與 Workers 回歸通過。 |
| 科技、國策、物品、皇家寶庫 | **通過** | shared policy rules 與 production tests 通過。 |
| 舊存檔匯入 | **通過** | Emulator 瀏覽器與存檔相容回歸通過。 |
| 離線遊玩 | **通過** | 未登入正式站可載入；Emulator 斷線回歸通過。 |
| v1.7.9–v1.7.10 最新正式內容 | **未通過** | 正式 SPA 尚未同步／部署。 |

## 7. 後續階段準備

### 7.1 Phase 08：CrazyGames

**結論：未通過直接進入條件，但架構已準備大部分基礎。**

已具備：

- 共用 Platform contract 與 CrazyGames Mock。
- 官網／CrazyGames 身分與存檔分離設計。
- 共用 Workers/D1 唯讀排行榜與公告契約。
- CrazyGames 正式 Auth、SDK、Game ID 尚保持 fail closed。

進入前最小前置：

1. 決定並安全同步 v1.7.9–v1.7.10 至 `migration/spa`，完成新 commit CI 與 SPA 重新部署。
2. 完成 production 登出／登入恢復與五槽 CRUD／衝突人工驗收。
3. 完成第二 Google 帳戶隔離、管理員公告 CRUD、系統層斷網三項遺留驗收，或由使用者書面接受其延期風險。

### 7.2 Phase 09：廣告

**結論：尚未具備。** 新 SPA 網址尚未進行獨立 AdSense 審核；CrazyGames 正式 SDK／廣告契約也尚未整合。既有 `dachikingdom.pages.dev` 廣告站不受影響。

### 7.3 Phase 10：正式發布與單一主分支

**結論：尚未具備。** `migration/spa` 尚未與最新 `main` 對齊，仍未授權合併；正式排行榜寫入與可信驗證保持關閉。排行榜完整防作弊可繼續列為長期工作，不阻止唯讀榜與一般遊玩，但不得把未驗證成績標為 verified。

## 8. 必須由使用者手動操作的事項

1. 在 production SPA 驗證登出與重新整理後登入恢復。
2. 使用明確的測試王朝完成五槽新增、讀取、覆蓋、重新命名、刪除與版本衝突；不要操作需要保留的正式存檔。
3. 使用第二個真實 Google 帳戶驗證互相看不到對方槽位。
4. 經明確授權後，以受控 SQL 授予第一位公告管理員，再驗證新增、修改、刪除與一般玩家拒絕；目前 production `admins=0`。
5. 在瀏覽器／作業系統實際斷網，確認本機存檔、下載與恢復流程。
6. 在 Cloudflare Dashboard 讀取 Workers requests、CPU、429、5xx 與帳務；在 Firebase Console 讀取 Firestore/Auth 用量與儲存空間。
7. 提供或親自驗證 GAS 正式 `/exec` URL，因 repository 沒有可安全辨識的正式部署 URL。

## 9. 已知問題與建議

| 問題 | 影響 | 建議 |
| --- | --- | --- |
| 正式站停在 v1.7.8 | 缺少 main 的 v1.7.9 平衡修正與 v1.7.10 顯示修正 | 下一個經確認的部署作業先同步、回歸、再部署；本次不處理。 |
| Pages 為 Direct Upload | 沒有 Git push 自動建置，部署可重現性依賴操作手冊 | Phase 08 前決定維持受控 Wrangler deploy 或另設最小權限 CI。 |
| production admin 為 0 | 公告可讀但無法在正式環境管理 | 完成受控 grant 與 CRUD／撤權測試。 |
| Firebase remote Rules 無法回讀比對 | 無法證明遠端精確等同 Git | 下次取得 Firebase CLI 唯讀授權後做 rules/indexes metadata 核對，不要重新部署。 |
| Firestore save schema 非完整 allowlist | 玩家可在自己的 save document 帶額外欄位，可能增加配額／資料品質風險 | 另案設計相容的型別與容量限制；不在本次變更。 |
| Workers／Firebase telemetry 不完整 | 無法形成正式 SLA 或完整成本報告 | 由 Dashboard 匯出實際 24h／7d 數據後補報告。 |
| 完整可信遊戲歷程未完成 | 正式排行不能安全開放寫入 | 繼續保持 `rankedWrites=false`、`rankedVerification=false`。 |

## 10. 範圍與停止點

- 本次沒有修改玩法、平衡、機率、排行公式、存檔格式或五槽限制。
- 沒有重新部署 Pages、Workers、D1、Firebase、GAS 或舊廣告網站。
- 沒有修改遠端設定、建立管理員、匯入資料或接觸正式玩家內容。
- 沒有啟用付費服務、廣告、正式 CrazyGames SDK 或排行寫入。
- 沒有修改或合併 `main`，也沒有開始 Phase 08。

查核至此停止，等待使用者決定是否先完成 Phase 07 修正／人工驗收，或明確接受剩餘風險後安排下一階段。
