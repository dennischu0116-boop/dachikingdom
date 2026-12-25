# 大清帝國日常開發指南

Phase 10 已完成合併；`main` 是唯一正式遊戲來源。`migration/spa` 保留為回復參考，不作日常開發或自動發布來源。

1. 從最新 `main` 建立短期 `feature/*`、`fix/*` 或 `chore/*`；必要時用短期 `release/*` 準備指定平台發布。需求與版本規則見 `AGENTS.md`。
2. 玩法、數值與資源維持單一來源：`Client*.html`、`App*.html`、`shared/*.mjs`、`assets/`。國策與地方巡撫在 `shared/policy-rules.mjs`，年度收入、支出及人口在 `shared/dynasty-rules.mjs`，人物培訓在 `shared/person-rules.mjs`；`scripts/generate-game.mjs` 產生 SPA／CrazyGames React 片段。main 更新這些公式時，以 main 已核准玩法為基準，更新 shared source 並補原版結果 fixture；不可在 Workers 或 HTML 另留一份正式公式。平台身分、存檔與廣告在 `ClientPlatform.html`、`src/firebase/`、`src/crazygames/`、`src/spa/`、`workers/` 及各自的建置設定處理。
3. 玩家可見文字保留繁中正式來源，依 `docs/I18N_GLOSSARY.md` 補英文，執行 `npm run i18n:update` 及 `npm run verify:i18n`。新增機器翻譯須校對國策數值、資源單位、歷史稱謂與長篇教學；修正放在 `shared/i18n/overrides.json`。不要翻譯存檔識別值或玩家輸入資料。
4. 只改受影響檔案。開發中每個提交以 SHA 追蹤；只有準備正式發布新遊戲版本時才依 `AGENTS.md` 調整三段式版本，更新 `package.json`、鎖檔與玩家可見更新說明。`ClientVersion.html` 由建置從 `package.json` 產生，勿手動改版。玩法變動同步修訂玩法文件。
5. 先跑受影響測試；國策與年度公式執行 `npm run test:shared-rules`，其中保留 v1.7.11 正式公式差分 fixture。跨平台規則或發布設定變更跑 `npm run verify:all`、`npm run build:pages && npm run verify:pages`、`npm run verify:emulator`。檢查 `git diff --check`。Mock／Emulator 不代表正式服務人工驗收。
6. 提交 PR，通過 Linux、Windows、Firebase Emulator CI 並完成檢閱後合併。正式發布仍依 `docs/RELEASE_GUIDE.md` 選擇平台、來源 SHA 與人工授權，不由普通 commit 觸發。

五個建置保留各自後端：GAS 和舊 Pages 使用 GAS；新 SPA 使用 Firebase／Workers；CrazyGames 使用 SDK Data；Workers 服務 D1。帳號與五槽存檔不跨平台自動同步。`rankedWrites`、`rankedVerification`、獎勵廣告仍維持關閉，直到另案授權及驗證。
