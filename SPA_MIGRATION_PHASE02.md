# 《大清帝國》SPA 架構遷移第二階段報告

日期：2026-12-15（Asia/Taipei）  
實作分支：`migration/spa`  
正式 GAS 保留 Tag：`legacy-gas-v1.7.3`

## 1. 基準版本與工作樹

| Repository | 最新 `main` SHA | 遊戲版本 | 實作前狀態 |
| --- | --- | --- | --- |
| `dennischu0116-boop/dachikingdom` | `a3978e93ad7fc23ab7468fe17877a02c8ca29872` | v1.7.3 | 本機與 `origin/main` 一致、乾淨 |
| `dennischu0116-boop/daQingkingdom-spa01` | `600f03df6101a5d402f6152ae6bdc5b3bf873e24` | v1.7.3 | 本機與 `origin/main` 一致、乾淨 |

`legacy-gas-v1.7.3` 固定指向 `a3978e93ad7fc23ab7468fe17877a02c8ca29872`。`migration/spa` 亦由該提交建立；未修改或合併 `main`。

## 2. 完成內容

### 2.1 SPA 建置架構

- `package.json`：保留全部 GAS 指令，加入 Vite、TypeScript、Firebase SDK、PostCSS、React Vite plugin，以及 `dev:spa`、`build:spa`、`verify:spa`、`verify:all`。
- `scripts/generate-game.mjs`：以正式專案根目錄 20 個遊戲片段產生 `src/generated/Game.tsx` 與遊戲 CSS。SPA 不保存另一份可手動修改的遊戲程式，避免舊作業版覆蓋正式內容。
- `scripts/prepare-spa-assets.mjs`：從正式 `assets/` 產生忽略版控的 `.spa-public/assets/`，排除素材製作來源目錄，避免提交第二份大型素材。
- `vite.config.ts`、`tsconfig.json`、`postcss.config.js`、`tailwind.config.js`、`index.html`、`src/base.css`、`src/vite-env.d.ts`：建立 React + Vite + TypeScript SPA 入口與建置設定。
- `.github/workflows/verify-spa-migration.yml`：只在 `migration/spa` 分支及其 PR 執行 `npm run verify:all`；不包含部署步驟。

### 2.2 Firebase Bridge 與 Google 登入

- `src/firebase/bridge.ts` 的 `installFirebaseBridge()` 保留 `google.script.run` 相容介面，提供雲端存檔、排行榜、王朝排行榜、遠征榜與公告方法。
- `src/firebase/bridge.ts` 的 `loginWithGoogle()` 使用 Firebase Auth `signInWithPopup()`；若已有匿名帳號則先使用 `linkWithPopup()`，避免遺失同一瀏覽器的 Firebase 身分。
- `AppState.html` 的 `beginCloudLogin()` 會先偵測 `globalThis.qingFirebase`：SPA 直接呼叫 `loginWithGoogle()`，登入後執行既有 `refreshCloudSlots()`、`restoreCloudBinding()` 與 session 狀態更新；GAS 環境仍走 `getGoogleAuthUrl()`／`consumeCloudLoginHandoff()`，原正式流程未移除。

### 2.3 離線與測試環境隔離

- `.env.example` 預設 `VITE_FIREBASE_ENVIRONMENT=disabled`。沒有 Firebase 設定時 Bridge 不初始化 SDK，公告／排行榜讀取回傳空結果，遊戲仍使用既有 `localStorage` 存檔。
- `.env.test.example` 提供獨立測試設定範本；僅供複製為不納入版控的 `.env.test.local`。
- 測試 Firebase 必須同時符合：
  1. `VITE_FIREBASE_ENVIRONMENT=test`；
  2. `VITE_FIREBASE_PROJECT_ID` 與 `VITE_FIREBASE_EXPECTED_TEST_PROJECT_ID` 完全相同；
  3. Project ID 含 `test`、`dev`、`staging`，或以 `demo-` 開頭；
  4. 若設定 `VITE_FIREBASE_PRODUCTION_PROJECT_ID`，測試 Project ID 不得與之相同。
- 本機開發環境即使設定 `VITE_FIREBASE_ENVIRONMENT=production` 也會停用 Firebase。正式環境僅可在 production build 啟用；本階段未提供或執行部署。
- `firebase.json` 只設定 Firestore rules／indexes 與 Auth、Firestore Emulator，不含 Hosting target；專案也沒有 Firebase 部署指令。
- `firestore.rules` 與 `firestore.indexes.json` 保留作業版的雲端存檔、排行榜、王朝排行榜及公告介面。測試預設使用 Emulator；若需真實 Google 登入，必須使用名稱與設定均通過上述檢查的獨立 Firebase 測試專案。

## 3. 正式遊戲內容保留狀態

- 遊戲版本維持 v1.7.3，未變更版本號、數值、玩法或素材。
- 所有 SPA 遊戲程式均由 `dachikingdom` 根目錄片段生成；沒有把 `daQingkingdom-spa01` 的生成檔或舊片段複製回正式來源。
- `assets/characters`、`assets/audio`、`assets/cinematics`、`assets/cities`、`assets/foreign`、`assets/items` 仍以正式專案內容為唯一來源。
- GAS 的 `build:beta-preview`、`build:gas-production`、`verify:production`、既有 GAS workflows 與 Apps Script 原始檔均保留。

## 4. 回歸測試

### 已通過

| 指令／檢查 | 結果 |
| --- | --- |
| `npm run verify:production` | 通過；包含 56 項御用品、王朝榜、遠征、遠征榜、開場動畫、國策、存檔／雲端完整性及 GAS production bundle 驗證 |
| `npm run verify:spa` | 通過；phase 02 安全檢查、TypeScript、Vite build、Firebase 介面及素材驗證均成功 |
| `npm run typecheck:spa` | 通過 |
| `npm run build:spa` | 通過；Vite 產出 `dist/index.html`、CSS、JS、source map 與六類正式素材 |
| 存檔 codec round-trip | 通過；新版 JSON、Base64、舊 URL-safe Base64／`qing-save:` 前綴均可還原同一份 version 2 測試存檔 |
| 本機 SPA preview smoke test | 通過；`/`、角色 manifest、音效 manifest 皆回應 HTTP 200，音效 manifest 為 production v1.5.4 |
| `git diff --check` | 通過 |

`scripts/verify-spa-phase02.mjs` 另外確認：GAS OAuth fallback 未刪除、Firebase UI wiring 存在、正式 Firebase 本機阻擋存在、Emulator 設定存在、本機存檔 key 未變更、匯入／匯出 handler 與舊存檔 normalization 仍在，以及 v1.7.3 正式遊戲來源未被替換。

## 5. 未完成或尚未實機驗證

1. **真實 Firebase Google 登入**：目前工作區沒有獨立 Firebase 測試專案的 Web config、Authorized Domain 與 Google provider 設定，因此未對外部 Firebase 執行登入。UI-to-Bridge wiring、TypeScript 與建置已驗證；取得獨立測試設定後，應以 `.env.test.local` 執行 `npm run dev:spa:test` 再做實際登入。
2. **Firebase Emulator 的互動式 Auth UI**：已完成設定與程式接線，但本階段未安裝／啟動 `firebase-tools`，也未建立測試玩家資料。
3. **跨瀏覽器長時間遊玩**：本階段完成自動回歸、編譯、建置、HTTP 啟動及存檔 codec 測試，未進行長局人工操作。
4. Cloudflare Workers、CrazyGames SDK、廣告、全球排行榜重製與正式 Firebase／Cloudflare 部署均依限制未開始。

## 6. 資料與部署確認

- 未執行 `clasp push`、Firebase deploy、Cloudflare deploy 或任何正式部署。
- 未連線或寫入正式 Firebase／Firestore；未修改、刪除或建立正式玩家存檔、排行榜與公告資料。
- 未提交 API key、服務帳戶金鑰、OAuth 憑證或 `.env.local`。
- 本階段完成後停止，後續實際 Firebase 登入驗證與第三階段工作需等待下一階段指令。
