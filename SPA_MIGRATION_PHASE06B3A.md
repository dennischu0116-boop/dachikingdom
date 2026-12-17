# 《大清帝國》SPA 遷移 Phase 06B-3A 報告

## 1. 分支與同步基準

- 作業分支：`migration/spa`；未修改或合併 `main`，未修改舊 SPA01 Repository。
- 階段開始重新 fetch：`origin/main` = `2f67eafc88d9860e7febd18bc1ff999522112cc3`，階段起點 `origin/migration/spa` = `7c52754942559c3c618a4abdfd02a70fe68ed077`，共同基底即 `origin/main`；起點領先 24、落後 0 commits。
- `main` 沒有新增提交，故不需同步或解衝突。遊戲版本維持 `v1.7.8`，排行榜規則版本維持獨立的 `dynasty-v1`。
- 最終提交 SHA：以本文件所在的 `origin/migration/spa` 為準；Git commit 無法在自己的內容中嵌入自己的 SHA，實際 SHA 與 Actions run 另於完成回報列出。

## 2. 共用規則架構

正式單一規則來源為 `shared/dynasty-rules.mjs`。它是無 DOM、無平台 API、無 `Date.now`、無 `Math.random` 的純 ESM，輸出下列規則：

- 戰役規則版本、年度稅率表、七項 challenge debuff 與 challenge points。
- 貪腐上下限與挑戰下限、名稱正規化。
- 初始 11 名官員、2 省、3 妃嬪，以及正式初始王朝核心狀態。
- 國內年度收入、年度支出、國庫／民心／人口／健康的年度資源轉移。
- 來源固定的初始王朝第一年核心結算 fixture。

`scripts/shared-rules-generator.mjs` 將同一來源產生 `ClientSharedRules.html`。`generate-game.mjs`、GAS production、Pages、beta preview 四條建置路徑都會先重新產生片段；`Index.html` 在 `ClientCore.html` 前載入它。因此 GAS、Pages、SPA 與 Workers 不需人工維護第二份正式公式。

Workers 直接 import 同一 ESM。前端現有 HTML fragments 保留漸進式結構，只將初始資料與年度核心公式改為呼叫共用函式；未全面改寫 UI 或其他遊戲系統。

## 3. 已抽取的 v1.7.8 正式規則

| 規則 | 共用函式／資料 | 既有呼叫端 |
| --- | --- | --- |
| 一般／挑戰設定 | `normalizeChallengeConfig`、`calculateChallengePoints`、`challengeValueFor` | `ClientCore.html`、Workers dynasty 建立 |
| 年度稅率 | `ANNUAL_TAX_POLICIES`、`normalizeAnnualTaxRate`、`getAnnualTaxPolicy` | `ClientCore.html`、`AppState.html` |
| 初始人物與領土 | `defaultMinisters`、`defaultProvinces`、`defaultConsorts` | `ClientCore.html`、`ClientContent.html`、Workers |
| 初始王朝 | `createInitialDynastyCore` | 前端 `INITIAL_STATE`、Workers canonical state |
| 年度國內收入 | `calculateAnnualDomesticIncome` | `AppState.calculateYearlyIncome`、Workers fixture |
| 年度支出 | `calculateAnnualExpenses` | `AppState.calculateAnnualBudget`、Workers fixture |
| 資源轉移 | `settleAnnualResourceCore` | `AppState.nextYear`、Workers fixture |
| 初始年結核心 | `calculateInitialAnnualCore` | 差分測試與 `ANNUAL_CORE_SETTLEMENT` reducer |

收入公式保留人口、民心、稅率、地方發展、總督文治、戶部、科技、國策、特殊人物／妃嬪與 challenge 收入減益；外患、災害與遠征朝貢仍由既有前端函式在共用國內收入之後處理。支出公式保留軍費、新軍、維持倍率、國策、宮廷、官員俸祿、貪腐與書院費用。資源核心保留負債懲罰、年度民心、人口成長、農業改革與健康衰減。

沒有修改數值、機率、計分、五槽限制或存檔匯入／下載格式。前端不保存 `rulesEngineVersion` 新欄位，避免改動既有玩家存檔格式。

## 4. 正式可信初始王朝

`workers/src/trusted-events.ts:createTrustedDynasty` 建立 `TrustedCanonicalStateV2`：

- 後端產生 dynasty ID，綁定已註冊、具可信排行資格的 owner identity。
- Firebase Project ID 位於 identity namespace；相同 UID 在不同 Project 仍是不同 owner。匿名與 CrazyGames fixture 不具可信建立資格，但普通遊玩不受影響。
- 固定 `dynasty-v1`、`dynasty-core-v1`、standard／challenge mode、完整七項 challenge config、points 與 campaign version。
- 年號最多 4 字、帝名最多 16 字，做 NFKC、控制字元、空白與長度正規化；空白名稱拒絕。
- 初始 canonical core 使用實際 v1.7.8 初始值：第 1 年、銀 3000、人口 3000 萬、軍隊 50 萬、民心 70、健康／體力 100、文治／武功 60、貪腐 10%、11 官員、2 省、3 妃嬪、既有科技／物品／政策初始狀態與歷史峰值。
- 一般模式只接受零 challenge config；挑戰模式必須至少一項正式 debuff，未知欄位 fail closed。Phase 06B-2 的 `{scenario,difficulty}` 示範設定已移除。
- 不接受任意客戶端存檔或客戶端 state digest 作為初始可信狀態。

canonical state 永遠保留 `verification.fullyVerified=false` 與尚未支援的依賴清單；本階段結果不能核發 verified 排名。

## 5. 年度結算驗證範圍與相依矩陣

Workers 白名單目前只有 `ANNUAL_CORE_SETTLEMENT`。它只接受 `{expectedDynastyYear:2}`，server 自行從 canonical initial state 計算收入、支出與資源轉移；不接受 client 傳入收入、費用、delta 或結算結果。成功後更新第 2 年、皇帝年齡、銀兩、人口、民心、健康及最高國庫。

| 年度項目 | 前端正式規則 | Workers 本階段 |
| --- | --- | --- |
| 稅率、人口稅、地方收入 | 共用正式公式 | 初始固定狀態可驗證 |
| 軍費、宮廷、俸祿、貪腐、書院 | 共用正式公式 | 初始固定狀態可驗證；書院費固定為 0 |
| 國庫、負債、民心、人口、健康 | 共用正式公式 | 第一年度核心可驗證 |
| challenge 收入／貪腐／民心減益 | 共用正式公式 | 正式七項 config 可驗證 |
| 官員老化、忠誠、退休、訓練 | 既有 `nextYear` | 未支援，fail closed |
| 妃嬪老化、後宮、子嗣、選秀 | 既有 `nextYear`／宮廷系統 | 未支援，fail closed |
| 官員貪腐案件 | `processAnnualCorruption`，含 RNG | 未支援，fail closed |
| 天災、邊境危機、政務奏摺 | 既有事件流程，含 RNG／玩家裁決 | 未支援，fail closed |
| 國策年度效果與救濟 | 既有 policy 流程 | 公式輸入已預留，正式事件未支援 |
| 遠征藩屬朝貢 | `expeditionSubjectTribute` | 未支援，fail closed |
| 年度隨機事件、戰爭、收復 | 多個既有系統 | 未支援，fail closed |

第二次年結會回 `ANNUAL_DEPENDENCIES_UNVERIFIED`。這是刻意安全界線：fixture 可做固定依賴的多年確定性投影，但不得把不完整的多年玩法描述為可信驗證。

## 6. 新舊規則差分與確定性

`scripts/test-shared-rules.mjs` 同時驗證：

1. 凍結的 v1.7.8 初始／年結參考公式。
2. `shared/dynasty-rules.mjs` 正式 ESM。
3. 產生後的 `ClientSharedRules.html`（GAS／Pages／SPA 執行來源）。
4. Workers `reduceTrustedGameEvent`。

覆蓋 standard、challenge、第一年、固定依賴 10／50／100 年投影、負國庫、低體力與挑戰減益。相同初始狀態與輸入的結果一致；standard 初始第一年為收入 961、支出 756、年末銀 3205、人口 3060、民心 70、健康 99。

共用規則引擎本身不讀時間或環境、不使用非穩定排序／遍歷，不產生隨機值。現有完整 `nextYear` 仍有官員、宮廷、死亡、事件等 `Math.random`；那些依賴尚未抽取為 server RNG，因此 Workers 一律拒絕後續正式結算，沒有用簡化結果替代玩法。

## 7. RNG、checkpoint 與併發安全補強

`workers/migrations/0003_trusted_annual_core.sql` 與 service 增加：

- 每個 dynasty 終身最多一個 trusted attempt；completed、rejected、expired 後不能重建 attempt 重置可信歷程或 RNG。
- RNG domain 更新為 attempt ID + sequence +正式 event type；client 改 event ID、idempotency key 或輸入不能為同一操作重抽。確定性年結不消耗或回傳 RNG。
- 失敗批次在 reducer／D1 batch 失敗時不回 RNG response、不寫 event／receipt／checkpoint。
- `trusted_commit_guards` 與 `trusted_commit_assertions` 將 lease token + CAS version 變成 transaction 前置條件；stale CAS 取不到 guard 時，外鍵使同一 D1 batch 整批回滾，避免 events 已寫入但 attempt update 影響零列。
- lease 到期後舊持有者必須重新取得 version；renew／complete 均以 version、lease 與 sequence 檢查。hard expiry 不能續期，且不能另建 attempt 重抽。
- checkpoint 必須符合 attempt 的 rules version、checkpoint sequence，以及同序列時的 state digest；舊 checkpoint 不能覆蓋最新歷程，跨版本誤用 fail closed。

尚未有正式隨機玩法 event；未來必須由 server 白名單操作決定 RNG domain，不允許 client 自選冪等鍵探索結果。部署切換、secret retention 與 attempt 恢復仍需在正式隨機 reducer 完成後再做威脅建模。

## 8. 資料容量、CPU 與免費額度

可重現結果位於 `workers/trusted-annual-cost-results.json`。數值是 2026-12-17 本機 Node／Miniflare 等價序列化測量，不是 Cloudflare production telemetry：

- canonical state：3,339 bytes；initial checkpoint：3,339 bytes；單一年結事件：183 bytes。
- 固定依賴投影的 final core：1 年 2,795 bytes、10 年 2,799、50 年 2,801、100 年 2,804。
- 年年保存完整 checkpoint 的理論 payload：1 年 3,338 bytes、10 年 33,420、50 年 167,200、100 年 334,700；因此正式設計不應無界保留每年完整快照。
- 1／8／32 筆批次 JSON：361／1,649／6,113 bytes；含 checkpoint 的理論 D1 操作列為 7／14／38。8／32 筆只量測 payload／寫入模型，現有正式 reducer仍只接受第一筆年結。
- 以「初始 state + checkpoint + 1 event」線性估算：100／1,000／10,000 王朝約 0.69／6.86／68.61 MB，未含 SQLite page、index、WAL、稽核、production latency 或計費 overhead。

本階段不決定 retention 天數或容量上限。後續應以可信 checkpoint + 有界事件窗口 + 可稽核摘要壓縮，避免保存完整一般存檔或所有永久操作。D1 額度耗盡時可信提交暫停；普通遊玩、Firebase／本機存檔與下載不受影響。

`workers/trusted-events-cost-results.json` 仍是 Phase 06B-2 的示範協定歷史 fixture，不作本階段正式遊戲容量依據。

## 9. 測試結果

| 驗證 | 結果 |
| --- | --- |
| `npm run test:shared-rules` | 通過；舊公式、GAS／Pages 產物、SPA 來源與 Workers reducer 一致 |
| `npm run verify:production` | 通過；GAS production bundle 1,660,218 bytes |
| `npm run verify:spa` | 通過；case、平台契約、TypeScript、Vite build、存檔／登入 wiring |
| `npm run verify:workers` | 通過；typecheck、API／JWT、可信事件、安全與效能 fixture |
| `npm run test:platform` | 通過；GAS、Web、Offline、CrazyGames Mock |
| `npm run build:pages && npm run verify:pages` | 通過；Pages／AdSense guards／proxy 相容，只建置未部署 |
| `npm run workers:migrate:test` | 通過；Wrangler local 套用 `0003`，未使用 `--remote` |
| `npm run verify:emulator` | 通過；Rules 拒絕直接排行寫入、SPA 桌面／手機、模擬登入、存檔、年結與斷線。此受限執行環境需把 `XDG_CONFIG_HOME` 指向可寫 `/tmp`，僅處理 CLI 本機設定權限 |
| `git diff --check` | 通過 |

安全測試另涵蓋：匿名／Mock／跨 Firebase Project／非 owner 拒絕、並行 begin、attempt 終身鎖、sequence 跳號／倒退、未支援事件、偽造 digest、舊 checkpoint、跨版本 checkpoint、舊 lease、CAS 零列整批回滾、DB trigger 中斷、失敗批次零落庫、RNG operation binding，以及 verified leaderboard row 保持 0。

`workers/src/index.ts` 仍固定 `rankedWrites=false`、`rankedVerification=false`。可信 event service 未掛上公開 POST route；沒有正式排行寫入。

實作提交 `3ad2a5eb5c3974e758f644ea767feeaafc4a3d0c` 的 GitHub Actions run [50030950080](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50030950080) 全部通過：Linux `verify:all` 1m13s、Windows GAS／SPA／Workers 3m03s、Firebase Emulator 1m16s。本報告最終文件提交的 SHA 與 CI 另以完成回報為準。

## 10. 已知限制與風險

- Workers 只完成正式初始王朝與初始第一年核心，不是完整年度結算驗證器。
- 人物、宮廷、科技、物品、政策事件、戰爭、遠征與全部隨機事件尚未建立 reducer／server RNG catalog。
- 固定依賴的 10／50／100 年投影只證明純函式確定性與容量，不代表多年王朝可信資格。
- 新的 canonical schema V2 尚未公開、未部署，無需遷移玩家或 Phase 06B-2 示範資料；正式上線前仍需設計 pre-release migration／清理策略。
- D1 CAS 外鍵 transaction 已由 Miniflare、Wrangler local 與故障 fixture 驗證，真實 edge 多 isolate 延遲仍未實測。
- 正式 random event 的 secret lifecycle、部署切換、稽核保留、事件壓縮與爭議處理尚未完成。
- 完整 `nextYear` 仍依賴 client `Math.random`；在這些事件全部 server 驗證前不得開啟可信排行。
- 第四階段人工待辦仍保留：第二個真實 Google 帳戶隔離、真實公告管理員 CRUD、真實系統層斷網復原。

## 11. Phase 06B-3B 建議順序

1. 抽取官員／妃嬪／皇室的年度 aging、忠誠、退休、死亡候選純規則，建立 server RNG operation catalog 與前端差分 fixture。
2. 抽取科技、物品、國策及特殊人物／妃嬪 modifiers；把目前 annual core 的外部數值輸入改為 server canonical state derivation。
3. 實作天災、邊境危機、政務、貪腐案件與玩家裁決事件；每個 RNG 結果綁定 attempt + sequence + server operation key。
4. 完成多人年結依賴後允許第二年與多年增量 checkpoint，建立 expired／rejected 安全續接而不重建 attempt。
5. 再處理戰爭／收復、v1.7.6 battle ledger、遠征、戰功與 challenge 功勳 reducer，逐項對照 `dynasty-v1` 排行峰值。
6. 以隔離 local route 做端對端 begin／batch／resume／complete；公開 route、verified score derivation 與正式 leaderboard 寫入仍留在獨立安全審查階段。
7. 取得真實 Workers／D1 preview telemetry 前不承諾 retention／容量；確認 Free 額度、壓縮、audit 與失敗降級後再評估部署。

## 12. 保證

本階段未部署 Workers、D1、Pages 或 Firebase Rules，未建立 Cloudflare 專案，未接觸正式玩家資料，未啟用付費服務、廣告或 CrazyGames SDK，未修改玩法、平衡、計分公式、五槽存檔或匯入／下載格式，未開啟正式可信排行能力。
