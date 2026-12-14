# 《大清帝國》SPA 架構遷移第三階段報告

日期：2026-12-15（Asia/Taipei）
實作分支：`migration/spa`

## 1. 分支與版本基準

| 分支 | 階段開始 SHA | 狀態 |
| --- | --- | --- |
| `origin/main` | `a3978e93ad7fc23ab7468fe17877a02c8ca29872` | 與第二階段相同，沒有新遊戲功能需要同步 |
| `origin/migration/spa` | `1e4aabaa8ef39168cfb2cdffec7789b43733beff` | 工作樹乾淨，由此提交開始第三階段 |

本階段沒有修改或合併 `main`，也沒有變更遊戲版本、玩法、平衡數值或正式素材。

## 2. 架構修改

### 2.1 動態版本一致性

- `scripts/verify-spa-phase02.mjs`、`scripts/verify-build.mjs` 與 `scripts/verify-production.mjs` 改由 `package.json.version` 產生預期 `vX.Y.Z`，再比對 `ClientCore.html`、SPA 生成檔及正式角色／城市 manifest。
- `src/firebase/bridge.ts` 的雲端存檔摘要改由 `package.json` 取得 fallback 遊戲版本，不再寫死 v1.7.3。
- `verify-production.mjs` 保留 v1.7.3 等歷史版本更新說明的存在性檢查；此斷言只確保歷史說明未被刪除，不會阻止未來更新為新版本。
- 音效 manifest v1.5.4 與音效 revision 仍是獨立素材版本，不應跟隨遊戲版本自動改寫，因此保留固定驗證。

### 2.2 Windows 大小寫相容

- GAS 入口維持根目錄 `Index.html`。
- SPA 入口移至 `spa/index.html`，由 `spa/main.ts` 載入生成的遊戲程式。
- `vite.config.ts` 設定 `root=spa`、專案根目錄 `envDir`、原本的 `.spa-public` 素材來源及根目錄 `dist` 輸出；GAS builder 仍只讀 `Index.html`，部署產物結構不變。
- `scripts/verify-case-collisions.mjs` 以 Unicode NFC 及不分大小寫路徑比對檢查所有專案檔案。
- GitHub Actions 新增 `windows-latest` job，執行大小寫檢查、GAS production build 與完整 SPA 驗證。

### 2.3 Firebase Emulator

- 固定 Firebase CLI 15.39.0、Rules Unit Testing 4.0.1 及 Playwright 1.66.0。
- `.env.test` 固定使用 `demo-dachikingdom-spa`、Auth Emulator `127.0.0.1:9099` 與 Firestore Emulator `127.0.0.1:8080`。
- `npm run emulators:start` 提供手動開發環境。
- `npm run verify:emulator` 使用 `firebase emulators:exec`，自動啟動、測試及關閉 Emulator。
- `scripts/test-firebase-emulator.mjs` 建立匿名玩家、兩名 Google provider 玩家及管理員等虛構身分，測試 Rules 後清理連線。
- `scripts/test-spa-browser.mjs` 每次測試先清空 demo Emulator 資料，再建立虛構 Google provider 身分與公告管理員；不使用正式帳號或正式 Firebase。
- Windows、macOS 與 Linux 操作方式記錄於 `docs/FIREBASE_EMULATOR.md`。

### 2.4 模擬 Google 登入

- `loginWithGoogle()` 在 `VITE_FIREBASE_USE_EMULATORS=true` 時改呼叫 `loginWithEmulatorGoogle()`，以 Auth Emulator 的假 Google credential 建立虛構玩家。
- 模擬登入只在 test＋Emulator 安全閘門內可用；正式 build 不會暴露可用的模擬登入方法。
- 加入僅限 Emulator 的 Auth state 與網路中斷測試 hook，用於驗證登入持久化、匿名登出狀態及 Firebase 中斷時的本機行為。
- **此結果只代表 Emulator 模擬 Google provider 通過，不代表真實 Google OAuth 通過。**

## 3. Firestore Rules 結果

### 已修正

原 Rules 只檢查 `request.resource.data.slot` 介於 1～5，攻擊者可使用不同文件 ID 重複建立多份 `slot=1` 存檔，繞過五槽限制。

現在 `validSaveSlot(slotId, slot)` 強制文件 ID `1`～`5` 與資料中的 slot 完全一致；Emulator 已驗證：

- 五個合法槽位可建立。
- 第六槽及任意文件 ID 建立失敗。
- 非 Google provider 無法建立雲端存檔。
- 其他玩家無法讀寫存檔。
- revision 未遞增或 slot identity 改變時更新失敗。

### 保留但尚未重製的風險

1. 全球排行榜及王朝排行榜分數由客戶端產生。Rules 能限制 `authorUid` 與紀錄擁有者，但無法證明分數來自合法遊玩；擁有者仍可用自製客戶端提交誇大的合法格式資料。
2. 排行榜 Rules 尚未採完整欄位 allowlist／型別 schema，只限制關鍵身分、模式與頭像大小欄位。
3. `getDynastyLeaderboard()` 與遠征榜目前會讀取整個 `dynastyLeaderboards` collection，再於客戶端排序；資料量增加後可能碰到 Spark 讀取量及效能限制。

依本階段限制，以上問題已測試並記錄，但沒有重製全球排行榜，也沒有為測試放寬 Rules。

## 4. 自動與瀏覽器測試

### Firebase Rules 整合測試

- 未登入、匿名、一般 Google provider、不同 Google 玩家及管理員權限。
- 五槽新增、讀取、覆蓋、改名、刪除。
- revision 衝突與 slot identity 保護。
- 跨玩家隔離。
- 一般排行榜、九項王朝排行榜資料及遠征資料權限。
- 公開／草稿公告讀取與管理員新增、修改、刪除權限。

### Playwright 實際 SPA 測試

- 桌面與手機 viewport 啟動。
- Emulator 模擬 Google 登入、登出、匿名狀態及重新整理後恢復登入。
- 五槽面板顯示。
- Cloud Bridge 存檔新增、讀取、覆蓋、改名、刪除及 stale revision 衝突。
- version 1 舊存檔透過遊戲匯入 UI 實際載入並繼續遊玩。
- 九項王朝排行榜逐項提交／讀取。
- 遠征排行榜提交／讀取。
- 一般玩家公告管理拒絕、測試管理員公告新增／讀取／刪除。
- 一般模式開局與年度結算。
- 挑戰模式開局及挑戰條件鎖定。
- Firestore 模擬中斷時，本機操作與 `localStorage` 存檔仍可使用，雲端寫入回報錯誤；恢復網路後可繼續。
- 390×844 手機尺寸無水平溢位，系統設定可正常開啟。

### 驗證指令

| 指令 | 本機結果 |
| --- | --- |
| `npm run verify:case` | 通過，無大小寫不敏感路徑衝突 |
| `npm run verify:production` | 通過；GAS production bundle 1,564,944 bytes，原有驗證全數成功 |
| `npm run verify:spa` | 通過 |
| `npm run verify:all` | 通過；依序完成 GAS 與 SPA 全套驗證 |
| `npm run verify:emulator` | 通過；Rules 與 Playwright 測試均成功 |
| GitHub Actions Linux／Emulator／Windows | 通過；Linux `verify:all`、Windows GAS／SPA／大小寫檢查、Emulator Rules／Playwright 均成功 |

首輪遠端驗證：[GitHub Actions run 49355348093](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/49355348093)。

## 5. 真實 Google OAuth 尚需設定

真實 OAuth 未在本階段測試，也不得以 Emulator 結果代替。若要驗證，需要：

1. 一個獨立、名稱含 `test`／`dev`／`staging` 的 Firebase Spark 測試專案。
2. Firebase Authentication 啟用 Google provider。
3. 測試網址加入 Authorized domains。
4. 不納入版控的 `.env.test.local`，包含 Firebase Web app config。
5. `VITE_FIREBASE_USE_EMULATORS=false`，且 Project ID 同時符合 expected test ID、安全命名與 production ID 不相等檢查。
6. 分別記錄 popup／redirect、登出、重新整理 persistence、Firestore Rules 與多玩家隔離結果。

## 6. 限制遵循

- 未部署 GAS、Firebase、Cloudflare 或任何正式版本。
- 未啟用付費服務或 Blaze。
- 未連線、讀取或修改正式玩家資料。
- 未整合 Cloudflare、CrazyGames SDK 或廣告。
- 未重製全球排行榜。
- 未修改遊戲玩法及平衡數值。
