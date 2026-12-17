# 《大清帝國》SPA 遷移 Phase 06B-1 報告

## 1. 分支與同步基準

- 作業分支：`migration/spa`；未修改、未合併 `main`。
- 開始時重新 fetch 後：`main` = `2f67eafc88d9860e7febd18bc1ff999522112cc3`，`migration/spa` = `8e742355f24d0226e15510cf7fe615f49ecdfa09`，共同基底 = `5dc6089a4d54499356edb831db6fca984ef89b2b`，分支差異為 main 20／migration 19 commits。
- 同步方式：在 `migration/spa` 合併上述 `origin/main`，衝突以最新遊戲規則為準，平台存取則保留 `qingPlatform`。
- 最終提交 SHA：本文件所在的 `migration/spa` Git commit；Git commit 無法在自身內容中嵌入自身 SHA，推送後以 `git rev-parse origin/migration/spa` 為權威值。

### 已同步

- v1.7.6 戰鬥即時結算、確定性本機抽選、背景批次排行核對、sequence／high-water／舊備份警告：`ClientCore.html` 的 `rankedLocalAttempt`、`rankedNormalizeProof`、`rankedAcknowledgeProof`，`AppState.html` 的 `prepareRankedAttempt` 與背景 receipt effect，`CodeBattleLedger.js` 的 `syncRankedAttempts`。
- 失陷城池收復、戰前損兵範圍、政務滅亡提醒、存檔切換安全與重試：`AppWarAndMain.html`、`AppGovernment.html`、`AppState.html`、`CodeSave.js`。
- v1.7.8 GAS／Pages 共用遊戲內容、公開說明與建置驗證。Pages `/api/game` 僅放在 `ClientPlatform.html` 的舊版相容 transport，不是 Workers／D1 後端。
- `ClientRewardAds.html` 隨 main 保留，但 `qingRewardAdsEnabled = false`；本階段未啟用、未播放、未新增獎勵式廣告。

### 後續可重用、本階段不整合的來源

- 廣告版位：`AppWarAndMain.html`、`Styles.html`、`ClientRewardAds.html`。
- 內容頁與導覽：`pages/site-content.mjs`、`pages/site.css`、`ClientShell.html` 的 `QingSiteContentNav`。
- Pages 建置／測試：`scripts/build-pages.mjs`、`scripts/verify-pages.mjs`。不將 `functions/api/game.js` 作為新全球排行後端。

### 2026-12-17 補充平台決策

- GAS 與現有 Cloudflare Pages 廣告版 v1.7.8 已完成整合與人工驗收；Phase 06B-1 不再處理既往 502／503，不重複合併廣告分支。
- SPA 遷移繼續只使用本 Repository 的 `migration/spa`；舊 `daQingkingdom-spa01` 只供參考，不修改。
- 新版 SPA 官網未來使用獨立 Cloudflare Pages 專案，候選網址為 `daqingkingdom.pages.dev`。本階段不建立專案、不佔用網址、不部署。
- 現有 `dachikingdom.pages.dev` 廣告網站與 GAS 正式入口繼續保留，新 SPA 不取代、不改寫其部署流程。
- 第九階段再於新 SPA 重用現有 AdSense 版位、響應式配置、公開內容頁與廣告安全機制；`daqingkingdom.pages.dev` 必須獨立申請 AdSense 審核，不沿用現有網址的審核狀態。
- 官網與 CrazyGames 的帳號、雲端存檔及未來廣告系統保持彼此獨立；兩平台只共用 Workers／D1 全球排行榜與公告 API，不開發跨平台自動存檔同步。
- 本階段仍不部署 Workers／D1／Pages，不建立新 Cloudflare 專案，不啟用廣告、CrazyGames SDK 或付費服務。

## 2. 平台契約與相容修正

- `ClientPlatform.html` 的 `rankVerification` 增加 `syncAttempts`，`AppState.html` 背景 receipt 不再直接呼叫 `qingCloudGas('syncRankedAttempts')`。
- GAS 依然使用 `google.script.run`；Pages 舊版部署使用相同 adapter 契約下的 `/api/game` transport；SPA 使用 Firebase Bridge；Offline 及 CrazyGames Mock 明確回傳不支援可信排行核對。
- `scripts/generate-game.mjs` 補入 main 新增的 `ClientRewardAds.html`，避免 SPA 產物缺少 `useQingReward`。
- `scripts/test-spa-browser.mjs` 於啟動失敗時保留有界的 page error／DOM 診斷，便於 CI 定位片段漏同步。

## 3. 九項排行規則契約

Workers 新增 `workers/src/ranking-contract.ts`，與 `CodeDynastyLeaderboard.js` 的 `dynastyRankValue_`、`dynastyRankAchievedAt_`、`dynastyRankChallenge_`、`getDynastyLeaderboard` 作相容測試。未變更玩法、計分或難度倍率。

| 項目 | 主值／方向 | 歷史峰值與同分 |
| --- | --- | --- |
| UNITY | `firstUnification.value`，年數少者優先 | 保留最早統一年數；同值依達成時間、`dynastyId` |
| TREASURY | `treasury.value`，大者優先 | 保留歷史最高國庫；同值依達成時間 |
| MINISTER | `minister.value`，大者優先 | 人物死亡／退休不清除已記錄名臣峰值 |
| CHILD | `child.value`，大者優先 | 子嗣死亡或狀態變更不清除歷史峰值 |
| REIGN | `reign.value`，大者優先 | 退位／駕崩／繼位後保留歷代最長在位 |
| FOREIGN | 已征服國家數，大者優先 | 唯一使用第二排序：已完成 stage 數較多者優先；再比達成時間 |
| ENDLESS | `endless.value`，大者優先 | 保留無盡遠征最高關數 |
| MERIT | `max(A+B+C, legacyUnsplit)`，大者優先 | A／B／C 與舊版未分項成績保留來源與峰值 |
| CHALLENGE | `min(640, round(base * (1 + challengePoints/27)))` | base 上限 320，進度、生存、國庫、人口、軍隊、治理、統一、跨域征服依 GAS 原式計算 |

共通規則：

- 一般模式使用前八項，挑戰模式可使用全九項。
- 現行公開榜僅收 `campaignRulesVersion === 1`；經典 10 關與新版 25 關不混同。舊資料可保留為 historical，不偽裝成新驗證紀錄。
- 除 FOREIGN 外，同分不使用通用 `tieValue`。`workers/src/history.ts` 已修正這個 Phase 06A 風險。
- 遊戲版本 `v1.7.8`與排行規則版本是不同軸線。Workers 預設已從不正確的 `1.7.5` 改為 `dynasty-v1`；後續只有排行公式／資格契約變更時才建立新 rules version。

## 4. Workers 安全補強

### 身分與可信資格

- `workers/src/auth.ts` 對 JWT header／claims 執行實際型別、必填、時間關係、issuer、audience、subject、provider、簽章驗證。
- Firebase `sign_in_provider=anonymous` 可登入及遊玩，但 `Actor.rankedEligible=false`；Google 等非匿名身分也只表示身分層具備參與條件，不代表成績已通過遊戲規則驗證。
- Firebase actor key 與 `player_identities` 加入 `identity_namespace` = Firebase Project ID；相同 UID 在 demo／test／未來 production 不會碰撞。CrazyGames 使用 Game ID 命名空間，fixture 使用 `fixture:test`。
- `FIREBASE_JWKS_JSON`、`CRAZYGAMES_JWKS_JSON`只允許 `APP_ENV=test`；production 即使誤設也 fail closed。Mock token 仍同時要求 `APP_ENV=test` 與 `MOCK_AUTH_ENABLED=true`。
- CrazyGames 依官方 User Account JWT 契約預留 RS256、JWKS `https://userportal.crazygames.com/.well-known/jwks.json`、`userId`、`gameId`、`exp`驗證；未有正式 Game ID 前繼續禁用。
- JWKS 實作 1 小時 isolate cache、同時取得去重、未知 `kid` 強制更新一次、取得失敗 30 秒退避；失敗時不無限重打身分提供者。

### 冪等、大小、限流、日誌

- `claimIdempotency` 改為單一 `INSERT ... ON CONFLICT DO NOTHING` 競爭入口，不再先 SELECT 後 INSERT。狀態包含 `processing`、`completed`、`retryable_failed`及有界 lease；支援平行同請求、hash 不同的 409、處理中重試、lease 過期接管與可重試失敗復原。
- `assertRequestSize` 對 clone stream 逐塊計數，即使無 `Content-Length` 或 header 不可信，超過 64 KiB 就 cancel 並回 413，不再無界 `arrayBuffer()`。
- 公開限流不再以攻擊者可控的 `Origin` 當身分；改用 Cloudflare 連線 IP，無 IP 時共用 fail-safe bucket。isolate Map 上限 2,048，會清理過期項與驅逐最舊項。CORS 仍只是瀏覽器政策，不是身分驗證。
- 日誌只記錄有界 `requestId`、method、路由模板、status、有上限 duration、environment；不記 token、UID、原始 URL／query／body／機密。
- `rankedWrites=false`、`rankedVerification=false` 仍為固定 capability；預留 POST 路由即使通過身分驗證仍回 `UNVERIFIED_RANK_SUBMISSION_BLOCKED`。
- `firestore.rules` 繼續禁止客戶端寫入 `leaderboards`、`dynastyLeaderboards`；本機 Emulator 已回歸，未部署遠端 Rules。

## 5. D1 排行效能設計

| 方案 | 寫入成本 | 讀取／一致性 | 結論 |
| --- | --- | --- | --- |
| 每次完整名次重算 | 單一成績可造成 O(N) D1 row writes | 名次即時 | 拒絕作為常態路徑 |
| 分數索引 + keyset | 單成績 O(1) | 分頁穩定，不需 offset；精確個人名次需額外有界 count | **本階段採用** |
| 延遲重排 | 可批次降低寫入 | 短時間名次可舊 | 可用於後續 snapshot job，不停止遊玩 |
| 版本化快照快取 | 批次建立，讀取廉價 | 顯示 snapshot version，可明確最後更新 | 6B-2 後端寫入前再實作 |

`leaderboard_entries` 新增統一「較小即較優」的 `sort_primary`、`sort_secondary`、`rank_snapshot_version`，以 `(mode, metric, rules_version, sort_primary, sort_secondary, achieved_at, dynasty_id)` 索引分頁。`rank_position` 改為可空快照值，不得因單一玩家更新重寫整張榜。

### 本機 Miniflare 實測

完整原始輸出在 `workers/performance-results.json`；數值是本機 D1，不含 edge 網路時間。

| 王朝數 | 中位查詢 | p95 | payload 字節估算 | query plan |
| ---: | ---: | ---: | ---: | --- |
| 100 | 19.892 ms | 112.767 ms | 11,092 | `idx_leaderboard_score_page` |
| 1,000 | 19.870 ms | 112.521 ms | 111,893 | `idx_leaderboard_score_page` |
| 10,000 | 29.081 ms | 134.975 ms | 1,128,894 | `idx_leaderboard_score_page` |

每頁最多返回 21 列，估算掃描 ≤21 個排行索引項 + ≤21 次 dynasty PK lookup。此掃描估算來自 query plan，不是 Cloudflare production billing 實測。

## 6. 免費方案成本與降級

2026-12-17 查核的 Cloudflare 官方文件：

- Workers Free：100,000 requests/day；本設計保守以 10 ms CPU／request 規劃。
- D1 Free：5,000,000 rows read/day、100,000 rows written/day、帳戶總 storage 5 GB；單一 Free database 上限 500 MB。
- 來源：<https://developers.cloudflare.com/workers/platform/limits/>、<https://developers.cloudflare.com/d1/platform/pricing/>、<https://developers.cloudflare.com/d1/platform/limits/>。額度可由供應商調整，部署前必須再查核。

估算：若一個排行頁請求約讀 42 列，D1 讀額度約可支援 119,000 頁／日，因此 Workers 100,000 requests/day 會先成為公開 API 總量上限；這是估算，不含 health、announcement、JWT 及 `/me`。單一成績更新應維持少量事務列，絕不以 N 列名次重算消耗寫額度。10,000 王朝單項 fixture payload 約 1.13 MB；九項、索引、稽核、checkpoint 與 SQLite overhead 後的 production 容量尚未實測。

降級原則：API 429／503 時停止重試風暴、顯示排行／公告暫時無法使用；遊戲本體、本機自動存檔、Firebase 五槽存檔、下載／匯入存檔繼續運作。失敗成績不會事後自動補標為可信。

## 7. 可信事件驗證設計矩陣

本階段只完成契約，**沒有任何下列遊戲路徑已具備完整伺服器合法性驗證**。

| 操作群 | 排行影響 | 所需可信輸入／轉移 | 建議驗證方式 |
| --- | --- | --- | --- |
| 王朝初始、模式、挑戰 debuff | 全項基線、CHALLENGE 倍率 | owner、rules version、初始狀態、固定 config | 伺服器建立 attempt，當次固定不可更改 |
| 年度結算、政務、國庫／資源 | TREASURY、REIGN、CHALLENGE | 上期 checkpoint、玩家選擇、成本與效果明細 | 確定性 reducer 重播 + 有界增量 checkpoint |
| 官員能力、物品、科技／加成 | MINISTER 及多項派生值 | 人物 ID、來源、消耗、永久加成次數 | 事件白名單 + reducer；防重複使用 |
| 子嗣、人物死亡、退位／繼位 | CHILD、MINISTER、REIGN 歷史峰值 | 人物生命週期、ruler identity、達成時點 | reducer 保留峰值，不從目前活人清單反推 |
| 內戰、失城／收復、統一 | UNITY、資源、人物能力 | 部署、戰前狀態、server RNG、sequence、損兵與結果 | 伺服器 RNG commitment + 戰鬥 reducer 重播；不信任 client result |
| 跨域征服、無盡遠征、戰功 | FOREIGN、ENDLESS、MERIT | 地圖／關卡版本、部署、RNG、完成集合、分項戰功 | 每戰 receipt + 批次重播；FOREIGN 國家／stage 去重 |
| 隨機事件、徵才、商店／道具 | 可影響所有資源與人物榜 | event catalog version、server RNG、選擇、成本 | 事件編號 + reducer 重播；禁止客戶端自報掉落 |
| 下載、匯入、舊備份回滾 | 可影響全項 | checkpoint ID、verified sequence、rules version、branch lineage | 可正常遊玩；只能從伺服器可信 checkpoint 繼續排行，否則改為 unranked |

三種概念不得混同：

1. `client state digest`：可偵測傳輸變化，不證明操作合法。
2. `server trusted checkpoint`：表示伺服器已驗證到某 sequence 的狀態與規則版本。
3. 完整合法性驗證：從可信初始狀態／checkpoint 重播規則允許的每一轉移。

雜湊、簽章或 server RNG 只能是這個流程的元件，不能單獨取代遊戲規則驗證。任一玩法尚未能可信驗證時，正式寫入仍保持關閉。

## 8. 測試結果

| 指令／驗證 | 結果 |
| --- | --- |
| `npm run verify:production` | 通過；v1.7.8 GAS bundle 1,650,853 bytes |
| `npm run verify:spa` | 通過；22 個 React fragments，Vite production build 通過 |
| `npm run verify:workers` | 通過；typecheck、API／JWT／冪等／排行契約、100／1,000／10,000 效能 fixture |
| `npm run test:platform` | 通過；GAS、Pages legacy transport、Web、Offline、CrazyGames Mock |
| `npm run verify:emulator` | 通過；Auth／Firestore Emulator，五槽存檔、隔離、公開讀取、排行寫入拒絕、公告、桌面／手機流程 |
| `npm run build:pages && npm run verify:pages` | 通過；僅舊版 GAS／Pages 相容驗證，未部署 |
| `npm run verify:all` | 通過；串行 GAS、SPA、Workers 全部驗證 |
| `git diff --check` | 通過 |

CI 契約位於 `.github/workflows/verify-spa-migration.yml`：Linux 執行 `verify:all`，Windows 執行 case／GAS／SPA／Workers，Linux 另有 Firebase Emulator job。實作合併提交 `e8084f15202d2f5d419f2b827520005eea0395af` 對應的 GitHub Actions run [49955593459](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/49955593459) 已實際通過：Linux `verify:all` 1m21s、Windows 2m25s、Firebase Emulator 1m50s。

## 9. 未完成與風險

- 未實作完整遊戲事件 reducer／重播器、server RNG 發放、checkpoint 簽章與成績提交；所以正式排行寫入仍關閉。
- `rank_position` 只是快照欄位；名次 snapshot job、snapshot version API／cache、有界 `/me` 精確名次尚未實作。
- D1 本機效能不等於 production edge；實際 index/storage/billing 必須在允許遠端測試後重測。
- isolate Map 限流只是有界的第一層，不能提供跨 isolate 全域精確限流。後續可比較 D1 有界 bucket、Cloudflare 原生 rate limiting 與快取，不得因此信任 CORS。
- CrazyGames 正式 Game ID／官方 token fixture 與 SDK 仍不存在，未實際驗證。
- 第四階段人工待辦仍保留：第二個真實 Google 帳戶隔離、真實公告管理員 CRUD、真實系統層斷網後復原。
- Firebase Web API Key 仍由專案擁有者於 Google Cloud Console 限制 Firebase APIs 與允許網域；本階段未輸出、輪替或提交任何 key。

## 10. Phase 06B-2 建議實作順序

1. 凍結 `dynasty-v1` scoring contract fixture，建立 server canonical state schema，event schema 必須帶 rules version 與 sequence。
2. 實作 Firebase Google／CrazyGames 非 mock actor 與 dynasty owner 綁定；匿名、fixture、跨環境身分繼續不具可信提交資格。
3. 實作 `POST /ranked-attempts`：固定 owner、dynasty、mode、rules version、初始 checkpoint，發放 server RNG stream／commitment與 lease。
4. 先實作會影響多項排行的共用 reducer：年度結算、資源、人物生命週期、物品／科技，並以 GAS fixture 差分測試。
5. 再實作戰鬥／遠征 reducer，串接 v1.7.6 receipt／sequence；不直接信任 client digest 或 result。
6. 實作事件批次上傳、冪等、checkpoint 與回滾／匯入後的 branch lineage；以重播比對而非只比 hash。
7. 實作 complete／submit 事務，只寫入 `verified` 峰值；historical 與 verified 永久分級。
8. 建立分數 keyset 查詢上的版本化快照／快取與有界個人名次，壓力測試後才考慮開啟任何寫入 capability。

## 11. 保證

本階段未部署 Workers／D1，未建立遠端 D1，未部署 Firebase Rules／Indexes，未接觸正式玩家資料，未啟用付費服務，未修改五槽存檔與匯入／下載格式，未修改遊戲數值、玩法或排行計分公式，未整合正式 CrazyGames SDK／Cloudflare 部署／獎勵式廣告。
