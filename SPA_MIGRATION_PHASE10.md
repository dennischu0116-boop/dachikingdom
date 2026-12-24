# Phase 10：主分支整合與獨立發布準備

狀態：repository 內發布隔離已準備；**正式合併 main 仍被舊 Pages 遠端自動部署設定與新版國策共用規則差異阻擋**。本階段沒有發布任何正式服務或修改玩家資料。

## 1. 基準與同步

- 開發分支 `migration/spa`；開始 SHA `60863687f595138bf701b918ceb4618fb7de6dd3`（v1.7.15），工作樹起初乾淨。
- fetch 後 `origin/main=765639f5221554d71942bae085110f264eb1ba19`；當時 `migration/spa` 領先 53、落後 6，基底 `15ff6a01ec02021784bcfa31450cbbf51ca3a6c8`。
- 6 個 main 提交含 v1.7.11 國策／地方巡撫平衡、v1.7.12 多頁面廣告及宣傳影片。曾以本機未提交 merge 檢查：12 個檔案衝突，特別是 `AppState.html` 年度公式、`ClientPolicies.html` 與 `shared/policy-rules.mjs` 的單一來源、以及兩套廣告生命週期。已安全中止該未提交 merge，未選任一邊公式冒充同步。**仍需在正式合併前完成國策公式進入 shared source 的差分驗證。**
- 本機備份標記 `phase10-pre-main-sync-6086368` 指向開始 SHA；遠端 `migration/spa` 的既有提交亦可回復。不重寫 main 歷史、不刪分支。

## 2. 正式服務與備份資料

| 服務 | 已知正式資源 | 目前版本／識別查核 |
|---|---|---|
| 舊廣告 Pages | `https://dachikingdom.pages.dev`，Cloudflare Pages `dachikingdom`，GAS transport、原 AdSense 與 `ads.txt` | 網站持續營運紀錄見 Phase 07／09；**當前 deployment ID、Git production branch、建置環境及自動部署開關尚未遠端確認**。必須在合併前回讀。 |
| GAS `/exec` | 原 Apps Script 正式專案與部署 | 既有 `/exec` URL、目前部署 ID／版本尚未在本環境安全確認；不執行 clasp 或更換入口。 |
| 新 SPA Pages | `https://daqingkingdom.pages.dev`，Cloudflare Pages `daqingkingdom` | Phase 09 記錄 v1.7.14 AdSense 驗證版 Direct Upload，審查已送出，LIVE=false；其最新 deployment ID 尚未回讀。Phase 07 的舊 v1.7.10 deployment 為 `cb28abc4-4a80-4d61-b430-70e9671e8232`，不得當成當前版本。v1.7.15 尚未部署。 |
| Workers／D1 | `https://daqingkingdom-api.dennischu0116.workers.dev`，Worker `daqingkingdom-api`、D1 `daqingkingdom-db`、binding `DB` | Phase 07 API／D1 可用；當前 Worker deployment ID 尚未回讀。`rankedWrites=false`、`rankedVerification=false`。 |
| Firebase | production `daqingkingdom-spa`、test `daqingkingdom-spa-test` | Spark；遠端 Rules／Indexes 精確版本及用量尚未回讀。玩家帳號／五槽存檔獨立於 GAS 與 CrazyGames。 |
| CrazyGames | 專用 SDK v3 建置；正式 Portal 暫緩 | Game ID、正式 iframe origin 與 Preview 人工驗收未完成。 |

## 3. 部署觸發矩陣

| 事件／入口 | 本分支修改後的 repository 行為 | 遠端額外風險 |
|---|---|---|
| `migration/spa` push／PR | `verify-spa-migration.yml` 執行 Linux、Windows、Emulator CI | 不觸發 repository 正式發布 workflow。 |
| `main` push／PR | 同一 CI；`verify-gas-pages.yml` 在 PR to main 驗證舊 Pages | **Cloudflare 舊 Pages Git 連線可能因 main push 自動建置／發布**；未核對前禁止合併。 |
| GAS source | `deploy-gas.yml` 僅 manual dispatch、main、完整核准 SHA；通過檢查才 clasp push | source push 仍需授權，且不等於正式 `/exec` 更新。 |
| GAS `/exec` | `publish-gas-webapp.yml` 僅 manual dispatch、main、核准 SHA、既有 deployment ID | 操作者需再確認原部署 ID；不得新建入口。 |
| GitHub Pages 素材 | `deploy-character-pages.yml` 僅 manual dispatch、main、核准 SHA | 只影響 GitHub Pages 素材，不是 Cloudflare 舊站。 |
| 新 SPA／Workers／Firebase | repository 目前無普通 push 的正式部署 workflow | Direct Upload、Wrangler、Firebase CLI 均為獨立人工授權操作。 |

GitHub Secrets、Variables 及 main branch protection 的 API 查詢回傳 403（integration 無權存取），因此皆標記**尚未驗證**。不推測為已設定審批或已停用。CI workflow 修改只有合併 main 後才會保護 main；合併前 main 仍有舊版 `deploy-gas.yml` 的 push 觸發。合併 main 時 GitHub 會讀取新 workflow 的事件觸發規則，但仍須在 PR 中核對 Actions 畫面與合併候選 SHA。

## 4. 舊廣告網站持續營運的合併前關卡

1. 在 Cloudflare Workers & Pages → `dachikingdom` → Settings／Builds & deployments，回讀 production branch、Git 自動部署開關、最近 production deployment ID、目前建置指令與 production 變數的**名稱及作用域**。不要輸出 Secrets 的值。確認來源仍是 GAS Pages build `npm run build:pages`、輸出 `dist/pages`。
2. 若 production Git 自動部署連到 `main`，先提出該畫面的實際暫停或手動發布操作與回復步驟，取得使用者對**遠端設定變更**的再次確認，再操作。暫停建置應保留目前 deployment、DNS、GAS API、AdSense 與 `ads.txt`；操作前後對照首頁與 API。必要時保留原設定截圖及 deployment ID，以便恢復 Git 自動部署。
3. 回讀 GAS 正式 `/exec` 版本／deployment ID、舊站與新站各自的 production deployment ID、Workers deployment、Firebase Rules／Indexes 版本。無法查核的項目維持「尚未確認」，不要以本機 fixture 代替。
4. 將 main 六個提交的國策公式移入 `shared/policy-rules.mjs`、年度公式移入 `shared/dynasty-rules.mjs`，同步 GAS／Pages／SPA／Workers 差分測試；維持已通過的存檔格式、排行與平台隔離。main 的 Pages 廣告生命週期與 SPA v1.7.15 版位需另做顯示／請求比較，不自行啟用 live ads。
5. 完成以上關卡、CI 與人工核對後，再提出含來源 SHA 的 PR／受控 merge，等待使用者明確批准。**此報告不是合併授權。**

## 5. 發布、回復與未完成事項

- 各平台獨立指令、授權與回滾見 `docs/RELEASE_GUIDE.md`；日常分支、shared 規則與 i18n 見 `docs/DEVELOPMENT_GUIDE.md`。正式合併後短期 `feature/*`、`fix/*`、必要時 `release/*`；main 為唯一程式來源。
- `AGENTS.md` 的舊「main push 自動 clasp push」敘述已同步改成手動發布規則，避免日常開發依過期流程操作。
- main 合併前先記錄當前 SHA 並建立經批准的備份 tag／分支。合併失敗時停止 PR，不強制 reset；若已合併且需回復，對該 merge 提交建立 reviewable revert PR。意外部署則依各平台前一個已驗證 deployment／GAS 版本回復，不刪 D1 或玩家存檔。SPA 廣告以 LIVE=false 的核准 bundle 回復；舊站廣告設定獨立保留。
- CrazyGames Game ID／Portal Preview、實際帳號與跨裝置存檔、手機與非開發者測試、英文／PEGI 12 人工審閱、正式送審及平台廣告均留待後續。SPA AdSense 網站已送審；Google CMP、審核結果、live ads 與真實版位驗收仍待辦。完整防作弊、可信排行寫入、歷史排行及跨平台資料遷移另案處理。
- `RANKED_WRITES_ENABLED=false`、`rankedVerification=false`、`MOCK_AUTH_ENABLED=false`（production）、獎勵式廣告關閉。任何發布、遠端環境變更、付費服務或玩家資料操作均未在本階段執行。

## 6. 測試與最終狀態

本階段新增 release workflow 觸發核對。本機通過 `npm run verify:release-triggers`、`npm run verify:all`、`npm run build:pages`、`npm run verify:pages`、`npm run verify:emulator` 及 `git diff --check`。其中 `verify:all` 含 GAS production、SPA／i18n、CrazyGames、Workers 契約與效能 fixture；Emulator 含 Firestore Rules 及 SPA 桌面／手機瀏覽器整合 fixture。這些結果不代表正式服務人工驗收。

程式與 workflow 提交 SHA：`b0574ae8946216af3bf7ad6def6e083e5fb93594`。GitHub Actions [51514756554](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51514756554) 的 Linux、Windows、Firebase Emulator 三項工作全部通過。報告回填提交的 SHA 以 `git log -1 --format=%H migration/spa` 為準，並在交付訊息列明。不能將未完成的 main 玩法同步與正式舊站遠端查核標示為通過。正式合併操作清單即第 4 節；目前結論：**不可合併 main**。
