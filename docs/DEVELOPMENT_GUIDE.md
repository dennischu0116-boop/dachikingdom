# 大清帝國日常開發指南

Phase 10 正式合併完成後，`main` 才是唯一正式遊戲來源。合併前繼續在 `migration/spa` 準備，不把開發分支當成任何平台的自動發布來源。

1. 從最新 `main` 建立短期 `feature/*` 或 `fix/*`；必要時用短期 `release/*` 準備指定平台發布。先閱讀 `AGENTS.md` 的版本確認規則。
2. 玩法、數值與資源維持單一來源：`Client*.html`、`App*.html`、`shared/*.mjs`、`assets/`。`scripts/generate-game.mjs` 產生 SPA／CrazyGames React 片段；不要人工維護第二份公式。平台身分、存檔與廣告在 `ClientPlatform.html`、`src/firebase/`、`src/crazygames/`、`src/spa/`、`workers/` 及各自的建置設定處理。
3. 玩家可見文字保留繁中正式來源，依 `docs/I18N_GLOSSARY.md` 補英文，執行 `npm run i18n:update` 及 `npm run verify:i18n`。不要翻譯存檔識別值或玩家輸入資料。
4. 只改受影響檔案，補版本更新說明。玩法變動同步修訂完整玩法文件；一般版本按 `AGENTS.md` 增加 patch 號。
5. 先跑受影響測試；跨平台規則或發布設定變更跑 `npm run verify:all`、`npm run build:pages && npm run verify:pages`、`npm run verify:emulator`。檢查 `git diff --check`。Mock／Emulator 不代表正式服務人工驗收。
6. 提交 PR，通過 Linux、Windows、Firebase Emulator CI 並完成檢閱後合併。正式發布仍依 `docs/RELEASE_GUIDE.md` 選擇平台、來源 SHA 與人工授權，不由普通 commit 觸發。

五個建置保留各自後端：GAS 和舊 Pages 使用 GAS；新 SPA 使用 Firebase／Workers；CrazyGames 使用 SDK Data；Workers 服務 D1。帳號與五槽存檔不跨平台自動同步。`rankedWrites`、`rankedVerification`、獎勵廣告仍維持關閉，直到另案授權及驗證。
