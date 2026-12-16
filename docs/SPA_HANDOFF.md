# SPA 交接：legacy-gas-v1.7.3 → GAS／Pages 整合

本文件以 `git diff legacy-gas-v1.7.3..7b536fd` 與該範圍的提交紀錄為準。`feature/sponsor-ads` 已整合至 `main`；Pages GAS 重新導向修正為 `7b536fd`，涉及 `functions/api/game.js` 及 `scripts/verify-pages.mjs`。交接時請以 `main` 的最新提交重新執行 diff，避免漏掉後續修正。不要用本文件覆蓋 Firebase SPA 的現有實作。

## 共用遊戲功能與修正

| 範圍 | 主要檔案 | 來源提交 | SPA 處理 |
| --- | --- | --- | --- |
| 10 關經典存檔可繼續玩，公開王朝榜封存經典成績 | `CodeDynastyLeaderboard.js`, `ClientDynastyLeaderboard.html`, `AppModals.html`, `ClientShell.html` | `f84d256` | 延續榜單資格與舊紀錄保存；改用 Firebase 排行資料模型與查詢。 |
| 挑戰條件版面修正 | `ClientContent.html`, `ClientShell.html` | `8e06e4e`, `be5ea0c` | 視 SPA 現有啟動頁布局套用。 |
| 存檔管理、槽位對應、衝突比對、切換前備份、同步狀態、逾時重試 | `AppState.html`, `AppModals.html`, `ClientShell.html`, `CodeSave.js` | `e42724e`, `3f81d5b`, `a4781c6`, `b723974`, `028e84f`, `3cc42a2`, `5dc6089` | 保留玩家可理解的切換及衝突操作；將 GAS 五槽、修訂與鎖定流程映射到 Firebase 存檔，不直接複製伺服器程式碼。 |
| 戰鬥即時結算、固定抽選、背景排行核對及可重試紀錄 | `CodeBattleLedger.js`, `AppState.html`, `ClientCore.html`, `AppWarAndMain.html`, `AppExpedition.html`, `docs/battle-ledger-v1.7.6.md` | `e42724e`, `e617085`, `630aa9d`, `5dc6089` | 重用抽選與結算規則；背景憑據及排行核對需在 Firebase 交易或 Cloud Functions 重新設計。 |
| 政務滅亡提醒、失土收復目標及戰前損兵範圍 | `AppGovernment.html`, `ClientCourt.html`, `AppWarAndMain.html`, `ClientContent.html` | `300513a`, `71aec51` | 比對 SPA 現有同類互動後套用。 |
| 版本說明與玩法說明 | `ClientContent.html`, `ClientRules.html`, `ClientPreferences.html` | 上述共用提交 | 取玩家可見的規則與文案；不要覆蓋 SPA 專有說明。 |

這個 diff 亦包含 `AppExpedition.html`, `ClientExpedition.html`, `ClientDynastyLeaderboard.html`, `CodeDynastyLeaderboard.js` 的整合變更。請以逐檔 diff 核對戰鬥、遠征、存檔與排行榜的交界，避免把 GAS 傳輸邏輯當成遊戲規則。

## Firebase 架構需要調整

- `CodeSave.js` 的 GAS `doPost`、指令碼屬性、LockService、Google Sheets、OAuth 回跳與五槽 API，須改用 SPA 的 Firebase Auth、資料庫、安全規則及並行寫入機制；保留玩家資料及原王朝識別。
- `CodeBattleLedger.js` 的背景排行收據與重試佇列需對應 Firebase 的唯一操作 ID、交易及離線重送；不可因重試重複發獎或降低歷史峰值。
- 公開王朝榜的 10 關封存、25 關資格及舊資料相容要依 SPA 的實際資料來源映射，無法核實的舊紀錄保持封存，不推測合併。
- Pages 的同站 `/api/game` 呼叫及 GAS OAuth 授權路徑須換成 Firebase 服務入口；網址切換時仍需維護下載備份及資料衝突提示。

## 不移植的部署專用程式碼

- GAS：`程式碼.js` 的 Pages 代理分派、`CodeSave.js` 的 GAS 後端段落、`scripts/build-gas-production.mjs`, `scripts/verify-gas-build.mjs`, `.github/workflows/deploy-gas.yml`。
- Cloudflare：`functions/api/game.js`, `scripts/build-pages.mjs`, `scripts/verify-pages.mjs`, `pages/DEPLOY.md` 的部署和環境變數步驟、`_routes.json` 產物。Firebase SPA 應有自己的建置與服務設定。

## 可重用的廣告介面與網站內容

- 朝堂展示廣告版位、響應式避讓與空版位收起：`AppWarAndMain.html`, `ClientShell.html`, `Styles.html`；版位調整提交 `7732541`, `6a0b886`, `616d3a5`, `04718a2`, `7178745`。保留展示與遊戲動作隔離、預覽不載入真實廣告的規則；SPA 上另行確認 Publisher ID、網址與廣告審核。
- 公開內容頁及樣式：`pages/site-content.mjs`, `pages/site.css`，可重用文字與資訊架構，但需改為 SPA 路由與版型。`ads.txt`、AdSense meta 與腳本由 SPA 自身正式網址的建置／主機管理。

## 尚未完成

- 獎勵式廣告目前明確停用（`ClientRewardAds.html` 中 `qingRewardAdsEnabled = false`）。`fb6de4d`, `f093a61` 留下的試驗流程及後端驗證設計不代表正式功能；不可移植後直接啟用。
- 正式 GAS `/exec` 已更新至第 68 版，Pages Production 已切換 `main` 並部署 `7b536fd`。2026-12-17 唯讀驗證：Pages `/api/game` 的連線設定、公告及排行榜均回傳 HTTP 200；Google OAuth 授權網址可產生，正式頁面可開啟 Google 登入。GAS 與 Pages 入口均顯示 v1.7.8；Pages 已發出 AdSense 展示廣告請求，獎勵式廣告維持停用。
- Google 帳號授權完成後的登入、五個雲端槽位的讀取及安全寫入，仍需使用者在正式入口完成授權才能驗收；不得用測試資料覆蓋玩家既有槽位。本文件不處理 SPA repository。
