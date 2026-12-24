# Phase 10：主分支整合與發布保護

## 最終合併記錄（2026-12-24）

- 最新 fetch：`main` 為 `765639f5221554d71942bae085110f264eb1ba19`，已驗收的 `migration/spa` 為 `8bfb43de9740e0da6e2b8bfea3fc36a889cff25f`；後者領先 63、落後 0，工作樹乾淨，`main` 為其祖先。既有 [CI 51614334489](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51614334489) 的 Linux、Windows、Emulator 工作均成功。未重跑本機完整測試。
- 已推送不可變回復標籤 `phase10-main-premerge-765639f` 與 `phase10-spa-premerge-8bfb43d`。保留 `migration/spa` 分支；程式碼需要回復時走反向 PR，不強推 `main`。
- 使用者已明確授權停用舊站 Production 自動部署及在安全閘門通過後合併。Cloudflare 畫面確認 Pages `dachikingdom` 的 Production branch 仍為 `main`、「Enable automatic production branch deployments」未勾選、Preview 仍為「All non-Production branches」；Deployments 顯示「Automatic deployments paused」，Production 仍為 `555dec35-c915-4735-9da2-ad84293c1f77`（來源 `main` `765639f`）。公開 GET：舊首頁 200、`ads.txt` 200 且保留 Publisher `pub-9438286342791256`。未修改廣告設定；廣告填充未作人工判定。
- 新 SPA `daqingkingdom` 是獨立的 Direct Upload Pages 專案；Cloudflare 畫面顯示其目前 Production immutable URL `https://27e9a0c9.daqingkingdom.pages.dev/`，公開 GET 200。此次未上傳新版。Workers `/api/v1/health` 回 200 且資料庫狀態 available；不部署 Workers、D1 或 Firebase。GAS `deploy-gas.yml` 最近一次成功來源是 `765639f`；`publish-gas-webapp.yml` 最近成功來源為 `c7cca1d`，兩者皆需手動觸發，合併不會改動 `/exec`。正式 GAS deployment ID／版本未由 Apps Script 控制台回讀，故不宣稱已確認該精確值。
- GitHub `main` 的有效 branch rules API 回傳空清單；Secrets／Variables 清單與舊 Pages 變數作用域因權限或畫面限制未完整讀取。合併採 [PR #4](https://github.com/dennischu0116-boop/dachikingdom/pull/4) 及 GitHub Actions 實際結果作閘門。舊 `dachikingdom` **Worker Builds** 曾回報失敗，但舊廣告網站是 Pages Production，與此 Worker build 分離；不把該外部檢查誤記為遊戲 CI 通過。最終 main SHA 與合併後 CI 以 PR 與交付訊息記錄。
- 合併後維持舊 Pages Production 自動部署停用；之後從 `main` 開發時，GAS、舊 Pages、新 SPA、Workers、Firebase 仍依 `docs/RELEASE_GUIDE.md` 各自授權發布。`rankedWrites=false`、`rankedVerification=false`，不增加版本號、不改玩法平衡、存檔、玩家資料、付費服務或廣告開關。

以下章節保留整合過程的證據與當時待辦；若狀態不同，以本節的後續查核與 PR 記錄為準。

前次合併前狀態：`migration/spa` 已整合最新 `main` 的玩法與網站內容；當時舊 Pages 仍啟用 Production 自動部署，故尚未合併。此後的保護與 PR 狀態見上方最終合併記錄。

## 1. 基準、同步與回復點

- fetch 後的 `origin/main`：`765639f5221554d71942bae085110f264eb1ba19`；本次工作前 `migration/spa`：`688e96cfc1c6d95a468cc2636c6478a289fe0f3d`，領先 56／落後 6。共同玩法基準為 v1.7.10；main 後續 6 commits 加入 v1.7.11 國策／地方巡撫、v1.7.12 多頁面廣告及正式宣傳影片。本次 fetch 沒有更新上述 SHA。
- 本地備份 tag `phase10-pre-final-sync-688e96c` 指向整合前 SHA。以 `git merge --no-commit --no-ff origin/main` 進行逐檔整合；12 個衝突逐一解決，沒有整批選用 ours／theirs。`migration/spa` 保留共用規則、平台 Adapter、Firebase、Workers 與 i18n 架構；`main` 是玩法、國策數值、年度公式、巡撫與舊 Pages 廣告規則的來源。
- 2026-12-24 再次 fetch 後：`origin/main` 仍為 `765639f5221554d71942bae085110f264eb1ba19`，`origin/migration/spa` 為 `5af5cd855abc64052b952fa20cefd7fcd1e1a5c5`，領先 59／落後 0，工作樹乾淨。**main 本身沒有修改。** 若需回復本分支，在尚無後續工作依賴時從備份 tag 建立審查分支或用 revert PR；不得強制推送 main。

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
| 舊 Pages `dachikingdom` | **自動部署風險已確認** | 使用者提供的 Cloudflare Deployments／Settings／Details 截圖顯示 Git repository `dennischu0116-boop/dachikingdom`、production branch `main`、Automatic deployments `Enabled`、build command `npm run build:pages`、output `dist/pages`、root directory 空白、Build watch paths `*`。目前成功 production deployment ID `555dec35-c915-4735-9da2-ad84293c1f77`、來源 SHA `765639f5221554d71942bae085110f264eb1ba19`、immutable URL `https://555dec35.dachikingdom.pages.dev/`。另一張截圖僅顯示變數名稱／類型（部分名稱截斷），未顯示作用範圍，值未讀取。合併 main 會觸發舊站 production 建置，若成功將替換當前版本。 |
| 新 SPA Pages `daqingkingdom` | 網站可用；設定尚未查核 | `https://daqingkingdom.pages.dev/` 公開 GET 回 200，既有 Phase 09 Direct Upload 廣告驗證版；此次未回讀當前 production deployment ID，也未上傳 v1.7.16。 |
| GAS 正式 `/exec` | 尚未查核 | 此次未讀取 Apps Script 控制台部署 ID／版本；repository 的 source push 與 `/exec` 發布均需手動批准。 |
| Workers／D1、Firebase | API 可用；遠端設定未變更 | Workers `/api/v1/health` 公開 GET 回 200。本次只修改本地共用規則及測試，未發布 Workers、D1、Firebase Rules／Indexes，未讀取玩家資料。`rankedWrites=false`、`rankedVerification=false`。 |

### 合併前正式服務清單

下表的「上次記錄」只供回復點參考，**不代表本次已重新核對目前 production deployment**。不得據此選擇回滾版本。2026-12-24 本次公開 GET：舊站首頁 200、舊站 `ads.txt` 200、新 SPA 首頁 200、Workers health 200；這些結果僅證明入口可達，未驗證登入、廣告填充或存檔。

| 服務 | 上次記錄／倉庫設定 | 本次狀態與合併前待核對 |
|---|---|---|
| 舊 Pages `dachikingdom` | `https://dachikingdom.pages.dev/`；main 廣告建置有 GAS transport、三個 slot `8246994281`／`8352779377`／`1787371029`、`ads.txt` | 入口與 `ads.txt` **通過**。Cloudflare 截圖確認 production branch `main`、Git 自動部署啟用、`npm run build:pages` → `dist/pages`、成功 production ID `555dec35-c915-4735-9da2-ad84293c1f77`。環境變數完整名稱／scope **尚未查核**。 |
| 新 Pages `daqingkingdom` | `https://daqingkingdom.pages.dev/`；Phase 09 已記錄 v1.7.14 Direct Upload；Phase 07 更早的 `cb28abc4-4a80-4d61-b430-70e9671e8232` 是 v1.7.10，不是現行 ID | 入口 **通過**；現行 production deployment ID 與 env scope **尚未查核**。本次沒有上傳 v1.7.16。 |
| GAS | 由 `deploy-gas.yml` 手動推送 source，`publish-gas-webapp.yml` 另行更新既有 `/exec` | workflow 隔離 **通過**；正式 deployment ID、版本與 `/exec` 入口 **尚未查核**。 |
| Workers | `https://daqingkingdom-api.dennischu0116.workers.dev/`；Phase 07 記錄版本 `e6e0885c-6b80-413f-a461-6f5c3e5fd20e` | health **通過**；當前部署版本 **尚未查核**，無本次部署。 |
| D1 | `daqingkingdom-db`，`DB` binding；Phase 07 記錄 ID `745b1ff3-4a2d-4015-8d5c-a8e0020fc3c4`、migration 0001–0004 | 倉庫設定 **通過**；遠端 binding 與 migration 現況 **尚未查核**。未讀取或修改玩家資料。 |
| Firebase | production `daqingkingdom-spa`、test `daqingkingdom-spa-test` | 專案命名與本機規則測試 **通過**；遠端 Rules／Indexes 版本 **尚未查核**。 |
| AdSense | Publisher `ca-pub-9438286342791256`；舊站三個 slot 如上；SPA Phase 09 審核版 `VITE_ADSENSE_LIVE=false` | 倉庫設定 **通過**；舊站實際投放、新站審核狀態及 Cloudflare production env **尚未查核**。不得更動兩站現有設定。 |

Cloudflare 截圖亦顯示 `migration/spa` 只產生 Preview deployments，最新 `a7ad763` 沒有取代舊站 production。Variables and secrets 截圖可見 `QING_GAS_EXEC_URL`（Text）、`QING_PAGES_API_SECRET`（Secret）、`QING_ADSENSE_PUBLISHER_ID` 與 `QING_REWARD_AD_TEST_MODE` 的截斷名稱（Text）；後兩者完整拼寫取自倉庫設定，**尚待 UI 核對**。截圖未顯示 `QING_ADSENSE_LIVE` 或 Production／Preview scope，不能由畫面缺席推論所有設定都不存在。舊站 production ID 已核對；仍需於 Settings → Variables and secrets **只記名稱與 Production／Preview scope、不輸出值**，並對獨立的 `daqingkingdom` 專案核對 Direct Upload 與現行 deployment。Branch control 編輯視窗已確認 production branch `main`、「Enable automatic production branch deployments」已勾選，Preview branch 為「All non-Production branches」。**此次沒有按 Save 或更改設定。**

## 5. 本機驗證、CI 與合併清單

- 本機 **通過** `npm run verify:i18n`（7,438 項、缺漏／過期 0）、`npm run verify:release-triggers`、`npm run verify:all`、`npm run build:pages`、`npm run verify:pages`、`npm run verify:emulator` 及 `git diff --check`。`verify:all` 涵蓋 GAS、SPA、CrazyGames、Workers、平台相容及共用規則；main 國策 20 組及年度公式差分通過。Emulator 的 Firestore Rules、SPA 登入／存檔／年度結算／桌面／手機流程通過，並確認未授權排行寫入被封鎖。這些本地結果不等於正式帳號人工驗收。
- GitHub Actions [51597784798](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51597784798) 對提交 `25c6f311fc0f4e6c66b35322dc6b2411ebef4437` 的 Linux、Windows、Firebase Emulator／CrazyGames 瀏覽器三個工作全部通過。首次整合提交 `1cce1c6` 的 CI 曾因 CrazyGames 廣告 hook 缺失失敗；修正及回歸已包含在成功 run 中。若之後只有文件提交，該提交的 CI 及最終 SHA 以交付訊息為準。
- 正式合併操作清單：① 回讀兩個 Pages production deployment ID、舊站 Git 自動部署、build/output、變數 scope；② 回讀 GitHub Secrets／Variables 名稱、branch protection／rulesets 與 GAS `/exec` 部署版本；③ 必要時經再次確認暫停舊站 production 自動部署；④ 保存 main 與 migration/spa 完整 SHA 和可回復 deployment；⑤ 對比 `main...migration/spa`、CI 與廣告策略；⑥ 提交可審查的 main 合併方案，**等待使用者明確授權**；⑦ 合併後分平台獨立發布，依 `docs/RELEASE_GUIDE.md` 驗證與回復。
- 風險：舊 Pages `main` push 自動部署已確認啟用，且 Build watch paths 為 `*`；AdSense 審核期間不應啟用 SPA live ads；Workers 可信國策年度重播未完成，排行寫入維持關閉；CrazyGames Portal 上架人工驗收仍待平台恢復。這些不阻止本分支完成同步，但舊站發布風險阻止正式 main 合併。

## 6. 正式合併與回滾預案（尚未執行）

1. 合併審查當天重新 fetch，確認 `main` 及 `migration/spa` 完整 SHA、領先／落後、乾淨工作樹與最新 CI。`phase10-pre-final-sync-688e96c` 是本地同步前備份 tag；正式合併前另以當天的 main／migration SHA 記錄不可變回復點，避免使用過時 tag。
2. 先回讀舊 Pages 的當前成功 production deployment ID、production branch、自動部署開關、build/output、production 變數名稱／scope，以及新 SPA deployment ID、GAS `/exec` 版本和 Worker 版本。GitHub Secrets／Variables 僅核對名稱，分支保護核對是否要求 CI／PR。任何缺值仍為合併阻擋，不能以 Phase 07 舊 ID 代替。
3. 舊 Pages **已確認**連接 `main` 且開啟 Git 自動部署。實際 UI 的保護操作是 Workers & Pages → Pages `dachikingdom` → Settings → Branch control 右側鉛筆；保留 Production branch `main`，只取消勾選「Enable automatic production branch deployments」，保留 Preview branch「All non-Production branches」，再按 Save。**此步尚未執行，須另獲使用者對遠端設定變更的明確確認。** 已開啟編輯視窗但不打算修改時按 Cancel。保存前後須記錄設定與成功 deployment；保存後重新開啟 Branch control 核對 production 自動部署方框未勾選（總覽的 Automatic deployments 文字可能仍反映 Preview），並確認舊站原 production deployment `555dec35-c915-4735-9da2-ad84293c1f77`、首頁、`ads.txt` 與廣告仍在線。這只控制 Git 自動建置，不刪除現有部署，也不修改 Git repository、Preview 設定、Deploy Hook 或新 SPA 專案。正式合併前尚須審查其他未查核項目。合併後**不要立即重新勾選**；待舊 Pages 用新 main 來源完成獨立驗證與發布授權後，再進同一視窗勾選、Save，確認預期的 production 版本及廣告／GAS 功能。
4. 建立以最新 `main` 為 base、`migration/spa` 為 head 的受控 PR，檢查差異、CI、必需審查與舊站發布風險；取得**正式合併授權**後才合併。合併本身不等於 GAS、SPA、Workers、D1 或 Firebase 發布。若 PR 衝突，僅在開發分支逐項解決並重跑 CI，不用強制推送 main。
5. 若合併後程式有問題，在短期修復分支對合併提交做 `git revert -m 1 <merge-commit>`，經 PR／CI 審查後回復 main；若採用非 merge-commit 的合併方式，先依實際提交圖準備反向提交 PR，**不要**重設或強推 main。對仍在正常運作的平台，不因 source 回退而盲目重部署。

| 平台 | 回復動作（僅在另行授權後） | 保護條件 |
|---|---|---|
| 舊 Pages | 在 `dachikingdom` 專案將合併前記錄的成功 deployment 設回 production；回讀首頁、GAS 代理、廣告與 `ads.txt`，再依核准策略恢復 Git 自動部署 | 不改新 SPA 專案、不清除玩家存檔、不停用舊廣告 |
| 新 SPA | 在 `daqingkingdom` 專案回復它自己的前一個成功 deployment | 不改舊 Pages；Firebase／Workers 設定和存檔保持原樣 |
| GAS | 從既有 `/exec` deployment 選回已驗證版本；source push 與 web app 版本更新分開處理 | 不建立新正式入口、不修改 Script Properties 或資料 |
| Workers／D1 | 回退到事前記錄的 Worker 版本；若 migration 已執行，以向前相容修復另案處理 | 不刪 D1、不回滾或覆蓋正式玩家資料 |
| AdSense | SPA 若意外啟用，回復先前 LIVE=false deployment；舊站只按其獨立開關／前版 deployment 回復 | 不交叉修改兩站的 Publisher ID、slot 或廣告開關 |

本節為保護操作前的待辦紀錄。已完成的舊站保護、回復點與必要查核見上方「最終合併記錄」；正式合併狀態以 PR #4 為準。
