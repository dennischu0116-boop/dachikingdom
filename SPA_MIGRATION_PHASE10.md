# Phase 10：正式合併前整合查核

狀態：`migration/spa` 已在本地整合最新 `main` 的玩法與網站內容，正式 `main` 合併和所有正式部署仍未執行。**舊 Pages 的遠端 Git 自動部署設定尚未驗證，因此不得合併 main。** 本報告描述本次整合；最終提交 SHA 以 `git log -1 --format=%H migration/spa` 和交付訊息為準。

## 1. 基準、同步與回復點

- fetch 後的 `origin/main`：`765639f5221554d71942bae085110f264eb1ba19`；本次工作前 `migration/spa`：`688e96cfc1c6d95a468cc2636c6478a289fe0f3d`，領先 56／落後 6。共同玩法基準為 v1.7.10；main 後續 6 commits 加入 v1.7.11 國策／地方巡撫、v1.7.12 多頁面廣告及正式宣傳影片。本次 fetch 沒有更新上述 SHA。
- 本地備份 tag `phase10-pre-final-sync-688e96c` 指向整合前 SHA。以 `git merge --no-commit --no-ff origin/main` 進行逐檔整合；12 個衝突逐一解決，沒有整批選用 ours／theirs。`migration/spa` 保留共用規則、平台 Adapter、Firebase、Workers 與 i18n 架構；`main` 是玩法、國策數值、年度公式、巡撫與舊 Pages 廣告規則的來源。
- 完成推送後應以 `git rev-list --left-right --count origin/main...origin/migration/spa` 確認落後 0。**main 本身沒有修改。** 若需回復本分支，在尚無後續工作依賴時從備份 tag 建立審查分支或用 revert PR；不得強制推送 main。

## 2. 規則及版本整合

- `shared/policy-rules.mjs` 現為 12 項國策選項、年度民心／人口倍率、巡撫平方根門檻、戰爭保障、災害、經略州郡與跨省收入資格的單一正式來源。`ClientPolicies.html` 引用產生的 `QingPolicyRules`，GAS、舊 Pages、SPA、CrazyGames 與 Workers 使用相同實作。舊存檔中的國策 ID 和一次性減免紀錄仍可讀取；不變更五槽格式。
- `shared/dynasty-rules.mjs` 納入 v1.7.11 的軍費、宮廷、俸祿、有效貪腐率與損失、地方巡撫民心、國策民心及自然人口成長；`AppState.html` 以這些共用函式計算年度收入、支出及結算。`shared/person-rules.mjs` 納入「節流理財」官員培訓費 ×1.25。規則引擎版本升至 `dynasty-core-v2`、`dynasty-policy-v2`；排行榜規則仍為 `dynasty-v1`，遊戲版本為 v1.7.16。Workers 的未完成年度可信 reducer 對啟用國策的年度事件明確拒絕，不會核發可信成績。
- `scripts/fixtures/main-policy-v1.7.11.json` 保存從 main `cfc89ef` 執行取得的 20 組國策結果；`scripts/test-main-policy-differential.mjs` 比對共用規則。`scripts/test-main-annual-differential.mjs` 固定 main 年度公式的收入、支出、巡撫、人口與邊界數值，再比對產生的 GAS／Pages／SPA 規則函式。兩者都納入 `test:shared-rules`。既有初始王朝、人物及 Workers fixture 仍保留。
- Emulator 的實際 SPA 年結測試抓到衝突解決後仍引用舊 `totalMilitaryBonus` 變數，導致年結停在過場；已改用共用規則的 `inspectorMorale`，並恢復挑戰模式年度報告所需的 `stabilityDrain` 變數。年度財報的宮廷折扣文字改讀共用費用結果。保留瀏覽器測試的失敗診斷，使往後年結卡住能顯示頁面錯誤與存檔年份。
- `AppGovernment.html`、`AppRoyal.html`、`ClientCourt.html`、`ClientExpedition*.html`、`AppWarAndMain.html` 的最新 main 操作與 bug 修正已整合，未修改玩法平衡或排行公式。
- 首次推送後的 CI 找到 CrazyGames 畫面無法渲染：多頁面廣告 hook 在只排除 `ClientRewardAds.html` 的專用建置中未定義。已在 CrazyGames 產物提供永遠停用展示廣告的相容 hook，保留不含 AdSense 的建置邊界；瀏覽器測試現在等待開始畫面並在失敗時輸出頁面錯誤。修正後本機桌面、手機及 iframe smoke test 通過。

## 3. 廣告、影片、翻譯

- 舊 Pages 保留 `main` 的多頁面廣告安全機制：視圖切換至少間隔 60 秒才刷新、可見且尺寸足夠才請求、30 秒空廣告收合、全螢幕遮罩時不載入；官方宣傳影片與公開內容頁一併整合。SPA 延續本身的版位與後端，沒有加入視圖切換自動刷新。這是刻意保留的策略差異，若要 SPA 也刷新需另行審查 AdSense 合規與實際請求量。正式 SPA `VITE_ADSENSE_LIVE=false` 及 AdSense 審核狀態不變；GAS 不載入廣告，CrazyGames 建置不含 AdSense。
- `i18n:update` 產生 7,438 個中英項目。新增的國策、巡撫、年度結算、廣告與影片文案依詞彙表校對，尤其更正「安民撫軍」「經略州郡」等機器誤譯與長篇玩法說明；原有英文修正及快速入門保留。`verify:i18n` 檢查來源、占位符、重複 ID 及明顯誤譯。玩家自訂名稱不翻譯。

## 4. 遠端發布安全查核

| 項目 | 結果 | 證據／待辦 |
|---|---|---|
| GitHub workflow 觸發 | 通過（repository 內容） | `verify-spa-migration.yml` 對 main、migration/spa 執行 Linux／Windows／Emulator；`deploy-gas.yml`、`publish-gas-webapp.yml`、`deploy-character-pages.yml` 都需從 main 手動 `workflow_dispatch` 和核准 SHA。`verify-gas-pages.yml` 為 main／PR 驗證。 |
| GitHub Secrets、Variables、main 分支保護 | 尚未查核 | GitHub API 403 `Resource not accessible by integration`；需在 GitHub Settings → Secrets and variables → Actions 及 Settings → Branches／Rulesets 只核對名稱、作用域與規則，不輸出值。 |
| 舊 Pages `dachikingdom` | 網站可用；設定尚未查核 | `https://dachikingdom.pages.dev/` 公開 GET 回 200。控制台此次要求登入，無法確認 production deployment ID、Git production branch、自動部署、build command/output、production 變數名稱及 scope。合併 main **可能觸發舊站 Git 自動部署**。 |
| 新 SPA Pages `daqingkingdom` | 網站可用；設定尚未查核 | `https://daqingkingdom.pages.dev/` 公開 GET 回 200，既有 Phase 09 Direct Upload 廣告驗證版；此次未回讀當前 production deployment ID，也未上傳 v1.7.16。 |
| GAS 正式 `/exec` | 尚未查核 | 此次未讀取 Apps Script 控制台部署 ID／版本；repository 的 source push 與 `/exec` 發布均需手動批准。 |
| Workers／D1、Firebase | API 可用；遠端設定未變更 | Workers `/api/v1/health` 公開 GET 回 200。本次只修改本地共用規則及測試，未發布 Workers、D1、Firebase Rules／Indexes，未讀取玩家資料。`rankedWrites=false`、`rankedVerification=false`。 |

合併前請登入 Cloudflare 控制台，打開 Workers & Pages → `dachikingdom` → Settings → Builds & deployments，記錄 production branch、自動部署狀態、production deployment ID、build command 與 output directory；再到 Environment variables 只記名稱與 Production／Preview scope。對 `daqingkingdom` 重做相同唯讀查核，確認 Direct Upload 及 Firebase／Workers 變數名稱。若舊站仍由 `main` push 自動部署，先截圖／記錄原設定與可回復的 deployment，提出暫停 production 自動部署的確切 UI 步驟，**再次取得使用者對遠端設定變更的確認後才操作**；保留舊站在線，合併後按原設定回復並驗證。

## 5. 本機驗證、CI 與合併清單

- 本機 **通過** `npm run verify:i18n`（7,438 項、缺漏／過期 0）、`npm run verify:release-triggers`、`npm run verify:all`、`npm run build:pages`、`npm run verify:pages`、`npm run verify:emulator` 及 `git diff --check`。`verify:all` 涵蓋 GAS、SPA、CrazyGames、Workers、平台相容及共用規則；main 國策 20 組及年度公式差分通過。Emulator 的 Firestore Rules、SPA 登入／存檔／年度結算／桌面／手機流程通過，並確認未授權排行寫入被封鎖。這些本地結果不等於正式帳號人工驗收。
- GitHub Actions [51549428697](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51549428697) 對整合與 CrazyGames 修正提交 `7d68a8561230b48527775c948e230cba673ede1d` 的 Linux、Windows、Firebase Emulator／CrazyGames 瀏覽器三個工作全部通過。首次整合提交 `1cce1c6` 的 CI 曾因 CrazyGames 廣告 hook 缺失失敗；修正已包含在前述成功 run 中。報告補記若產生文件提交，該提交的 CI 及最終 SHA 以交付訊息為準。
- 正式合併操作清單：① 回讀兩個 Pages production deployment ID、舊站 Git 自動部署、build/output、變數 scope；② 回讀 GitHub Secrets／Variables 名稱、branch protection／rulesets 與 GAS `/exec` 部署版本；③ 必要時經再次確認暫停舊站 production 自動部署；④ 保存 main 與 migration/spa 完整 SHA 和可回復 deployment；⑤ 對比 `main...migration/spa`、CI 與廣告策略；⑥ 提交可審查的 main 合併方案，**等待使用者明確授權**；⑦ 合併後分平台獨立發布，依 `docs/RELEASE_GUIDE.md` 驗證與回復。
- 風險：遠端自動部署狀態未知；AdSense 審核期間不應啟用 SPA live ads；Workers 可信國策年度重播未完成，排行寫入維持關閉；CrazyGames Portal 上架人工驗收仍待平台恢復。這些不阻止本分支完成同步，但舊站發布風險阻止正式 main 合併。
