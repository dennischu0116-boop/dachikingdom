# 《大清帝國》SPA 遷移 Phase 06B-2 報告

## 1. 分支與同步基準

- 作業分支：`migration/spa`；未修改、未合併 `main`，未修改舊 SPA01 Repository。
- 開始及完成實作前重新 fetch：`origin/main` = `2f67eafc88d9860e7febd18bc1ff999522112cc3`，階段起點 `origin/migration/spa` = `0a81f934092273b004e599a561cb4f44ea7630a7`。
- 起點相對 main：領先 22、落後 0 commits；main 沒有新增提交，故本階段不需同步遊戲內容。
- 遊戲版本維持 `v1.7.8`；排行榜規則版本維持獨立的 `dynasty-v1`，未修改玩法、平衡或計分公式。
- 最終提交 SHA：以本文件所在的 `origin/migration/spa` 為準；Git commit 不能在自己的內容中嵌入自己的 SHA，實際 SHA另於完成回報列出。

## 2. 實作範圍與邊界

本階段在 `workers/src/trusted-events.ts` 建立可供後續 API 使用的可信事件 service，但**尚未掛上公開 POST route**。`workers/src/index.ts` 的 `rankedWrites=false` 與 `rankedVerification=false` 維持固定，`/api/v1/leaderboards/submit` 仍回 `UNVERIFIED_RANK_SUBMISSION_BLOCKED`。這避免把示範 reducer 誤當完整遊戲驗證器。

既有 Firebase 五槽存檔、本機自動存檔、TXT／Base64／URL-safe／JSON 匯入、下載與 GAS 短效戰鬥 receipt 均未修改。D1 只保存排行驗證所需的 canonical state、事件、checkpoint 與有界稽核資料，不保存完整一般玩家存檔。

## 3. D1 migration

`workers/migrations/0002_trusted_events.sql` 新增下列表與索引：

| 表 | 用途與主要約束 |
| --- | --- |
| `trusted_dynasties` | server dynasty ID、owner identity、client binding、mode、rules version、固定 challenge config、server initial state；owner + binding 唯一 |
| `trusted_ranked_attempts` | attempt 狀態、sequence、canonical state、RNG secret／commitment、lease、軟／硬期限、CAS version；每王朝最多一個 active attempt |
| `trusted_begin_requests` | begin 冪等鍵、request hash、attempt 對應 |
| `trusted_event_batches` | 1–32 筆批次、request hash、起訖 sequence、完整重送 response |
| `trusted_events` | event ID／idempotency key／sequence 唯一；server before／after digest、正規化 input hash、RNG reference |
| `trusted_checkpoints` | attempt、dynasty、rules version、sequence、server state／digest、前一 checkpoint 鏈結 |
| `trusted_protocol_audit` | 有界 action／reason／sequence／metadata；不存 token、UID、request body 或完整 URL |

測試工具 `workers/test/helpers.ts` 會依檔名順序套用全部 migration；既有 API contract 與效能測試也已改為驗證完整 migration chain，不再只驗證 `0001_initial.sql`。

## 4. Server canonical state

`TrustedCanonicalStateV1` 包含：

- schema version、`dynasty-v1`、standard／challenge mode、固定 challenge config digest。
- 示範資源 `treasury`、`grain`、`army`。
- 可領／已領獎勵、有界的 revenue／maintenance operation cursor、RNG 操作計數、最後 sequence；不在 canonical state 無限累積 operation ID。

`createTrustedDynasty` 先以 `platform + identity namespace + subject` 查找 `player_identities`，驗證 owner 後由 server 建立 dynasty ID 與 initial state。它不接受客戶端存檔作初始可信狀態；相同 binding 只有在 mode、rules version 與 challenge config 完全相同時才可安全重送。

Firebase Project ID 位於 identity namespace，相同 UID 在不同 Firebase 專案仍是不同 owner。匿名 Firebase actor 與 CrazyGames fixture actor 均被拒絕；這不影響其一般離線遊玩能力。

目前 challenge fixture 只接受明確的 `{scenario:"default", difficulty:1}`。這是協定白名單，不是新玩法或平衡設定；正式 challenge 初始狀態仍待 Phase 06B-3 依 GAS 規則實作。

## 5. Attempt 狀態機與恢復

實作函式：`beginTrustedAttempt`、`renewTrustedAttempt`、`resumeTrustedAttempt`、`completeTrustedAttempt`。

```text
server dynasty -> active -> checkpoint -> active -> completed
                         \-> rejected（schema 預留）
                         \-> expired
```

- begin 固定 owner、dynasty、mode、rules version、server initial state、sequence 0、initial checkpoint 與 RNG commitment。
- 同一 actor + idempotency key 的 begin 重送回同一 attempt；不同內容重用 key 回 409。
- partial unique index 保證同一王朝最多一個 active attempt，處理多裝置競爭。
- active lease 示範值為 6 小時，可從最新 sequence 安全續期；hard expiry 示範上限為 30 天。這兩者是目前協定安全界線，**不是正式營運承諾**，上線前應依實際遊玩週期與 Free 額度調整。
- `resumeTrustedAttempt` 只回 server 最新 canonical state；客戶端若指定舊 checkpoint 會收到 `TRUSTED_CHECKPOINT_ROLLBACK_BLOCKED`。
- complete 只關閉 attempt，不寫入排行榜。`rejected` transition、管理與過期清理 job 尚未公開實作。
- GAS `CodeBattleLedger.js` 的短效戰鬥 receipt 沒有被當作多日王朝 attempt，兩者維持不同生命週期。

## 6. Server RNG 與防重抽

- 每個 attempt 使用 `crypto.getRandomValues` 建立 256-bit secret；client 只取得 domain-separated SHA-256 commitment，不取得 secret 或未來亂數序列。
- 每個事件的 RNG reference 使用 HMAC-SHA-256，輸入綁定 attempt ID、sequence、event type、正規化 input hash 與 event idempotency key。
- 相同批次重送直接讀取已保存 response，reference 與 sample 不變；相同 key 改內容回 409，無法藉重送重抽。
- active-attempt 唯一約束、server sequence、最新 checkpoint 與 dynasty binding 共同阻擋換裝置、重建 attempt、讀舊備份或回滾重抽。
- RNG secret 只保存於 D1 attempt row，不輸出至 API、日誌或 audit。正式環境仍應評估 D1 權限、secret retention 與 attempt 結束後的銷毀／封存策略。

低風險操作可在 client 離線累積後以 1–32 筆批次驗證，不必每次向 server 取亂數；但 server 尚未收到並以 reducer 驗證前，該分支不具可信排行資格。RNG commitment、digest 或簽章本身都不能取代合法狀態轉移驗證。

## 7. 事件、批次、checkpoint 與併發

版本化 `TrustedEventInput` 包含 event ID、attempt ID（批次層）、sequence、rules version、event type、正規化 input、idempotency key，以及可選的 client before／after digest。資料庫保存的 before／after commitment 一律由 server canonical state 計算。

`submitTrustedEventBatch` 的安全界線：

- 每批 1–32 筆且正規化內容最多 48 KiB；HTTP 層原有 64 KiB stream 限制仍保留。
- sequence 必須從 server current + 1 連續遞增；跳號、倒退、重複全部拒絕。
- event type 採白名單；未實作事件 fail closed，不會默認合法。
- 先完成整批 validation／reducer，再以單次 D1 `batch` 原子寫入 events、batch receipt、可選 checkpoint、attempt CAS update 與 audit；任一失敗不留下部分事件。
- attempt update 使用 version + bounded lease compare-and-set；同王朝多裝置同時更新時只有一方取得 lease。資料庫中斷後 lease 會立即清除；極端中斷則由 30 秒到期復原。
- 同一 batch key + hash 可安全重送；key 相同而 hash 不同拒絕。
- 每 32 個尚未 checkpoint 的事件自動建立 checkpoint，也可由有界批次要求提前建立。checkpoint 由 server reducer state 產生，不接受 client 自稱可信 checkpoint。

## 8. 本階段 reducer 範圍

| 示範事件 | Server 規則 | 已驗證風險 |
| --- | --- | --- |
| `DEMO_COLLECT_REVENUE` | 只接受 `{cycle}`，server 固定 `treasury +100`、`grain +50` | 客戶端任意 delta、重複 cycle、溢位 |
| `DEMO_PAY_MAINTENANCE` | 只接受 `{cycle}`，server 固定 `treasury -30` | 負數資源、重複 cycle |
| `DEMO_CLAIM_MILESTONE` | 只接受 server state 中可領的 `foundation`，固定 `treasury +50` | 重複領取、不存在獎勵 |
| `DEMO_RNG_AUDIT` | 只接受固定 `sample` 操作，不影響排行資源 | RNG commitment、重送一致性、防重抽 |

這四個 event 只證明 server 實際執行白名單 reducer，而非只檢查 client hash 格式。它們不是完整年度結算、戰爭、人物、遠征或挑戰驗證器，也未接入遊戲 UI。

尚未支援並一律拒絕的遊戲事件：年度結算、政務、國庫／人口／兵力的正式規則、科技／物品／政策、人物能力與生命週期、皇室子嗣、在位年數、隨機事件、內戰／收復／統一、跨域征服、無盡遠征、戰功與挑戰功勳。

## 9. 離線、匯入、回滾與分支政策

- 離線、下載與匯入存檔繼續自由使用；沒有可信歷程时只失去可信排行资格，不阻止遊玩或存檔。
- 合法下載檔不會自動破壞 server 已保存的 attempt；重新連線必須從最新 server sequence／checkpoint 繼續。
- 匯入檔、client digest 或舊備份不能建立 trusted dynasty、覆寫 canonical state 或重置 RNG。
- 客戶端離線產生但 reducer 尚不支援的事件不能補標為可信。玩家可把該分支繼續當 unranked 遊玩，不承諾恢復排行資格。
- 官網 Firebase 與未來 CrazyGames 帳號／存檔仍彼此獨立；只有未來經正式 token 驗證且各自擁有的 dynasty 可進入共用 Workers／D1 排行協定。

## 10. 成本、資料庫成長與保留

原始結果在 `workers/trusted-events-cost-results.json`。這是 2026-12-17 Miniflare 本機 fixture；不含 production network、SQLite page／index overhead、Cloudflare billing telemetry。

### 本機實測與線性估算

- 本機實測：100 dynasties／attempts，每 attempt 8 events、1 checkpoint，共 800 events；欄位 payload 約 576,500 bytes，最近一次 seed 約 10.56 秒。
- 線性估算：1,000 dynasties 約 5,765,000 bytes；10,000 約 57,650,000 bytes。兩者**不是實際建立 1,000／10,000 可信 attempt 的 production 測量**，且未包含 index／SQLite page overhead。
- 既有排行榜效能測試仍實際建立 100／1,000／10,000 dynasty fixture，並使用 keyset index；未因可信事件更新而重寫全榜名次。

| 批次事件數 | 本機 request JSON | 估算寫入列（無 checkpoint／有 checkpoint） |
| ---: | ---: | ---: |
| 1 | 342 bytes | 4／5 |
| 8 | 1,490 bytes | 11／12 |
| 32 | 5,472 bytes | 35／36 |

列數包含 events、batch receipt、attempt CAS update、有界 audit；checkpoint 另加一列。dynasty 建立與 begin 另需 dynasty、attempt、initial checkpoint、begin idempotency 與 audit。D1 實際計費應以正式環境 telemetry 為準。

長期策略尚未固定正式容量或保留天數：checkpoint 可降低恢復時重播量；validated event 可在安全稽核窗口後壓縮為 batch digest／checkpoint 鏈，但在正式 retention、爭議處理與 audit 需求確認前不自動刪除。`trusted_events.prunable_after` 只預留欄位，本階段維持 `NULL`。額度耗盡或 D1 503 時，可信提交暫停並安全重送；一般遊玩、本機／Firebase 存檔及下載不受阻。

## 11. 安全測試結果

`workers/test/trusted-events.test.ts` 涵蓋：

- 匿名與 Mock fixture 拒絕、跨 Firebase Project namespace 隔離、非 owner 操作拒絕。
- 相同 begin 冪等重送、不同裝置並行 begin、每王朝單一 active attempt。
- sequence 跳號／倒退／重複、事件 ID／operation 重複、未支援事件與任意 client delta 拒絕。
- 負數資源、重複領獎、偽造 expected state digest／after digest 拒絕。
- RNG 同請求重送一致、不同內容重用 idempotency key 拒絕。
- 舊 checkpoint 回滾、錯誤 sequence 續期、completed attempt 再提交拒絕。
- 平行同批次只允許一方 CAS，逾時情境的相同內容重送讀取既有 response。
- 批次第二筆失敗時零筆落庫；以 SQLite abort trigger 模擬資料庫中斷時 attempt 仍停在原 sequence、無 batch receipt。
- 正式 verified leaderboard row 維持 0；既有 API contract 額外斷言 `rankedWrites=false` 與 `rankedVerification=false`。

既有 `mapDatabaseError` 的 quota／capacity 降級、HTTP 無 Content-Length 大本文、JWT 偽造／過期／異常欄位、JWKS fail closed、Firestore 直接排行寫入拒絕仍由 Phase 06B-1 與 Emulator 測試回歸。

## 12. 測試與 GitHub Actions

| 驗證 | 結果 |
| --- | --- |
| `npm run typecheck:workers` | 通過 |
| `npm run test:workers` | 通過；既有 API／JWT／排行契約 + 新 trusted event security tests |
| `npm run test:workers:performance` | 通過；既有 100／1,000／10,000 排行 fixture + 新可信事件成本 fixture |
| `npm run verify:workers` | 通過 |
| `npm run workers:migrate:test` | 通過；Wrangler 本機依序套用 `0001`、`0002` 共 48 commands，未使用 `--remote` |
| `npm run verify:production` | 通過；v1.7.8 GAS production bundle 1,650,853 bytes |
| `npm run verify:spa` | 通過；case、平台契約、22 fragments、TypeScript、Vite build |
| `npm run test:platform` | 通過；GAS、Web、Offline、CrazyGames Mock adapter |
| `npm run verify:emulator` | 通過；本機 Auth／Firestore Rules、排行寫入拒絕與桌面／手機 SPA 流程。執行環境需將 `XDG_CONFIG_HOME` 指向可寫暫存目錄，僅解決 Firebase CLI 更新檢查權限，不改測試內容 |
| `npm run build:pages && npm run verify:pages` | 通過；僅驗 GAS／Pages 舊版相容、AdSense guards 與 proxy isolation，未部署 |
| `npm run verify:all` | 通過；GAS、SPA、Workers 全部串行驗證 |
| `git diff --check` | 通過 |

CI 沿用 `.github/workflows/verify-spa-migration.yml`：Linux `verify:all`、Windows GAS／SPA／Workers／case、Linux Firebase Emulator。實作提交 `02e505fbedf47824b3651b098aa398babcca3a19` 的 GitHub Actions run [50011785355](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50011785355) 全部通過：Linux 1m12s、Windows 2m52s、Firebase Emulator 1m23s。本報告的最終文件提交及其 CI 另以完成回報為準。

## 13. 已知限制與風險

- 新 service 尚未公開為 HTTP endpoint，也未接入 Web Adapter／遊戲事件；這是維持正式排行關閉的刻意邊界。
- 示範 reducer 不涵蓋任何完整正式玩法；不能用它核發 verified 成績。
- D1 lease／transaction 已在 Miniflare 驗證，但真實 edge 多 isolate、D1 延遲與故障模式尚未實測。
- RNG secret 需要正式 retention／刪除與 D1 權限政策；commitment 不等於完整防作弊。
- `rejected`／expired 清理、audit 壓縮、event retention、checkpoint integrity maintenance 尚未建立排程。
- 長期離線分支若包含未知或已清理且無法證明的事件，可能永久失去該 attempt 排行資格；普通遊玩仍保留。
- CrazyGames 正式 Game ID／token fixture／SDK 尚不存在，仍 fail closed。
- 第四階段人工待辦仍保留：第二個真實 Google 帳戶隔離、真實公告管理員 CRUD、真實系統層斷網後復原。

## 14. Phase 06B-3 建議順序

1. 以 GAS fixture 凍結正式初始王朝、challenge debuff、年度結算與資源規則，將示範 resource reducer 替換／並行為正式 versioned event types。
2. 實作人物／子嗣／在位／科技／物品／政策 reducer 與歷史峰值；用 GAS 與 server reducer 做差分 fixture。
3. 實作戰爭、v1.7.6 battle ledger、跨域征服、無盡遠征與戰功 reducer；server RNG 綁定戰前選擇及規則 catalog version。
4. 建立 test-only HTTP route／client transport，先在本機端對端驗證 begin、批次、恢復、complete；production routing 仍保持 disabled。
5. 完成 expired／rejected transition、retention／compaction、稽核與 secret lifecycle，測量真實 D1 preview 環境前仍不部署。
6. 建立 complete 後的九項 score derivation 與峰值 transaction，但先寫入隔離 fixture 表，不接正式 leaderboard。
7. 完整 reducer、回放、故障與成本驗收後，另行安全審查是否能開啟 `rankedVerification`；`rankedWrites` 必須再經獨立階段授權。

## 15. 保證

本階段未部署 Workers／D1／Pages，未建立遠端 D1 或 Cloudflare 專案，未部署 Firebase Rules／Indexes，未接觸正式玩家資料，未啟用付費服務，未修改五槽存檔與匯入／下載格式，未修改遊戲玩法、平衡與排行榜計分公式，未整合正式 CrazyGames SDK，未啟用廣告或廣告獎勵。
