# 《大清帝國》SPA 遷移 Phase 06B-3B 報告

## 1. 分支、版本與同步基準

- 作業 Repository：`dennischu0116-boop/dachikingdom`；分支：`migration/spa`。
- 階段開始重新 fetch：`origin/main` = `2f67eafc88d9860e7febd18bc1ff999522112cc3`，起點 `origin/migration/spa` = `4c82a670f3a63feb0f1adc600408d85ebd9b6e38`。
- 起點相對 main 領先 26、落後 0 commits；main 沒有新增提交，故未進行 merge 或 cherry-pick。
- 遊戲版本維持 `v1.7.8`；排行規則版本維持獨立的 `dynasty-v1`。
- 本階段未修改或合併 main、未修改舊 SPA01。最終 commit SHA 與 GitHub Actions run 由完成回報列出；Git commit 無法在自身內容中嵌入自己的 SHA。

## 2. 共用人物規則架構

新增 `shared/person-rules.mjs`（`dynasty-person-v1`），作為人物、皇室及宮廷純規則的單一來源。模組無 DOM、平台 API、`Date.now` 或 `Math.random`，所有隨機值由可信呼叫端注入。

`scripts/shared-rules-generator.mjs` 現在同時將 `shared/dynasty-rules.mjs` 與 `shared/person-rules.mjs` 產生到 `ClientSharedRules.html`，分別暴露 `QingDynastyRules`、`QingPersonRules`。GAS production、Pages、SPA、beta preview 的既有建置流程皆會自動重產，不需人工同步 HTML fragment。Workers 直接 import 相同 ESM。

現有 HTML／React UI 保留漸進式架構，只把下列正式公式改接共用來源：

- `ClientCore.html`：體力上限、繼承忠誠／健康、子嗣天賦與教育、皇室官員辨識、官員／子嗣峰值、舊官員年齡推導。
- `ClientContent.html`：妃嬪技能啟用倍率、固定值與百分比倍率。
- `ClientRules.html`：官員／皇嗣培養成本公式、能力遞減、資質倍率、道具／母系加成、妃嬪年齡／生育值／年度衰退與老年疾病率。
- `AppRoyal.html`：皇嗣培養報價與最終成長。
- `AppState.html`：官員任命體力成本。

沒有改變既有存檔欄位、五槽限制、匯入／下載格式或 UI 流程。

## 3. 已抽取的正式 v1.7.8 規則

| 領域 | 共用函式 | 驗證範圍 |
| --- | --- | --- |
| 皇帝／繼承 | `calculateMaxEnergy`、`calculateSuccessionLoyaltyLossForState`、`calculateSuccessionHealth`、`specialEmperorAnnualGrowth`、`longestEmperorReign` | 年齡、健康、體力上限、繼位忠誠損失、能力遞減／小數累積、歷代最長單一皇帝在位年數 |
| 官員 | `inferMinisterAge`、`settleMinisterYear`、`isMinisterRetiring`、`calculateAppointmentEnergyCost` | 舊檔年齡、年度老化／忠誠、70／73 歲退休規則、任命成本 |
| 皇嗣 | `rollNewChildEducationTalent`、`rollChildEducation`、`calculateRoyalTrainingQuote`、`calculateRoyalTrainingGrowth` | 出生天賦、太傅教育、銀兩／體力、資質、皇儲／妃嬪／道具倍率 |
| 妃嬪 | `getFertility`、`getConsortAge`、`ageConsortForNewYear`、`specialConsortMultiplier` | 舊檔固定推導、40～69 歲生育衰退、70 歲後疾病率、好感與皇后倍率 |
| 出生 | `createRoyalBabyCore` | 性別、資質、文治、武力、甄宓加成、教育天賦；ID 及 RNG 由 server 決定 |
| 歷史峰值 | `updatePersonHistoryPeaks` | `MINISTER`、`CHILD`、單帝 `REIGN`；退休不清除合法峰值 |

`REIGN` 仍以歷代皇帝 `reignYears` 與現任 `year` 的最大值計算，不使用王朝累計 `dynastyYear`。沒有修改 `CodeDynastyLeaderboard.js`、九項計分公式或同分規則。

## 4. 可信人物事件契約

`workers/src/trusted-events.ts` 的本機 service／fixture 白名單新增：

| 事件 | Server 接受的玩家選擇 | Server 自行計算 | 邊界 |
| --- | --- | --- | --- |
| `MINISTER_APPOINTMENT` | 官員 ID、中央／地方職位 | 合法 ID、重複任命、空缺、任命體力成本、challenge／科技／妃嬪倍率 | 尚未包含所有特殊人物／國策依賴，因此不能核發完整可信資格 |
| `CHILD_EDUCATION` | 皇嗣 ID | 合法狀態、當年次數、銀兩／體力成本、RNG 成長、資質／皇儲／妃嬪／道具倍率、峰值 | 只驗證手動太傅培養；皇家書院年度課程仍未完成 |
| `ROYAL_BIRTH` | 到期孕妃 ID | 五個固定 RNG 操作、性別、能力、資質、天賦、server child／royal ID | 可信懷孕建立、冷宮流產風險、賜名與宮廷危機尚未完成；不存在可信孕期時拒絕 |
| `IMPERIAL_SUCCESSION` | 合法繼承人、禪讓旗標、新年號 | 資格、健康、忠誠損失、帝王歷史、單帝在位峰值 | 后妃完整封存、新朝全部衍生欄位與駕崩原因尚未完成 |
| `ANNUAL_PERSON_SETTLEMENT` | 目標王朝年 | 官員／妃嬪／皇嗣老化、忠誠、退休、疾病候選、妃嬪技能快照、峰值 | 僅允許來源固定的初始年度；死亡、書院、宮鬥及其他依賴未完成 |
| `ANNUAL_CORE_SETTLEMENT` | 目標王朝年 | 延續 Phase 06B-3A 的初始年度資源結算 | 人物預結算存在時與其 checkpoint 綁定；第二次年結仍 fail closed |

事件輸入使用精確欄位白名單。客戶端不能傳入能力／年齡／忠誠／資源 delta、出生結果、RNG 結果或歷史峰值。未知人物 ID、額外欄位、未支援職位及未支援事件皆拒絕。

這些 service 未掛公開 POST route；`workers/src/index.ts` 仍固定 `rankedWrites=false`、`rankedVerification=false`，canonical state 的 `verification.fullyVerified` 永遠為 `false`。

## 5. 人物 RNG operation catalog

RNG 由 attempt secret 的 HMAC 派生，domain 固定包含 attempt ID、sequence、正式事件類型及 server operation key：

- `ANNUAL_PERSON_SETTLEMENT`：`minister-loyalty:<server-minister-id>`、`consort-illness:<server-consort-id>`，依 server canonical ID 穩定排序。
- `CHILD_EDUCATION`：`child-education:<server-child-id>`。
- `ROYAL_BIRTH`：固定依序 `birth-gender`、`birth-aptitude`、`birth-civil`、`birth-military`、`birth-talent`。

event ID、batch idempotency key 或輸入序列化格式不在 RNG 選擇權內；相同 attempt／sequence／operation 產生相同樣本，不同 sequence 或 operation 不同。失敗批次不回傳 operation 樣本且不寫 event／checkpoint；D1 batch、lease 與 CAS guard 保留 Phase 06B-3A 的原子回滾。

本階段未把雜湊當作合法性證明：HMAC 只提供不可由 client 選擇的隨機來源，是否可套用及狀態轉移仍由共用規則 reducer 驗證。

## 6. 年度結算相依矩陣

| 人物年度項目 | 本階段 | 未完成依賴／處理 |
| --- | --- | --- |
| 官員老化、忠誠、退休 | 初始年度支援 | 退休裁決 UI、慰留操作、退休後死亡尚未形成完整事件鏈 |
| 皇嗣年齡與成年旗標 | 支援 | 傷病、書院、批次培養與任官後全部年度關聯尚未完成 |
| 妃嬪老化、生育衰退、老年疾病候選 | 支援 | 疾病救治、死亡、冷宮孕期危機與宮鬥尚未完成 |
| 妃嬪年度技能快照 | 支援現存且生效的妃嬪 | 科技全完成的班昭條件需由可信科技狀態提供，現階段不假設成立 |
| 皇帝年齡／健康 | 由 `ANNUAL_CORE_SETTLEMENT` 延續 | 駕崩 RNG、退位完整流程、能力遞減及人物道具事件尚未完成 |
| 子嗣出生 | 只支援已有可信到期孕期的出生核心 | 懷孕建立、流產／救治、命名與完整親屬事件尚未完成 |
| 皇家／官員書院 | 共用成本與能力純函式已抽取 | 年度課程、科技／政策／物品全依賴仍 fail closed |
| 科技、政策、物品、貪腐、天災 | 未支援 | 不允許以固定加成或 client snapshot 替代 |
| 戰爭、遠征、挑戰功勳 | 未支援 | 留待後續 reducer；正式排行寫入保持關閉 |

固定可信 fixture 可測 10／50／100 年人物狀態成長，但不代表完整多年王朝已取得可信排行資格。

## 7. 新舊規則差分與安全測試

`scripts/test-person-rules.mjs` 同時執行正式 ESM、產生後的 GAS／Pages／SPA `QingPersonRules` 及 Workers reducer，覆蓋：

- 繼承忠誠／健康、歷代單帝 `REIGN`。
- 皇嗣教育、出生、RNG 缺失拒絕。
- 官員任命、老化、忠誠、退休、官職清除。
- 妃嬪技能疊加、舊檔年齡／生育值、年度技能快照。
- `MINISTER`／`CHILD` 峰值；退休前 270 點名臣峰值不被既有 250 點歷史值或退休移除覆蓋。
- 偽造人物 ID、額外能力欄位、未支援訓練事件拒絕。
- 同一 RNG operation 可重現；不同 operation／sequence 不同。

`workers/test/trusted-events.test.ts` 另經真實本機 D1 驗證：人物年結 batch 冪等重播、RNG reference 一致、checkpoint 恢復、偽造皇嗣失敗後 sequence 不前進、DB 中斷零落庫、舊 lease／CAS 原子回歸、正式 verified leaderboard row 維持 0。

## 8. 資料容量與免費額度估算

可重現量測在 `workers/trusted-person-cost-results.json`。這是本機 Node JSON payload／fixture 測量，不是 Cloudflare production telemetry，也不含 SQLite page、index、WAL、稽核及網路開銷。

- 初始人物 canonical core：2,951 bytes。
- 單一年度人物事件 request：195 bytes。
- 固定依賴投影 checkpoint：10 年 4,055 bytes（3 名子嗣）、50 年 7,318 bytes（16 名）、100 年 11,614 bytes（33 名）。
- 密集皇嗣 fixture：100 名 28,118 bytes、500 名 130,119 bytes、1,000 名 257,618 bytes。
- 100／1,000／10,000 王朝的 100 年單 checkpoint 線性 payload 投影：約 1.161／11.614／116.14 MB。
- 相同規模各保存一筆年度人物 event：約 0.019／0.195／1.95 MB。

正式設計應保留「最新可信 checkpoint + 有界 event window + 稽核摘要」，而不是永久保存每年完整 snapshot。已死亡人物只保留身分、親屬、帝王紀錄、合法歷史峰值與爭議稽核所需最小資料；本階段不決定 retention 天數、正式容量或付費方案。額度耗盡時可信事件暫停，普通遊玩、本機／Firebase 存檔與下載不受影響。

本階段 canonical JSON 升為 schema V3，增加 `personRulesVersion`、人物結算次數及預結算目標年；既有 D1 欄位已能承載，故不新增 SQL migration。這是未公開、未部署的 pre-release schema；正式 preview 前仍需制定 V2 fixture 清理／轉換策略，不會碰觸玩家存檔。

## 9. 長期王朝與 Attempt 恢復

目前 Phase 06B-3A 的終身 attempt unique lock 確實可能使超過 30 日 hard expiry 的合法長期玩家無法續接；直接建立新 attempt 會破壞防回滾及防重抽，故本階段未放寬。

後續安全方案需新增同一 attempt 歷程內的 resume epoch，而非新建歷程：

1. 以最新 server checkpoint、owner、rules version、sequence 及 RNG commitment 建立續接 lease。
2. 重新登入／換裝置只換 lease，不換 attempt／RNG secret／歷史 high-water。
3. 版本更新若 reducer 不相容，保持暫停並做明確 server migration；不可把 client 存檔升格為 checkpoint。
4. hard expiry 後由 server 封存舊 epoch 並延展同一歷程；舊 checkpoint、舊裝置與舊 lease 永久低於 high-water。
5. 暫時 DB 故障只允許普通離線分支；未驗證事件不承諾恢復可信資格。

此 resume epoch 尚未實作，長期 attempt 是已知阻擋風險。

## 10. 測試結果

| 指令 | 結果 |
| --- | --- |
| `npm run test:shared-rules` | 通過；v1.7.8 dynasty 與 person 差分一致 |
| `npm run verify:production` | 通過；GAS production bundle 1,669,527 bytes |
| `npm run verify:spa` | 通過；case、平台、TypeScript、Vite build、存檔相容 |
| `npm run verify:workers` | 通過；型別、API、安全、可信事件與 100／1,000／10,000 fixture |
| `npm run test:platform` | 通過；GAS、Web、Offline、CrazyGames Mock |
| `npm run build:pages && npm run verify:pages` | 通過；只本機建置，未部署 |
| `npm run verify:emulator` | 通過；Rules 直接排行寫入拒絕、存檔隔離、公告、模擬登入、桌面／手機與離線 |
| `git diff --check` | 通過 |

Emulator 的 `PERMISSION_DENIED` 是預期拒絕測試；使用 demo project，未連線遠端 Firebase。Firebase CLI 顯示未來 v16 將要求 Java 25，目前 Java 版本仍可通過，CI 後續需升級 runtime。

實作提交 `3a0f63e5f41c36059adf4afe0e18efc3b89815b9` 的 GitHub Actions run
[50048535043](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50048535043) 全數通過：
Linux `verify:all` 1m07s、Firebase Emulator 1m36s、Windows GAS／SPA／Workers 3m17s。補記此結果的純文件提交會再觸發一次相同 workflow；最終 SHA 與最終 run 由完成回報列出。

## 11. 尚未支援與已知限制

- 皇帝自然死亡／駕崩判定、退位全部 UI 前置、完整后妃封存及新朝所有衍生欄位。
- 官員慰留裁決、培養的七次獨立判定事件、離職／退休後死亡、特殊人物完整取得來源。
- 可信懷孕建立、冷宮孕期風險、救治、賜名、宮鬥、妃嬪死亡與佳人錄／皇家寶庫取得。
- 皇家／官員書院年度結算、科技、物品、政策、貪腐、天災、政務、戰爭及遠征 reducer。
- 完整多年年度結算與 hard-expiry resume epoch。
- server 可信事件仍未掛公開 API；未做真實 edge 多 isolate、D1 production telemetry 或正式資料測試。
- 第四階段人工待辦仍保留：第二個真實 Google 帳戶隔離、真實公告管理員 CRUD、真實系統層斷網復原。

## 12. Phase 06B-3C 建議順序

1. 完成 attempt resume epoch／hard-expiry 安全續接，先消除長期王朝永久鎖死風險。
2. 抽取官員手動培養、皇家／官員書院年度課程、退休慰留與死亡事件，延續同一 person rules source。
3. 建立可信懷孕、孕期危機、出生、賜名及妃嬪疾病／死亡完整狀態機。
4. 抽取科技、物品、國策與特殊人物／妃嬪的取得來源及年度 modifiers，使人物年度快照完全由 canonical state 推導。
5. 完成駕崩／禪讓／繼位新朝全部欄位與存續 checkpoint，不以新 attempt 重置歷史。
6. 再處理貪腐、天災、政務與其他年度事件，逐步開放第二年、多年增量驗證。
7. 最後接戰爭、戰鬥 ledger、遠征與九項排行峰值；公開 route、`rankedVerification`、`rankedWrites` 仍須另行安全審查。

## 13. 保證

本階段未部署 Workers、D1、Pages、GAS 或 Firebase Rules，未建立 Cloudflare 專案，未接觸正式玩家資料，未啟用付費服務、廣告或 CrazyGames SDK，未修改玩法、平衡、機率、九項計分、五槽存檔或下載／匯入格式。現有 GAS 正式入口與廣告 Pages 網站均未替換。
