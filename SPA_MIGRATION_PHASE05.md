# 《大清帝國》SPA 遷移第五階段報告

日期：2026-12-16（Asia/Taipei）  
實作分支：`migration/spa`  
正式分支：`main`（未修改、未合併回）  
第四階段基準：`ab10cdfcf5a214d97fee796cb726f8713b5f26f7`

## 1. 結論

第五階段已建立 GAS、官網 SPA、離線模式與 CrazyGames Mock 共用的 `QING_PLATFORM_CONTRACT`。遊戲核心的登入、存檔、排行榜、排行驗證及公告流程已改走 `qingPlatform`；核心不再直接呼叫 `google.script.run`，也不再直接呼叫 `qingCloudGas`。GAS 相容層與 Firebase Bridge 相容介面仍保留，避免既有建置、部署及測試失效。

本階段沒有載入真實 CrazyGames SDK、廣告 SDK 或 Cloudflare Workers；沒有更動排行榜公式、遊戲玩法、平衡數值、Firestore Rules 或正式玩家資料。Firebase 與 CrazyGames Mock 尚無可信任排行驗證時，會明確拒絕排行提交，但不阻止離線遊玩。

## 2. 分支與版本同步

| 項目 | 結果 |
| --- | --- |
| 開始時 `origin/migration/spa` | `ab10cdfcf5a214d97fee796cb726f8713b5f26f7` |
| 開始時 `origin/main` | `3f81d5bf550d271b031e48726034afa3692020b2` |
| 推送前重新抓取的 `origin/main` | `a4781c6e0bd9c335e80c3a739cba422b58f022ad` |
| 新增正式版內容 | `fix: clarify save switching and conflict comparison` |
| 同步方式 | 在 `migration/spa` 以 merge commit `ead3a14088ba0a07d53de84d4e58cc04a71e0077` 合併 `origin/main` |
| 同步結果 | 無衝突；保留新版存檔切換、匯入及比較流程，也保留平台抽象層 |
| 遊戲／工具版本 | v1.7.5；`ClientCore.html` 與 `package.json` 一致 |

`main` 沒有被修改或合併回；原 `daQingkingdom-spa01` 亦未接觸。

## 3. 共用平台介面

共用契約與四個 Adapter 都定義於 `ClientPlatform.html`，同一個 fragment 同時由 `Index.html` 的 GAS 入口及 `scripts/generate-game.mjs` 的 SPA 產生流程載入，不維護兩套不同規格。

| 服務 | 契約方法 | 用途 |
| --- | --- | --- |
| Platform | `supports`、`describe` | 平台 ID、Mock 標記、契約版本與 capability 查詢 |
| Auth | `getConfig`、`login`、`completeLogin`、`logout`、`identity` | 直接登入、GAS handoff、登出及訪客身分 |
| Save | `listCloud`、`loadCloud`、`writeCloud`、`renameCloud`、`deleteCloud`、`readLocalRaw`、`writeLocalRaw`、`removeLocal`、`describeLimits` | 五槽雲端存檔、本機原始存檔及衝突資訊 |
| Leaderboard | `get`、`submit`、`getAvatar`、`getDynasty`、`submitDynasty`、`getDynastyAvatar`、`getExpedition` | 舊榜、王朝九榜、遠征榜及延遲頭像 |
| RankVerification | `beginAttempt`、`status` | 可信任挑戰開始、排行資格與支援狀態 |
| Announcement | `getPublic`、`listAdmin`、`canManage`、`save`、`delete` | 公開公告及管理員 CRUD |
| Ads | `showInterstitial`、`showRewarded`、`claimReward`、`availability` | 插頁、獎勵、取消／失敗／不可用及防重複領取 |
| Assets | `getBase`、`resolve` | 圖片、音效、動畫、城池、外國與道具資源基底 |
| Lifecycle | `on`、`emit`、`start`、`pause`、`resume`、`end`、`snapshot` | 遊戲開始、頁面隱藏暫停、恢復及結束 |

主要實作：

- `createQingGasAdapter()`：唯一允許使用 `google.script.run` 的 `qingGasTransport()`。
- `createQingWebAdapter()`：透過 `qingFirebase.invoke()` 呼叫既有 Firebase Bridge，Google 登入仍使用 `loginWithGoogle()`。
- `createQingOfflineAdapter()`：只依賴 localStorage；排行榜與公告讀取回傳安全空集合，外部寫入明確不支援。
- `createQingCrazyGamesMockAdapter()`：只接受本機 fixture；不載入或假裝正式 SDK，登入與廣告結果均標記為 Mock。
- `QingPlatformError`：統一 `code`、`platform`、`service`、`method`、`supported`、`conflict`、`busy`。
- `installQingPlatform()`：依 `QING_PLATFORM_KIND`、Firebase Bridge 或 GAS 環境選擇 Adapter；無外部服務時選 Offline。

## 4. 平台功能支援矩陣

| 功能 | GAS Adapter | Web Adapter | Offline Adapter | CrazyGames Mock |
| --- | --- | --- | --- | --- |
| 平台辨識／能力查詢 | 支援 | 支援 | 支援 | 支援（`isMock=true`） |
| Auth | GAS Google OAuth handoff | Firebase Google／Emulator Auth | 訪客，不連線 | 虛構使用者 |
| 本機存檔 | 支援 | 支援 | 支援 | 支援 |
| 五槽雲端存檔 | 支援 | Firebase 有設定時支援 | 不支援 | 預設不支援 |
| 排行榜讀取 | 支援 | Firebase 有設定時支援 | 安全空集合 | 僅 fixture |
| 排行榜提交 | 支援 | 阻擋未驗證提交 | 不支援 | 阻擋 Mock 提交 |
| 可信任排行驗證 | GAS 伺服器支援 | 不支援 | 不支援 | 不支援 |
| 公開公告 | 支援 | Firebase 有設定時支援 | 安全空集合 | 僅 fixture |
| 公告管理 | GAS 白名單 | Firestore 管理員文件／Rules | 不支援 | 不支援 |
| 插頁／獎勵廣告 | 不載入，回報 unavailable | 不載入，回報 unavailable | unavailable | 僅測試 completed／cancelled／failed／unavailable |
| Assets／Lifecycle | 支援 | 支援 | 支援 | 支援 |

Web capability 會以 Firebase 是否完成安全設定為準；未設定 Firebase 時自動維持離線遊玩與本機存檔。

## 5. GAS 專屬依賴盤點與遷移結果

### 5.1 已解除的核心直接依賴

- `AppState.html`：Auth、Save、Leaderboard、RankVerification、Announcement 全部改呼叫 `globalThis.qingPlatform.<service>`。
- `AppModals.html`：王朝頭像與平台錯誤提示改用目前 Adapter。
- `ClientShell.html`：`qingCloudGasOnce()` 改委派 `qingPlatform.requestLegacy()`。
- `scripts/verify-spa-phase02.mjs`：持續保證 `AppState.html`、`AppModals.html`、`ClientShell.html` 沒有 `google.script.run`，且 `AppState.html` 不可回退到 `qingCloudGas()`。

### 5.2 刻意保留的相容層

- `ClientPlatform.html` 的 `qingGasTransport()`：GAS Adapter 與 Apps Script RPC 的必要邊界。
- `ClientShell.html` 的 `qingCloudGasOnce()`／`qingCloudGas()`：供尚未盤點到的外部片段或歷史測試相容；目前遊戲核心沒有呼叫者。
- `src/firebase/bridge.ts` 的 `qingFirebase` 與 `google.script.run` shim：現有 Firebase Bridge、第三／四階段瀏覽器測試及歷史 SPA 呼叫相容；新核心改走 Web Adapter。
- `scripts/test-spa-browser.mjs` 直接使用 Bridge shim 是整合測試工具，不是遊戲核心。

### 5.3 仍屬 GAS 後端的服務

以下伺服器函式仍使用 Apps Script 的 `SpreadsheetApp`、`DriveApp`、`PropertiesService`、`LockService`、`Session` 與 `Utilities`，本階段沒有重寫：

- `CodeSave.js`：`listCloudSaves()`、`loadCloudSave()`、`saveCloudGame()`、`renameCloudSave()`、`deleteCloudSave()`、公告函式。
- `程式碼.js`：舊排行榜與遠征排行榜讀寫。
- `CodeDynastyLeaderboard.js`：王朝排行榜讀寫、遷移與合併。
- `CodeBattleLedger.js`：`beginRankedAttempt()`、`qingAttemptCheckRank_()`。

這些依賴已被限制在 GAS Adapter／GAS server 邊界，後續可逐項換成 Workers API，而不再要求遊戲核心知道 `google.script.run`。

## 6. 排行榜契約、驗證與安全缺口

### 6.1 現有方法

| 類型 | GAS 方法／平台方法 | 回傳重點 |
| --- | --- | --- |
| 舊一般／挑戰榜 | `getLeaderboard()`／`leaderboard.get()` | `{ok,data,mine}`；一般八項、挑戰九項資料 |
| 舊榜提交 | `submitLeaderboardScore()`／`leaderboard.submit()` | `{ok,updated}` 或 `{ok:false,error}` |
| 舊榜頭像 | `getLeaderboardAvatar()`／`leaderboard.getAvatar()` | `{ok,kind,value}`，自訂 Base64 僅展開時讀取 |
| 王朝榜 | `getDynastyLeaderboard()`／`leaderboard.getDynasty()` | `{ok,data,mine,total,updatedAt}` |
| 王朝榜提交 | `submitDynastyLeaderboardScore()`／`leaderboard.submitDynasty()` | 接受 version 1 王朝紀錄及 `rankProof` |
| 王朝頭像 | `getDynastyLeaderboardAvatar()`／`leaderboard.getDynastyAvatar()` | `{ok,kind,value}` |
| 遠征榜 | `getExpeditionLeaderboard()`／`leaderboard.getExpedition()` | 依 mode、rulesVersion、difficulty、metric 回傳排行及 mine |
| 排行挑戰 | `beginRankedAttempt()`／`rankVerification.beginAttempt()` | `{ok,sequence,rolls,reused}`；rolls 由 GAS server 產生 |

`CodeDynastyLeaderboard.js` 的 `DYNASTY_RANK_METRICS` 保留 `UNITY`、`TREASURY`、`MINISTER`、`CHILD`、`REIGN`、`FOREIGN`、`ENDLESS`、`MERIT`、`CHALLENGE`。一般模式使用前八項，挑戰模式額外使用第九項；計分公式沒有修改。

### 6.2 v1.7.5 排行驗證

- `AppState.html` 的 `prepareRankedAttempt()` 經 `rankVerification.beginAttempt()` 取得伺服器 rolls，再由 `applyAttemptProof()` 保存 `rankProof`。
- `CodeBattleLedger.js` 以王朝 `dynastyId`、client secret hash、單調 sequence、action key 與 input hash 阻止相同節點改部署重抽及舊備份回滾重抽。
- `CodeDynastyLeaderboard.js` 的 `submitDynastyLeaderboardScore()` 在寫入前呼叫 `qingAttemptCheckRank_()`。
- GAS Adapter 是目前唯一回報 `rankVerification.trusted=true` 的平台。
- Web、Offline、CrazyGames Mock 回傳 `RANK_VERIFICATION_UNAVAILABLE`；Web 的舊榜／王朝榜提交另回傳 `UNVERIFIED_RANK_SUBMISSION_BLOCKED`。
- 玩家可確認後離線繼續，產生的 proof 會是 `eligible:false`，UI 明確顯示新成績不提交，不會用客戶端亂數冒充已驗證成績。

### 6.3 尚未解決的安全缺口

1. GAS 驗證能保護 server rolls、sequence 與重抽，但沒有在伺服器完整重播全部遊戲狀態；王朝分數／快照仍主要由客戶端組合。
2. 舊 `submitLeaderboardScore()` 與 Firestore 排行寫入沒有等同 `rankProof` 的完整可信任驗證。
3. Firestore Rules 能限制身分、欄位、文件所有權與數值範圍，不能證明分數來自合法遊玩；因此 Web Adapter 在可信後端完成前阻擋平台層排行提交。
4. Firebase Bridge 的舊相容 shim 仍可被歷史程式直接呼叫；新核心已不使用，但後續移除前須先盤點外部嵌入頁與測試。
5. CrazyGames Mock 嚴禁寫正式排行；日後正式 Adapter 仍需要獨立 Workers 驗證服務，不能把 Mock 結果升格為正式證據。

## 7. 存檔相容性與擴充點

- 五槽數量、`revision`、`slotIdentity`、`gameId`／`dynastyId` 核對及衝突保護完全沿用。
- localStorage key 仍為 `qing_saveData`；本機自動存檔、切換前復原快照、下載 TXT、Base64／URL-safe／JSON 匯入均保留。
- 存檔 envelope 仍為 version 2；`normalizeRoyalState()` 與既有舊版 migration 未修改。
- `Save.readLocalRaw()`／`writeLocalRaw()`／`removeLocal()` 只是包裝既有原始資料，不改格式。
- `Save.describeLimits()` 回報 `cloudSlots:5`、`localSlots:1`、`indexedDbReserved:true`、`indexedDbMultiSlot:false`、`crossPlatformAutoSync:false`。這只預留未來 IndexedDB 多槽與容量政策，不在本階段改變槽數或自動跨平台同步。
- 最新 `main` 的匯入流程會先完整寫入及保存原網頁進度，成功後才解除雲端綁定並切換；Emulator 瀏覽器測試已同步新文案及流程。

## 8. Ads、Assets 與 Lifecycle

- GAS、Web、Offline 的 Ads Adapter 固定回報 `unavailable`，不載入任何 SDK，也不新增獎勵。
- CrazyGames Mock 可測試 `completed`、`cancelled`、`failed`、`unavailable`；完成獎勵只產生一次性 `claimId`，`claimReward()` 會拒絕重複領取。
- `Assets.resolve()` 統一六類素材基底並拒絕 `..` 路徑；沒有搬移或複製正式素材。
- `AppState.html` 在遊戲建立、結局及頁面 visibility 變化時發送 start／end／pause／resume；目前只提供事件，不控制玩法或播放廣告。
- 音效暫停／恢復可由日後 Adapter 訂閱 Lifecycle；本階段沒有改變現有音效程式。

## 9. 自動測試

| 指令 | 最終本機結果 |
| --- | --- |
| `npm run test:platform` | 通過；契約、GAS/Web/Offline/CrazyGames Mock、服務中斷、安全拒絕、廣告結果、防重複領取、素材與 Lifecycle |
| `npm run verify:production` | 通過；GAS bundle 1,604,085 bytes，v1.7.5 遊戲、排行、rank proof、遠征、素材及存檔完整性 |
| `npm run verify:spa` | 通過；21 fragments、TypeScript、Vite build、Firebase 隔離與靜態素材 |
| `npm run verify:all` | 通過；同步最新版 `main` 後重新執行 |
| `npm run verify:case` | 通過；732 條專案路徑無大小寫衝突 |
| `npm run verify:emulator` | 通過；Rules、模擬登入、登入恢復、五槽 CRUD／衝突、兩玩家隔離、九榜、遠征、公告、舊存檔匯入、年度結算、離線、桌面／手機 |
| `npm run test:firebase:spark` | 通過；Project ID 護欄、Anonymous 建立後刪除、匿名雲端存檔遭拒、公開排行 5 筆、已發布公告 0 筆 |

Emulator 的 Google 使用者是模擬身分，不代表本階段重新做過真實 Google OAuth。第四階段已完成的真實 Google 登入證據仍保留於 `SPA_MIGRATION_PHASE04.md`。

GitHub Actions run [49611775916](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/49611775916) 全部通過：

- Linux `verify:all`：通過（41 秒）。
- Firebase Emulator：通過（2 分 01 秒）。
- Windows 大小寫檢查、GAS build、SPA 驗證：通過（1 分 02 秒）。

## 10. 第四階段剩餘待辦

| 項目 | 本階段狀態 | 完成所需操作 |
| --- | --- | --- |
| 第二個真實 Google 帳戶隔離 | 保留待辦 | 使用者以第二個測試 Google 帳戶登入同一 Spark 測試專案；確認看不到第一個帳戶五槽及私有資料，再建立／刪除自己的虛構槽位 |
| 真實公告管理員 CRUD | 保留待辦 | 專案擁有者安全建立測試 `admins/{uid}` 權限文件，再由該帳戶建立、發布、封存及刪除虛構公告；一般帳戶須被拒絕 |
| 真實系統層斷網 | 保留待辦 | 使用者在本機啟動測試 SPA，於登入後以 OS／瀏覽器網路控制實際斷線；確認本機存檔持續、雲端不誤報成功，恢復後再同步 |
| Firebase Web API Key 限制 | 已補文件，未代操作 | 依 `docs/FIREBASE_WEB_API_KEY_SECURITY.md` 設 HTTP referrer 與 API 限制；由專案擁有者驗證或輪替，禁止輸出實際 Key |

未擅自授予管理權、使用第二個帳戶、切斷使用者系統網路或輪替 Key。

## 11. 後續全球排行榜與 Cloudflare 工作

1. 在 Cloudflare Workers 建立受版本控制的 Platform API，為 Auth token、rate limit、idempotency、schema version 與錯誤碼定義正式契約。
2. 將 `beginRankedAttempt` 的 server RNG、sequence ledger、input hash 與 proof 驗證移至可信後端；secret 不應成為客戶端可偽造的信任根。
3. 讓伺服器依可重播事件或最小充分遊戲證據計算／驗證成績，不接受任意客戶端快照作為最終真相。
4. 為一般八項、挑戰第九項、遠征榜分別定義分區、規則版本、排序、冪等提交與歷史資料遷移。
5. Firebase 與 CrazyGames 必須使用各自的身分及資料命名空間；只共用遊戲內容、公告與排行規格，不自動同步帳號或存檔。
6. 建立管理員 API 與 audit log，公告及排行榜維護操作不得只依前端 UI 隱藏。
7. 完成可信服務後，才把 Web／CrazyGames Adapter 的 `rankVerification` 與 `leaderboardSubmit` capability 打開；先新增 contract test，再移除 Bridge／GAS 相容 shim。

## 12. 限制確認

- 未修改、推送或合併回 `main`。
- 未部署 GAS、SPA、Firebase Hosting、Cloudflare 或 CrazyGames。
- 未啟用 Blaze 或任何付費服務。
- 未讀取、提交或輸出 `.env.test.local`、Web API Key、OAuth token、服務帳戶金鑰。
- 未連線或修改正式玩家資料；Spark 測試只建立並刪除一個虛構 Anonymous 使用者及執行公開讀取／拒絕寫入驗證。
- 未放寬 Firestore Rules、修改玩法、平衡、排行榜公式或既有存檔格式。
- 未載入真實廣告或發放遊戲獎勵。

完成提交及推送後停止，等待下一階段指令。
