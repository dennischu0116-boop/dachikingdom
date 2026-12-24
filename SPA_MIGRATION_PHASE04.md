# 《大清帝國》SPA 遷移第四階段報告

日期：2026-12-16（Asia/Taipei）
實作分支：`migration/spa`
正式分支：`main`（未修改、未合併回）

## 1. 結論

第四階段已在獨立 Spark 測試專案 `daqingkingdom-spa-test` 完成真實 Google OAuth、Firebase Auth、Firestore Rules／Indexes、五槽雲端存檔及公開排行榜／公告讀取驗證。GAS 與 SPA 仍共存，遊戲內容以 `main` v1.7.5 為準；未部署遊戲、未使用付費服務、未連線正式 Firebase，也未修改遊戲玩法或平衡。

`.env.test.local` 僅存在本機且受 `.gitignore` 的 `.env.*.local` 規則排除。報告、測試輸出與 Git 紀錄均不含 Web API Key、OAuth 權杖、電子郵件或其他實際設定值。

## 2. 分支與版本同步

| 項目 | 結果 |
| --- | --- |
| 第一次同步的 `origin/main` | `be5ea0c80e220a80a7ef79b58a558f5ef20d9ec5` |
| 推送前再次同步的 `origin/main` | `3f81d5bf550d271b031e48726034afa3692020b2` |
| 同步前 `origin/migration/spa` | `177e3da` |
| 同步方式 | 由 `migration/spa` 合併最新 `origin/main`，保留雙方修改 |
| 第一次本地同步提交 | `a1b309175ab8f50d0e60dce166503ae1076c2d4b` |
| 遊戲／工具版本 | v1.7.5；`ClientCore.html` 與 `package.json` 一致 |
| `main` | 未修改、未推送、未合併回 |

兩次同步保留 v1.7.4 及 v1.7.5 的正式遊戲修正，並保留 Vite、TypeScript、Firebase Bridge、GAS 建置及驗證能力。素材 manifest 可維持自己的正式素材版本，不再被錯誤要求與遊戲版本完全相同。

## 3. Firebase 本機設定與部署

- 真實測試設定：專案根目錄 `.env.test.local`，`VITE_FIREBASE_USE_EMULATORS=false`。
- 安全護欄同時要求：環境為 `test`、預期 Project ID 與實際 Project ID 都是 `daqingkingdom-spa-test`、Project ID 具測試命名，且不得等於正式 Project ID。
- `scripts/test-firebase-spark.mjs` 會檢查六個 Web App Config 欄位完整性，但不輸出值。
- `.env.test` 與 `demo-dachikingdom-spa` Emulator 流程完整保留。
- 僅執行下列部署，目標明確指定為 `daqingkingdom-spa-test`：

```text
firebase deploy --project daqingkingdom-spa-test --only firestore:rules,firestore:indexes
```

Rules 編譯、發布及 Indexes 部署成功。未部署 Hosting、Functions、SPA 或 GAS。

## 4. 本階段修改

### 4.1 真實 Spark 安全驗證

- `scripts/test-firebase-spark.mjs`
  - `readEnv()`：只讀取被 Git 忽略的本機設定。
  - `requestJson()`：透過既有網路代理呼叫 Firebase REST API，錯誤僅輸出狀態碼或錯誤代碼。
  - `publicCollectionCount()`：驗證王朝排行榜與已發布公告的公開查詢。
  - 建立虛構 Anonymous 使用者、確認其雲端存檔寫入遭 Rules 拒絕，再刪除該測試使用者。
- `package.json`
  - 新增 `npm run test:firebase:spark`。

### 4.2 Emulator 與真實 `.env.test.local` 隔離

實測發現 Vite 的 `.env.test.local` 會覆蓋 `.env.test`。若不修正，執行 Emulator 瀏覽器測試時可能讀到真實 Spark 設定。`scripts/test-spa-browser.mjs` 現在以 `emulatorViteEnv` 明確注入：

- `demo-dachikingdom-spa`
- `VITE_FIREBASE_USE_EMULATORS=true`
- Demo Web App Config
- 當次 Auth／Firestore Emulator host 與 port

`scripts/verify-spa-phase02.mjs` 新增靜態回歸檢查，確保測試啟動器持續覆蓋 `.env.test.local`。這是本階段最重要的持續開發安全修正。

推送前同步 v1.7.5 後，存檔管理對話框改名並新增「檢查備份 → 切換備份 → 保留後切換」安全流程；`scripts/test-spa-browser.mjs` 已同步驗證新流程，同時保留對舊對話框名稱的相容選擇器。

### 4.3 Emulator 連接埠相容性

執行環境的 `8080` 已被平台服務占用，故將只供本機測試的連接埠移至：

- Auth Emulator：`127.0.0.1:19099`
- Firestore Emulator：`127.0.0.1:18080`
- Emulator UI：`127.0.0.1:4000`（不變）

同步更新 `firebase.json`、`.env.test`、`.env.example`、`.env.test.example`、`src/firebase/bridge.ts`、兩個 Emulator 測試腳本與 `docs/FIREBASE_EMULATOR.md`。`scripts/test-spa-browser.mjs` 會優先讀取 Firebase CLI 注入的 Emulator host，避免再次寫死測試連線位置。

## 5. 真實 Firebase 驗證結果

以下「真實」均指 Spark 測試專案 `daqingkingdom-spa-test`，不是 Emulator，也不是正式玩家專案。

| 驗證項目 | 結果 | 備註 |
| --- | --- | --- |
| Google OAuth 登入 | 通過 | 使用者親自在 Google 畫面選擇帳戶；遊戲收到 Firebase Google 使用者 |
| 登出 | 通過 | 雲端槽位立即隱藏，本機進度保留 |
| 重新整理後登入恢復 | 通過 | Auth 狀態恢復；雲端／本機差異仍要求玩家選擇，不會無提示覆蓋 |
| Anonymous Auth | 通過 | REST 建立虛構匿名使用者後立即刪除，確認 provider 已啟用 |
| 五槽新增 | 通過 | 槽位 1–5 均建立虛構測試進度 |
| 讀取與繼續遊玩 | 通過 | 讀取槽位 1 後可繼續操作及同步 |
| 覆蓋／同步 | 通過 | 本機操作後自動同步及手動立即同步成功 |
| 改名 | 通過 | 槽位 1 改名成功 |
| 刪除 | 通過 | 槽位 5 刪除成功；本機進度不受影響 |
| 版本衝突 | 通過 | 以過期 revision 刪除先收到 `CONFLICT`；重新整理後以最新 revision 成功 |
| 玩家資料隔離 | 部分真實通過 | 登出及匿名身分看不到 Google 槽位；匿名寫雲端存檔被拒；第二個真實 Google 帳戶未測 |
| 一般／挑戰王朝榜 | 通過（讀取） | 實際連線可切換；一般八項、挑戰九項控制完整，未完成 25 關的測試紀錄不顯示成績 |
| 遠征榜 | 通過（讀取介面） | 王朝榜的無盡遠征與遠征戰功項目可讀；完整寫入／排序由 Emulator 回歸測試覆蓋 |
| 公告公開讀取 | 通過 | 真實專案目前 0 筆已發布公告，UI 正確顯示「目前沒有公告」 |
| 公告管理員 CRUD | 未做真實寫入 | 測試 Google 帳戶未配置 `admins/{uid}`；未擅自提升權限。管理員 CRUD 由 Emulator 驗證 |

真實 Spark 專案目前保留槽位 1–4 的虛構測試資料與其測試王朝排行榜快照；槽位 5 已刪除。沒有修改或刪除任何正式玩家資料。

## 6. 離線與錯誤處理

- 真實 OAuth 登出後，本機存檔及一般遊玩可繼續使用。
- Emulator 瀏覽器測試以 `setEmulatorNetworkEnabled(false)` 實際中斷 Firestore：本機操作仍會寫入 localStorage，雲端寫入會失敗且不誤報成功；恢復網路後可繼續。
- 未在真實 Spark 連線上以系統層強制斷網；因此真實網路中斷不另標示為通過，功能證據來自同一 Firebase Bridge 的 Emulator 瀏覽器測試。

## 7. 實際用量盤點

本階段沒有啟用 Blaze，所有操作均在 Spark 免費方案。Firebase REST 與 UI 的受控操作如下：

| 類型 | 已觀察操作 |
| --- | --- |
| Authentication | 真實 Google 登入／登出／狀態恢復；虛構 Anonymous 建立 1 次並刪除 1 次 |
| Firestore 成功寫入 | 五槽初建、槽位 1 改名與同步、槽位 5 刪除，以及遊戲正常產生的測試王朝快照 |
| Firestore 拒絕寫入 | 過期 revision 衝突至少 1 次；Anonymous 雲端存檔至少 1 次 |
| Firestore 公開讀取 | `dynastyLeaderboards` 查得 5 筆測試文件；已發布 `announcements` 查得 0 筆；UI 另執行一般／挑戰榜查詢 |

Firebase Console 的日配額圖表可能延遲，Bridge 目前也沒有生產用量計數器，因此不把估算值冒充精確帳務數字。上述是本階段測試可直接證明的最小操作量；均遠低於 Spark 配額。

## 8. 自動驗證

| 指令 | 結果 |
| --- | --- |
| `npm run verify:production` | 通過；GAS production bundle 1,588,808 bytes |
| `npm run verify:spa` | 通過；TypeScript、Vite build、Firebase 檔案與靜態素材通過 |
| `npm run verify:all` | 通過 |
| `npm run verify:case` | 通過；728 條專案路徑無大小寫衝突 |
| `npm run verify:emulator` | 通過；Rules、五槽、衝突、兩玩家隔離、九榜、遠征、公告、離線、一般／挑戰、年度結算、桌面／手機 |
| `npm run test:firebase:spark` | 通過；設定護欄、Anonymous、雲端存檔拒絕、排行榜及公告公開讀取 |

GitHub Actions run [49604713111](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/49604713111) 全部通過：

- Linux `verify:all`：通過（1 分 04 秒）。
- Firebase Emulator：通過（1 分 17 秒）。
- Windows 大小寫檢查、GAS build、SPA build：通過（1 分 48 秒）。

## 9. 已知問題與風險

1. 全球排行榜及王朝排行榜分數仍由客戶端產生；Rules 無法證明分數來自合法遊玩。這是第三階段已確認的架構風險，本階段依限制未重製排行榜。
2. 排行榜仍允許 Anonymous Auth 寫入自己的合法格式紀錄；雲端存檔則正確限制為 Google provider。Emulator 已重現，此階段未放寬或重製 Rules。
3. `getDynastyLeaderboard()`／遠征榜會讀取整個 `dynastyLeaderboards` collection 再於客戶端排序；資料量增加後可能提高 Spark 讀取量。
4. 真實公告管理員 CRUD 尚未驗證，因沒有安全地配置測試管理員文件；不得把 Emulator 管理員測試宣稱為真實 Firebase 通過。
5. 真實跨兩個 Google 帳戶的資料隔離尚未驗證；目前真實證據為登出／匿名隔離，兩個 Google 使用者隔離由 Emulator 覆蓋。
6. Firebase CLI 警告未來第 16 版將要求 Java 25；目前鎖定版本在 Java 21 可通過，日後升級 CLI 前須同步調整 CI JDK。
7. Web API Key 曾顯示在本機編輯／工具畫面。Web Key 不是服務帳戶私鑰且已受 Project ID、Authorized domains、Rules 保護，但建議在第四階段完成後於 Firebase／Google Cloud Console 輪替，以降低不必要暴露風險。

## 10. 驗收與限制確認

- `main` 未修改、未合併、未部署。
- 原 `daQingkingdom-spa01` 未修改。
- 未部署正式遊戲，未啟用付費服務。
- 未提交 `.env.test.local`、Firebase Config、OAuth 權杖或服務帳戶金鑰。
- 未連線或修改正式玩家資料。
- 未放寬 Firestore Rules。
- 未修改玩法、平衡數值或刪除功能。
- 未整合 Cloudflare、CrazyGames、廣告或重製全球排行榜。

完成提交與 `migration/spa` 推送後停止，等待下一階段指令。
