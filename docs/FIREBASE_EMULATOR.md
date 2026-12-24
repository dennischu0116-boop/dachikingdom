# Firebase Emulator 本機測試

本流程只使用 `demo-dachikingdom-spa`、Firebase Auth Emulator 與 Firestore Emulator，不需要 Firebase 專案、信用卡或 Blaze 方案。Firebase CLI 對 `demo-` Project ID 會阻擋所有未被模擬的 Firebase 服務，避免誤連正式環境。

## 必要環境

- Node.js 22
- npm
- Java 21 或以上
- Chrome、Chromium 或 Edge（執行瀏覽器整合測試時使用）

依賴版本已固定於 `package-lock.json`，包含 Firebase CLI、Rules Unit Testing 與 Playwright。

## 完整自動驗證

Windows PowerShell、Windows 命令提示字元、macOS 與 Linux 均使用相同指令：

```text
npm ci
npm run verify:emulator
```

此指令會依序：

1. 啟動 Auth 與 Firestore Emulator。
2. 執行 Firestore Rules 權限、五槽存檔、衝突、玩家隔離、排行榜與公告測試。
3. 建立 Vite test server。
4. 以 Playwright 執行桌面及手機瀏覽器流程。
5. 清除虛構測試帳號及資料並關閉 Emulator。

瀏覽器測試子程序會明確注入 `demo-dachikingdom-spa` 與 Emulator 連線參數，優先於 `.env.test.local`。因此即使本機同時保存真實 Spark 測試專案設定，`npm run verify:emulator` 也不會連到該專案。

首次執行 Firebase CLI 會下載免費的 Firestore Emulator JAR；之後會使用本機快取。

## 手動開發

第一個終端機：

```text
npm run emulators:start
```

第二個終端機：

```text
npm run dev:spa:test
```

預設服務：

- SPA：Vite 顯示的本機網址
- Auth Emulator：`127.0.0.1:19099`
- Firestore Emulator：`127.0.0.1:18080`
- Emulator UI：`127.0.0.1:4000`

若上述連接埠被其他程式占用，請先關閉既有測試程序；不要把 `.env.test` 改成正式 Firebase 連線資料。

## 模擬登入與真實 Google OAuth

Emulator 模式的「使用 Google 帳號登入」會使用 `loginWithEmulatorGoogle()` 建立虛構 Google provider 身分。此流程只驗證遊戲 UI、Firebase Auth 狀態、Firestore Rules 與資料流程，不代表真實 Google OAuth 已通過。

真實 Google OAuth 必須另外準備獨立的 Firebase Spark 測試專案，並完成：

1. 啟用 Firebase Authentication 的 Google provider。
2. 將測試網址加入 Authorized domains。
3. 建立不納入版控的 `.env.test.local`。
4. 設定真實 Web app config、`VITE_FIREBASE_USE_EMULATORS=false`，並讓 `VITE_FIREBASE_PROJECT_ID` 與 `VITE_FIREBASE_EXPECTED_TEST_PROJECT_ID` 相同。
5. 測試 Project ID 必須含 `test`、`dev`、`staging`，或以 `demo-` 開頭，且不得等於 `VITE_FIREBASE_PRODUCTION_PROJECT_ID`。

真實 Google OAuth 設定與結果必須和 Emulator 模擬登入分開記錄。
