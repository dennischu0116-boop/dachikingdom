# 各平台獨立發布指南

先記錄核准的 40 字元來源 SHA、目標平台、目前 deployment、環境設定及回滾目標。`npm run verify:all`、`npm run build:pages && npm run verify:pages`、`npm run verify:emulator` 是共同回歸；正式發布需使用者另行授權。合併程式碼不等於發布五個平台。

| 平台 | 建置／驗證 | 發布入口與主要檢查 |
|---|---|---|
| GAS | `npm run verify:production`、`npm run build:gas-production` | 授權後從 `main` 手動執行 `deploy-gas.yml`，輸入核准 SHA，僅 `clasp push` 原專案 source；更新既有 `/exec` 版本須另行核准 `publish-gas-webapp.yml` 及既有 deployment ID。GAS 無廣告。 |
| 舊 Pages `dachikingdom` | `npm run build:pages && npm run verify:pages` | 保留現有 Cloudflare Pages 專案、GAS transport、production deployment、Publisher ID、三個 slot 與 `ads.txt`。Git 連線及 production branch 必須先於 Cloudflare 控制台核對；不以新 SPA `dist` 覆蓋。變數 `QING_GAS_EXEC_URL`、`QING_PAGES_API_SECRET`、`QING_ADSENSE_PUBLISHER_ID` 及 `QING_ADSENSE_LIVE` 按現有正式設定維持。 |
| 新 SPA `daqingkingdom` | `npm run build:spa && npm run verify:spa:site` | 由核准 SHA 的 `dist` Direct Upload 至獨立 Pages 專案。確認 production Firebase、Workers API、精確 hostname、`VITE_ADSENSE_LIVE`、Publisher ID 與 Preview 隔離；目前廣告審核期間維持 LIVE=false。 |
| CrazyGames | `npm run verify:crazygames` | 使用專用 `dist-crazygames` 製作根目錄有 `index.html` 的 ZIP；Portal Preview、Game ID 與正式審核留待另行批准。不含 AdSense、Firebase 登入或 GAS transport。 |
| Workers／D1 | `npm run verify:workers` | 只有後端變更且獲授權才按 `workers/wrangler.toml` 的 production 環境發布。先核對 DB binding、migration、CORS、Firebase Project allowlist、`MOCK_AUTH_ENABLED=false`、`RANKED_WRITES_ENABLED=false`；不得重建 D1 或把 fixture 寫入正式庫。 |

## 發布及回滾

- GitHub Actions 的 GAS source、GAS `/exec` 和 GitHub Pages 素材發布皆需手動 `workflow_dispatch`，從 `main` 執行並輸入與實際 checkout 一致的完整 SHA。GitHub Pages 素材只在需要更新素材時發布；不得把它與 Cloudflare Pages 混淆。
- 每次先驗證建置，再發布指定平台，最後檢查版本、登入／存檔、排行榜／公告與錯誤率。記錄新的 deployment ID 和前一個可用版本。
- Cloudflare Pages：於原專案將前一個已驗證 deployment 恢復為 production；不刪除資料庫或玩家存檔。GAS：將既有 `/exec` deployment 指回已驗證版本；source push 與 `/exec` 更新是兩個操作。Workers：回退已驗證 bundle，D1 migration 另設向前相容修復方案。Firebase Rules 只按單獨批准的發布與回復計畫操作。
- SPA 廣告緊急停用：以 `VITE_ADSENSE_LIVE=false` 重建並發布，或回退至未啟用廣告的既有 deployment。舊 Pages 的廣告開關與 SPA 分開，不能因 SPA 回滾改動舊站。
- 正式 Secrets 只放在各平台專用的 Secrets／Variables。不要輸出權杖、Firebase 管理憑證、GAS 機密或完整 `.env` 到 Git、CI logs、報告。

Phase 10 合併前的遠端自動部署關卡與待確認值見 `SPA_MIGRATION_PHASE10.md`。舊 Pages `dachikingdom` 已確認連接 `main`、啟用 production Git 自動部署，成功 production deployment 為 `555dec35-c915-4735-9da2-ad84293c1f77`。在取得遠端設定變更的另行確認後，從 Settings → Branch control 右側鉛筆進入，保留 Production branch `main`，只取消勾選「Enable automatic production branch deployments」，保留 Preview branch「All non-Production branches」，再 Save；未獲確認時按 Cancel。保存後重新開啟同一視窗確認方框未勾選，並核對既有 production deployment、舊站首頁、廣告、GAS API 與 `ads.txt` 仍可用。合併後不可立即重新啟用；待舊 Pages 新來源通過獨立建置與發布驗收後，再取得授權勾回並 Save。

Cloudflare 控制台已確認上述舊站自動部署風險，**尚未執行停用**；repository 內的 manual workflow 不能替代這項保護。合併前仍須回讀新 SPA `daqingkingdom` 現行 production deployment、舊站 Production／Preview 變數名稱與 scope；只記變數名稱，不讀出秘密值。GAS `/exec`、SPA、Workers、Firebase 與 CrazyGames 仍各自遵守上表的獨立授權。
