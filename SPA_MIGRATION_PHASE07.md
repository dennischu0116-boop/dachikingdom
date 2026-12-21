# 《大清帝國》SPA 遷移 Phase 07 最終部署與驗收報告

更新日期：2026-12-21（Asia/Taipei）

Repository：`dennischu0116-boop/dachikingdom`

開發分支：`migration/spa`

正式遊戲版本：v1.7.10

本階段狀態：**完成；等待使用者下一階段指令**

## 0. 狀態標記與結論

- **通過**：有遠端查核、自動測試、正式人工驗收或部署紀錄支持。
- **未通過**：已確認不符合驗收條件。
- **尚未查核**：缺少權限、遙測或使用者選擇跳過，未將其誤標為通過。
- **不適用**：目前部署方式沒有該項目。

| 結論 | 狀態 | 說明 |
| --- | --- | --- |
| Phase 07 正式部署 | **通過** | v1.7.10 已部署至獨立 Pages 專案；Workers、D1 與 Firebase production 正常。 |
| Phase 07 人工驗收 | **通過** | 登入／登出／恢復、五槽、第二帳戶隔離、系統斷網及公告管理員 CRUD 均已完成。 |
| GAS 與舊廣告網站保留 | **通過** | 未重新部署或替換既有入口；舊 Pages 仍可用。 |
| 排行安全開關 | **通過** | `rankedWrites=false`、`rankedVerification=false`。 |
| 正式結束 Phase 07 | **通過** | 已完成本階段必要部署及驗收；明列的遙測／Rules 回讀項目由使用者選擇跳過。 |
| 進入 Phase 08 的技術條件 | **通過** | 平台抽象、獨立存檔與共用 API 基礎已就緒；本次未開始 Phase 08。 |

完整可信遊戲歷程與防作弊仍是長期工作，但依既定決策不作為 SPA 官網部署結案條件；未驗證成績仍不得標記為 verified。

## 1. GitHub 與版本狀態

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| `origin/main` 基準 | **通過** | `15ff6a01ec02021784bcfa31450cbbf51ca3a6c8`（v1.7.10） |
| v1.7.9／v1.7.10 同步 | **通過** | 已安全合併至 `migration/spa`，保留 shared rules、Platform Adapter、Firebase 與 Workers 架構。 |
| 正式程式／部署來源 | **通過** | `30434bdc0fd5e66c90b2a44f339ac96fa1325219` |
| 相對 `main` | **通過** | 程式部署 commit 領先 39、落後 0。 |
| 工作樹／未推送程式 | **通過** | 報告更新前乾淨，`migration/spa` 與遠端一致。 |
| CI | **通過** | [GitHub Actions 50663659286](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50663659286) |
| Linux | **通過** | `verify:all` 成功。 |
| Windows | **通過** | case、GAS、SPA、Workers 成功。 |
| Firebase Emulator | **通過** | Rules 與瀏覽器整合測試成功。 |

合併時特別檢查宮廷、邊疆危機、人物公式及深色主題；未把遊戲核心重新綁回 `google.script.run`，也未改變存檔格式、排行榜公式或五槽限制。

本報告所在 commit 為 Phase 07 最終文件 SHA；精確值記錄於最終交付訊息，避免 Git commit 自我引用。

## 2. Cloudflare 正式部署

### 2.1 Pages

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| 正式網址 | **通過** | <https://daqingkingdom.pages.dev/> |
| Pages 專案 | **通過** | `daqingkingdom` |
| 正式 deployment ID | **通過** | `cb28abc4-4a80-4d61-b430-70e9671e8232` |
| Immutable deployment URL | **通過** | <https://cb28abc4.daqingkingdom.pages.dev/> |
| Source | **通過** | `30434bd`，分支 `migration/spa` |
| 部署方式 | **通過** | Direct Upload，production `dist` 經 v1.7.10 build／verify 後上傳。 |
| 建置指令 | **通過** | `npm ci && npm run build:spa`；輸出目錄 `dist`。 |
| Production env | **通過** | Git 忽略的 `.env.production.local` 於本機 build 注入；未提交密鑰。 |
| Preview 隔離 | **通過** | 無 production Preview deployment；未把測試設定混入正式 bundle。 |
| 前一版可回滾 | **通過** | deployment `436ec2ae-b369-4d83-b1ec-fda6a0c00da3`（source `cdeccb2`）仍保留。 |
| 桌面／手機 | **通過** | v1.7.10 正式頁面載入、操作與基本響應式人工／自動 smoke 均通過。 |

### 2.2 Workers API

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| 正式網址 | **通過** | <https://daqingkingdom-api.dennischu0116.workers.dev/> |
| Worker | **通過** | `daqingkingdom-api` |
| 生效版本 | **通過** | `e6e0885c-6b80-413f-a461-6f5c3e5fd20e` |
| Health／D1 | **通過** | `/api/v1/health` 回 200，production database available。 |
| 九項排行榜 capability | **通過** | `UNITY`、`TREASURY`、`MINISTER`、`CHILD`、`REIGN`、`FOREIGN`、`ENDLESS`、`MERIT`、`CHALLENGE`。 |
| CORS | **通過** | 正式 origin 精確限制為 `https://daqingkingdom.pages.dev`。 |
| Firebase allowlist | **通過** | 只允許 `daqingkingdom-spa`。 |
| Mock／CrazyGames production | **通過** | Mock 關閉；CrazyGames 正式驗證未啟用。 |
| 排行寫入 | **通過** | `rankedWrites=false`、`rankedVerification=false`。 |
| 本次是否重部署 | **不適用** | SPA 更新不需要 Workers 變更，因此未重部署。 |

### 2.3 D1

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| Database／binding | **通過** | `daqingkingdom-db`，ID `745b1ff3-4a2d-4015-8d5c-a8e0020fc3c4`，binding `DB`。 |
| Region／replication | **通過** | APAC；read replication disabled。 |
| Migration | **通過** | `0001`～`0004` 已套用，無待處理 migration。 |
| 正式歷史排行／fixture | **通過** | 未匯入，沒有用虛構成績冒充正式資料。 |
| 公告測試清理 | **通過** | CRUD 驗收結束後 `announcements=0`。 |
| 公告稽核 | **通過** | `create=2`、`update=1`、`delete=2`；另有 1 筆受控 `admin.bootstrap`。 |
| 管理員 | **通過** | 1 位啟用中的 `announcement_admin`；未在報告記錄 UID。 |
| Database size | **通過** | 393,216 bytes。 |
| 最近 24h queries | **通過** | reads 90、writes 72。 |
| 最近 24h rows | **通過** | rows read 285、rows written 162。 |

### 2.4 保留入口與方案

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| 舊 Pages | **通過** | <https://dachikingdom.pages.dev/> 保留，未替換。 |
| GAS 正式入口 | **尚未查核** | 本環境沒有可安全辨識的 `/exec` URL；使用者選擇跳過額外人工核對，既有 GAS build／CI 通過。 |
| Cloudflare 方案 | **通過** | 維持 Free；未建立付費服務。 |
| Cloudflare 帳務明細 | **尚未查核** | 使用者選擇跳過 Dashboard 帳務／完整 telemetry 核對；不自行推測金額。 |

## 3. Firebase production 與存檔

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| Production Project ID | **通過** | `daqingkingdom-spa` |
| Test Project ID | **通過** | `daqingkingdom-spa-test` |
| Google 登入／登出 | **通過** | 使用者於正式站人工驗收。 |
| 重新整理恢復登入 | **通過** | 使用者於正式站人工驗收。 |
| 匿名／無帳號遊玩 | **通過** | 不強制登入，普通本機遊玩正常。 |
| Authorized domain | **通過** | `daqingkingdom.pages.dev` 可完成真實 Google 登入。 |
| 五槽新增／讀取 | **通過** | 使用專用測試王朝人工驗收。 |
| 覆蓋／改名／刪除 | **通過** | 使用專用測試王朝人工驗收。 |
| revision／slot identity 衝突 | **通過** | production 人工衝突處理與既有 Emulator 測試通過。 |
| 第二 Google 帳戶隔離 | **通過** | 使用者以第二真實帳戶確認互相看不到對方槽位。 |
| 本機自動存檔 | **通過** | 正式人工與既有回歸測試通過。 |
| 下載／匯入／舊存檔 | **通過** | 格式未變更；既有相容回歸與人工操作正常。 |
| 系統層斷網 | **通過** | 離線遊玩、本機存檔、下載、雲端錯誤處理及恢復同步均通過。 |
| Firestore Rules 安全 | **通過** | owner、Google provider、五槽、revision、slot identity 與排行直接寫入封鎖均由 repository／Emulator 測試覆蓋。 |
| Remote Rules 精確 diff | **尚未查核** | 使用者選擇跳過遠端 Rules／Indexes 與 repository 的精確回讀比對；本次未重新部署。 |
| Firebase 方案 | **通過** | 維持 Spark，未啟用 Blaze。 |
| Firebase 精確用量 | **尚未查核** | 使用者選擇跳過 Console reads／writes／storage／Auth telemetry 核對。 |

仍保留一項非阻斷安全改善：玩家自己的 save document 尚未採完整欄位 `hasOnly`、型別及容量限制。這主要是資料品質與配額風險；不得在沒有舊存檔相容設計前直接收緊 Rules。

## 4. 排行榜與公告

### 4.1 全球排行榜

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| 九項排行榜 API／前端 | **通過** | capability、讀取與前端串接正常。 |
| 分頁／搜尋 | **通過** | Workers 契約、索引及回歸測試通過。 |
| 王朝詳情／頭像／歷史 | **通過** | API 契約、公開欄位 allowlist 與前端降級正常。 |
| historical／verified | **通過** | schema、API 與 UI 明確區分。 |
| 正式歷史資料匯入 | **通過** | 明確未執行；仍須另行取得授權。 |
| 空資料 | **通過** | 正式排行目前可安全回傳空清單。 |
| API 故障降級 | **通過** | timeout、429、503 或斷線不阻止普通遊玩與存檔。 |

### 4.2 公告與管理員

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| 公告公開讀取 | **通過** | production API 與正式 UI 正常。 |
| 第一位公告管理員 | **通過** | 使用者確認後，以 production Firebase 身分受控授權；未保存或輸出 UID。 |
| 新增 | **通過** | production D1 稽核有 `announcement.create`。 |
| 修改 | **通過** | production D1 稽核有 `announcement.update`。 |
| 刪除 | **通過** | production D1 稽核有 `announcement.delete`；測試公告已清空。 |
| 一般／匿名玩家升權 | **通過** | server-side D1 身分與角色檢查；Workers／Emulator 拒絕測試通過，前端無自行授權入口。 |
| 冪等 | **通過** | 新增 idempotency、重送與競爭測試通過。 |

Phase 04 遺留的三項人工測試已全部完成：第二真實帳戶隔離、真實公告管理員 CRUD、真實系統層斷網／恢復。

## 5. 安全性與費用

| 查核項目 | 狀態 | 實際結果 |
| --- | --- | --- |
| Firebase JWT | **通過** | RS256、JWKS、issuer、audience、subject、效期、provider 與 project namespace 檢查。 |
| CORS | **通過** | 只允許正式 Pages origin；不把 CORS 當身分驗證。 |
| Firestore 排行寫入 | **通過** | 直接 create／update／delete 維持封鎖。 |
| D1 管理權限 | **通過** | 只有已綁定且啟用的管理員角色可寫公告。 |
| Mock／fixture production 隔離 | **通過** | production fail closed。 |
| 公開資料 | **通過** | 不回傳 token、email、UID、完整存檔或可信事件內部資料。 |
| 私密資訊 | **通過** | env、Token、API 設定及 UID 未提交 Git；暫存授權 SQL 已刪除。 |
| 429／503／逾時／斷線 | **通過** | UI 顯示可恢復錯誤，不產生無界重試，不阻止遊玩。 |
| Workers requests／CPU／5xx | **尚未查核** | CLI 無完整 telemetry；使用者選擇跳過 Dashboard 核對。 |
| 實際費用 | **通過** | 使用者確認 Cloudflare Free 與 Firebase Spark，沒有啟用付費服務；精確帳單數字未查核。 |

## 6. 遊戲與跨平台相容性

| 功能 | 狀態 | 證據 |
| --- | --- | --- |
| 桌面／手機啟動 | **通過** | v1.7.10 production smoke 與人工操作。 |
| Google 登入與雲端存檔 | **通過** | 正式人工驗收。 |
| 本機／離線存檔 | **通過** | 正式系統斷網人工驗收與 Emulator。 |
| 年度結算 | **通過** | shared rules 差分與完整回歸。 |
| 戰爭／失城收復／遠征 | **通過** | battle ledger、production verification 與回歸。 |
| 皇室／人物／宮廷 | **通過** | v1.7.9 同步後 shared person rules 與完整回歸。 |
| 科技／國策／物品／皇家寶庫 | **通過** | shared policy rules 與 production tests。 |
| 邊疆危機 | **通過** | v1.7.9 正式規則同步與回歸。 |
| 深色主題 | **通過** | v1.7.10 UI 同步與 desktop/mobile smoke。 |
| 舊存檔匯入 | **通過** | 格式未變更；相容回歸正常。 |
| GAS build／Pages build／SPA | **通過** | `verify:production`、`verify:spa`、`verify:all`、Pages verify 與 CI。 |

## 7. 部署回復方式

若 v1.7.10 Pages 發生只與靜態 bundle 有關的嚴重問題，可在 Cloudflare Pages 專案 `daqingkingdom` 將前一個 production deployment `436ec2ae-b369-4d83-b1ec-fda6a0c00da3` 設為 production。該版為 v1.7.8，只作緊急回滾，不應成為後續開發基準。

Workers、D1 與 Firestore Rules 本次沒有重部署，因此 Pages 回滾不需要回滾上述服務。回滾後仍須保持 `rankedWrites=false`、`rankedVerification=false`。

## 8. 尚未完成但不阻擋 Phase 07 結案

1. 完整可信遊戲事件 reducer／正式防作弊尚未完成，排行寫入必須維持關閉。
2. 正式歷史排行榜資料尚未匯入，必須另行取得授權並保留 historical 標記。
3. Firebase remote Rules／Indexes 精確回讀比對由使用者選擇跳過。
4. Workers、Firebase 與 Billing Dashboard 的完整 24h／7d telemetry 由使用者選擇跳過。
5. GAS `/exec` 實際網址本環境無法安全辨識，使用者選擇跳過額外人工核對；自動建置仍通過。
6. Pages 仍採 Direct Upload，尚未建立自動部署；這是後續營運改善，不影響目前正式站。
7. 長期容量、checkpoint retention 與完整防作弊成本仍須在正式排行寫入前重新評估。

## 9. 後續階段條件

### Phase 08：CrazyGames SDK 與上架準備

**可進入，但須使用者另行下達指令。** 已具備共用 Platform contract、CrazyGames Mock、官網與 CrazyGames 獨立帳號／存檔，以及共用唯讀排行榜／公告契約。正式 Game ID、JWT 驗證與 SDK 仍應保持 fail closed，直到 Phase 08 明確實作。

### Phase 09：廣告

本階段不需要申請或啟用 AdSense。新 SPA 網址日後應以獨立網站／自有網域進行 AdSense 審核；CrazyGames 使用其官方廣告 SDK。不得在 Phase 08 前預先載入真實廣告或新增獎勵。

### Phase 10：正式發布與主分支整合

尚未執行。`migration/spa` 不得自行合併回 `main`；合併、主分支策略與正式歷史資料導入須另行授權。

## 10. 本階段變更與停止點

- 安全同步 v1.7.9／v1.7.10 至 `migration/spa`，沒有修改 `main`。
- 完成全部必要自動回歸與 CI。
- 只重新部署 v1.7.10 SPA Pages；保留上一版 deployment。
- 沒有重新部署 Workers、D1 migration、Firestore Rules、GAS 或舊廣告網站。
- 經使用者確認後只建立第一位公告管理員；未修改玩家存檔。
- 公告 CRUD 使用可刪除測試公告，驗收後 production 公告表為空。
- 沒有啟用付費服務、廣告、正式 CrazyGames SDK 或排行寫入。
- Phase 07 至此正式完成；停止作業，不自行進入 Phase 08。
