# 各平台獨立發布指南

本頁說明各平台如何獨立發布及回滾；目前正式版本、deployment ID 與回滾點以 [PROJECT_STATUS.md](PROJECT_STATUS.md) 為準。先記錄核准的 40 字元來源 SHA、目標平台、當前 deployment、環境設定及已驗證回滾目標，依變更範圍選擇必要測試。正式發布需使用者授權；合併程式碼不等於發布各平台。

## 遊戲版本規則與歷史

- 正式版本為 `MAJOR.MINOR.PATCH`。主版本對應重大遊戲改版或架構升級；次版本對應大型玩法／系統更新；修訂版本對應平衡、Bug、介面及翻譯改善。文件、測試、CI、部署流程與內部重構使用 Git SHA，不單獨增版。
- 只在準備發布**新遊戲版本**時修改 `package.json` 並同步鎖檔。建置自動產生 `ClientVersion.html`，GAS、Pages、SPA 與 CrazyGames 共用；同一版本分平台發布不重複增號。公開 SPA 內容頁也從 `package.json` 取得版本。每次發布記錄平台、來源 SHA、deployment ID 與前版回復點。
- 存檔 schema、API、共用規則引擎、排行榜規則與素材版本是不同契約，不跟隨遊戲版本增號。本次 v2.0.0 不遷移存檔、變更排行公式或打開可信排行寫入。
- v1.7.10 及以前的既有玩家可見更新紀錄保留；舊 `main` 的 v1.7.11 國策／地方巡撫與 v1.7.12 Pages 多頁面廣告紀錄亦保留。SPA v1.7.14 AdSense 驗證版曾正式部署，保留其版本紀錄。這些條目不表示所有平台在同一天發布。
- v2.0.0 已發布至 GAS、舊 Pages 與新 SPA。遷移期未正式發布的里程碑留在 Phase 08～10 報告與 Git 歷史；舊 `main` 同號 v1.7.11／v1.7.12 的正式紀錄不受影響。請勿將 CrazyGames 專用 ZIP 誤記為已正式發布。

## 平台發布

| 平台 | 建置／驗證 | 發布入口與主要檢查 |
|---|---|---|
| GAS | `npm run verify:production`、`npm run build:gas-production` | 授權後從 `main` 手動執行 `deploy-gas.yml`，輸入核准 SHA，僅 `clasp push` 原專案 source；更新既有 `/exec` 版本須另行核准 `publish-gas-webapp.yml` 及既有 deployment ID。保留既有登入／Drive 五槽與無廣告設定。 |
| 舊 Pages `dachikingdom` | `npm run build:pages && npm run verify:pages` | 保留現有 Cloudflare Pages 專案、GAS transport、production deployment、Publisher ID、三個 slot 與 `ads.txt`。Git 連線及 production branch 必須先於 Cloudflare 控制台核對；不以新 SPA `dist` 覆蓋。變數 `QING_GAS_EXEC_URL`、`QING_PAGES_API_SECRET`、`QING_ADSENSE_PUBLISHER_ID` 及 `QING_ADSENSE_LIVE` 按現有正式設定維持。 |
| 新 SPA `daqingkingdom` | `npm run build:spa && npm run verify:spa:site` | 由核准 SHA 的 `dist` Direct Upload 至獨立 Pages 專案。確認 production Firebase、Workers API、精確 hostname、`VITE_ADSENSE_LIVE`、Publisher ID 與 Preview 隔離；目前廣告審核期間維持 LIVE=false。 |
| CrazyGames | `npm run verify:crazygames` | 使用專用 `dist-crazygames` 製作根目錄有 `index.html` 的 ZIP；Portal Preview、Game ID 與正式審核留待另行批准。不含 AdSense、Firebase 登入或 GAS transport。 |
| Workers／D1 | `npm run verify:workers` | 只有後端變更且獲授權才按 `workers/wrangler.toml` 的 production 環境發布。先核對 DB binding、migration、CORS、Firebase Project allowlist、`MOCK_AUTH_ENABLED=false`、`RANKED_WRITES_ENABLED=false`；不得重建 D1 或把 fixture 寫入正式庫。 |

## 發布及回滾

- GitHub Actions 的 GAS source、GAS `/exec` 和 GitHub Pages 素材發布皆需手動 `workflow_dispatch`，從 `main` 執行並輸入與實際 checkout 一致的完整 SHA。GitHub Pages 素材只在需要更新素材時發布；不得把它與 Cloudflare Pages 混淆。
- 每次先驗證建置，再發布指定平台，最後檢查版本、登入／存檔、排行榜／公告與錯誤率。記錄新的 deployment ID 和前一個可用版本。
- Cloudflare Pages：於**同一專案**將前一個已驗證 deployment 恢復為 production；特別禁止將 `PROJECT_STATUS.md` 記載的異常 SPA deployment 當作回滾點。不得刪除資料庫或玩家存檔。GAS：將既有 `/exec` deployment 指回已驗證版本；source push 與 `/exec` 更新是兩個操作。Workers：回退已驗證 bundle，D1 migration 另設向前相容修復方案。Firebase Rules 只按單獨批准的發布與回復計畫操作。
- SPA 廣告緊急停用：以 `VITE_ADSENSE_LIVE=false` 重建並發布，或回退至未啟用廣告的既有 deployment。舊 Pages 的廣告開關與 SPA 分開，不能因 SPA 回滾改動舊站。
- 正式 Secrets 只放在各平台專用的 Secrets／Variables。不要輸出權杖、Firebase 管理憑證、GAS 機密或完整 `.env` 到 Git、CI logs、報告。

舊 Pages `dachikingdom` 的 Production Git 自動部署已暫停，production branch 仍為 `main`、Preview 設定保留。**不得自行重新啟用**；未來若改變策略，先獨立驗證新 `main` 建置，取得授權後才在 Settings → Branch control 調整。現行 v2.0.0 與前版 deployment 的完整 ID 見 [狀態文件](PROJECT_STATUS.md)，Phase 10 原始整合證據見 [歷史報告](../SPA_MIGRATION_PHASE10.md)。
