# 《大清帝國》SPA 遷移 Phase 06B-3C 報告

## 1. 分支、版本與同步基準

- Repository：`dennischu0116-boop/dachikingdom`；作業分支：`migration/spa`。
- 2026-12-17 開始前重新 fetch：`origin/main` = `2f67eafc88d9860e7febd18bc1ff999522112cc3`，階段起點 = `93fe84b346643e5ad2d21b92e8bdc7f620cd52b1`。
- main 沒有新提交，故未 merge／cherry-pick；實作提交 = `84412a5af0582f4e7c75015826bd84269a3cb0b3`。
- 實作提交相對 main 領先 29、落後 0 commits。遊戲版本維持 `v1.7.8`，排行規則維持獨立的 `dynasty-v1`。
- 最終純文件提交的 SHA 無法自我寫入自身內容，應以完成回報及遠端 `migration/spa` HEAD 為準。
- 未修改或合併 main、未修改舊 SPA01，未部署 GAS／Pages／Workers／D1／Firebase Rules，未接觸正式玩家資料。

## 2. 本階段完成範圍與安全取捨

本階段依「可安全共用即實作；需要大規模重寫或尚不能證明合法狀態轉移者維持 fail closed」原則完成。沒有把雜湊、客戶端收據或格式正確誤當成完整防作弊證據。

已完成：

- hard-expiry resume epoch、原子 CAS、冪等與 checkpoint high-water 驗證。
- 國策純規則的單一 shared source，供 GAS、Pages、SPA、Workers 共用。
- 官員手動進修七次獨立判定的共用純規則及可信事件。
- 明確且可測的 trusted verification coverage matrix。
- 不會被 production bundle 引用的隔離本機 trusted API 與端到端測試。
- D1 migration、容量／壓縮／寫入模型量測及保留策略。

未完成的科技、物品、宮鬥、完整多年年結、戰爭及遠征沒有被默認為合法。`rankedWrites=false`、`rankedVerification=false` 保持不變。

## 3. 長期 Attempt 恢復方案

新增 `workers/migrations/0004_trusted_resume_epochs.sql` 與 `resumeExpiredTrustedAttempt()`：

1. 只延展原 `attempt_id`，不建立第二條可信歷程。
2. 必須由相同 owner 身分提出，且 Firebase project namespace 仍屬 actor key 的一部分。
3. client 必須提供最新 server checkpoint ID、sequence 與 state digest；舊 checkpoint、舊 sequence、舊 digest 均拒絕。
4. `rules_version`、dynasty ownership、canonical state、RNG secret／commitment、sequence 及歷史事件原樣保留。
5. `resume_epoch` 單調增加；舊 epoch 關閉原因記為 `hard-expiry-resume`，新 epoch 記錄起始 checkpoint、sequence、digest 與同一 RNG commitment。
6. 若最新事件尚未產生 checkpoint，server 由已驗證 canonical state 原子建立 rollover checkpoint；不接受 client state 升格。
7. completed／rejected attempt 永久不可重開；未到 hard expiry 不可任意換 epoch；有效 lease 存在時拒絕。
8. `trusted_resume_guards`／`trusted_resume_assertions` 讓 CAS 條件失效時整批回滾；epoch、request receipt、audit、attempt update 不會部分落庫。
9. `trusted_resume_requests` 鎖定 actor、idempotency key 與 request hash；平行相同請求只建立一個 epoch，重送回傳同一結果，不同 payload 重用 key 拒絕。

此設計解決 Phase 06B-3B 的「30 日後終身鎖死」問題，同時不允許用換裝置、重登入、重建 attempt 或舊備份重抽 RNG。

## 4. 共用規則及可信事件

### 4.1 國策

新增 `shared/policy-rules.mjs`（`dynasty-policy-v1`），`ClientPolicies.html` 改為使用自動產生的 `QingPolicyRules`。單一來源涵蓋：

- 四類國策及正式選項。
- 舊存檔正規化、首次即時生效、後續次年生效及每年限改一次。
- 戰敗民心、戰鬥支出、天災民心／治理成本 modifier。
- 首次取得／收復領土、發展值、銀兩與首次上繳減免。

Workers 新增 `NATIONAL_POLICY_SET`。事件只接受 category／choice，server 檢查白名單與當年變更紀錄；client 不能直接提交倍率、資源 delta 或領土結果。完整多年年結仍受其他未完成依賴阻擋，所以國策狀態為 `partial`，不會單獨取得 verified 資格。

### 4.2 官員手動進修

`shared/person-rules.mjs` 新增 `getMinisterStudyTier()`、`rollMinisterStudyGain()`；原 GAS／Pages／SPA UI 保持相同七次 `Math.random()` 分布，但公式由 shared source 執行。Workers 新增 `MINISTER_MANUAL_STUDY`：

- 只接受 server canonical minister ID。
- server 自行計算本年次數、遞增銀兩成本、challenge 體力成本及文武成長。
- 七個 RNG operation 固定綁定 attempt、sequence、事件類型、minister ID 與 draw index。
- client 不能提交能力增量、費用或 RNG 結果；偽造 ID、額外欄位、資源不足均拒絕。
- 合法結果更新人物歷史峰值；重送仍由事件／batch 冪等機制保護。

### 4.3 支援邊界

`workers/src/trusted-coverage.ts` 是可測安全邊界：

| 系統 | 狀態 | 說明 |
| --- | --- | --- |
| Attempt resume epoch | supported | 同歷程安全續接 |
| 正式初始王朝 | partial | 基礎 core 已可信；特殊取得來源未全實作 |
| 人物核心 | partial | 任命、手動進修、教育、既有可信孕期出生、初始年度老化、基礎繼位 |
| 國策選擇 | partial | 選擇及純 modifier 共用；完整多年套用未完成 |
| 年度結算 | partial | 只驗證來源固定的第一年核心 |
| 科技、物品、皇家寶庫、特殊取得 | blocked | 完整 server reducer 未完成 |
| 懷孕建立、死亡、退休慰留、書院、宮廷危機／宮鬥 | blocked | 跨 UI 佇列與人物狀態機尚未完整抽取 |
| 貪腐、天災、政務、年度隨機事件 | blocked | RNG、事件順序與全部效果尚未形成單一純規則來源 |
| 戰爭、失城／收復、統一、外國勢力 | blocked | 尚不能完整重播合法部署與狀態轉移 |
| 跨域征服、無盡遠征、戰功 | blocked | A／B／C 及歷史峰值尚未完整 server 驗證 |
| verified 排行寫入 | blocked | capabilities 固定 false |

## 5. v1.7.6 battle ledger 與戰爭系統結論

既有 `CodeBattleLedger.js`／`syncRankedAttempts()` 可核對 deterministic roll receipt 的 sequence、seed hash、deployment hash、重送與回溯衝突，GAS 相容測試持續通過。但它不證明：

- client 當時資源、軍力、官員及領土狀態合法。
- 部署選擇符合全部限制。
- 傷亡、失城、收復、統一、外國勢力與遠征獎勵依正式規則套用。
- client 沒有刪除尚未背景補交的 receipt。

因此本階段沒有把 GAS 舊 ledger 當成 Workers 的正式可信事件，也沒有新增 `WAR_RESOLUTION` 白名單。隔離 API 的端到端測試明確驗證偽造 `WAR_RESOLUTION` 回傳 `UNSUPPORTED_TRUSTED_EVENT` 且 sequence 不前進。這是依「避免過度開發」條款做出的安全取捨；若要可信戰爭，仍需先把戰前合法性、battle reducer、戰後領土／資源與 ledger receipt 共同移入 shared pure rules。

## 6. 隔離本機 API 與端到端驗證

`workers/src/local-trusted-api.ts` 只供 test import，production `workers/src/index.ts` 不引用。它同時要求：

- context environment 必須為 `test`。
- 明確本機 fixture header。
- server 端注入的合格 Firebase actor；client 不可自行提交 UID。
- 64 KiB bounded JSON body。

`workers/test/trusted-local-api.test.ts` 完成一條可重現的已支援歷程：建立可信王朝 → begin attempt → 設定國策 → checkpoint → 官員手動進修與 server RNG → checkpoint → 未支援戰爭拒絕 → hard expiry → 同 attempt epoch 續接。驗證結果：sequence／digest／RNG commitment 保留，verified leaderboard row 為 0。

此測試是「已支援事件的完整協定路徑」，不是整個 v1.7.8 所有玩法已可信的聲明。

## 7. 容量、D1 成本與保留策略

可重現結果在 `workers/trusted-phase06b3c-cost-results.json`；均為本機 fixture／理論投影，不是 Cloudflare production telemetry：

- 初始 canonical checkpoint JSON：3,346 bytes。
- gzip 可行性量測：1,356 bytes，比例 0.405；本階段 D1 仍保存未壓縮 JSON，未擅自改 schema 格式。
- 單筆 epoch audit payload：388 bytes。
- 國策／手動進修／第一年核心事件最小 payload：82／57／67 bytes（不含資料列與 index overhead）。
- 10,000 王朝各一份最新 checkpoint：約 33.46 MB；gzip 投影約 13.56 MB。
- 10,000 王朝各一筆 resume epoch：約 3.88 MB；各一個三事件 window 約 2.06 MB。
- resume epoch 無新 checkpoint 約 6 個 logical statements，有 rollover checkpoint 約 7 個；實際 D1 billed rows 仍需部署後 telemetry，不能以本機 statements 直接等同計費。

建議保留「最新可信 checkpoint + 有界爭議／重播 event window + epoch high-water audit + 歷史峰值摘要」，不要永久保存每年完整 snapshot。正式 retention 天數、壓縮 rollout 與容量上限尚未決定；額度耗盡時只停可信服務，普通離線遊玩、Firebase 存檔與 TXT 匯出不得受阻。

## 8. 測試結果

| 驗證 | 結果 |
| --- | --- |
| `npm run verify:production` | 通過；GAS production bundle 1,671,132 bytes |
| `npm run verify:spa` | 通過；case、平台 Adapter、TypeScript、Vite、存檔相容 |
| `npm run verify:workers` | 通過；型別、契約、JWT、安全、D1、trusted protocol、效能 |
| `npm run verify:all` | 通過 |
| `npm run build:pages && npm run verify:pages` | 通過；未部署 |
| `npm run test:shared-rules` | 通過；dynasty／person／policy 與產生後 client 差分一致 |
| `npm run verify:emulator` | 通過；demo project、Rules 排行直寫拒絕、存檔隔離、SPA 瀏覽器回歸 |
| `git diff --check` | 通過 |

本機 Firebase CLI 第一次在全部子測試成功後，因預設設定目錄不可寫而於 update check 回傳 2；以隔離的 writable `XDG_CONFIG_HOME` 重跑後整體 exit 0。這不是 Firestore Rules 或 SPA 測試失敗。CLI 同時提示未來 v16 將要求 Java 25，現有版本仍通過。

實作提交 GitHub Actions [50058857961](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50058857961) 全部通過：Linux `verify:all` 1m16s、Windows GAS／SPA／Workers 3m43s、Firebase Emulator 1m29s。

## 9. 尚未支援與已知風險

- 人物：自然死亡、退休慰留裁決、年度書院、可信懷孕建立、冷宮孕期、宮廷危機、宮鬥案件、完整新朝封存仍未形成完整 server 狀態機。
- 科技／政策／物品：國策選擇已共用；17 項科技進度、56 項物品、皇家寶庫、特殊人物／妃嬪取得與消耗仍需逐項抽成純規則。
- 年度：貪腐、天災、邊境危機、74 筆宮廷事件及其他年度 affair 的候選、RNG、玩家選擇與順序未完成，故第二年及多年結算仍 fail closed。
- 戰爭／遠征：battle ledger 只能當相容輸入，不能單獨核發可信資格；九項排行的戰爭、FOREIGN、ENDLESS、MERIT、CHALLENGE 來源尚未完整 server 驗證。
- schema V3／`dynasty-policy-v1` 仍是未部署 pre-release protocol；正式 preview 前需制定舊本機 D1 fixture 的 migration／清理策略。
- local test API 不是公開 API，也不應掛到 production router。
- 沒有遠端 Workers／D1 telemetry，免費額度數字仍是本機量測與線性估算。

## 10. 是否可進入排行榜前端串接及部署階段

結論分兩部分：

- **可進行**：公開排行榜／王朝詳情／頭像／公告的唯讀前端串接、錯誤降級、SPA 獨立 Pages 預覽準備，以及保持寫入關閉的測試部署規劃。這些 API 契約、身分隔離、D1 查詢與 CI 已具基礎。
- **不可宣稱完成**：可信排行提交、`rankedVerification=true`、`rankedWrites=true` 或把既有／匯入戰績標為 verified。完整多年玩法、戰爭與遠征 reducer 尚未完成。

建議下一階段不要再以「一次完成全部防作弊」阻擋 SPA 上線；應先串接唯讀全球榜與公告並保持可信寫入關閉，再依實際作弊風險／免費額度挑選可維護的 trusted subset。若產品要求九項全部可 verified，則必須另立較長期的 shared reducer 專案，不可在部署階段臨時放寬。

## 11. 保證

本階段沒有修改玩法、平衡、機率、九項計分公式、五槽存檔或下載／匯入格式；沒有啟用廣告、CrazyGames SDK、Cloudflare 遠端資源、Firebase 遠端 Rules 或付費服務。既有 GAS 正式入口與廣告 Pages 網站未替換，普通玩家的離線遊玩與本機／Firebase 存檔不依賴 trusted protocol。
