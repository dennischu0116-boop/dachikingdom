# 共用 i18n 維護指南

更新日期：2026-12-22（Asia/Taipei）

## 架構

- 正式繁中來源：既有 HTML fragments、Bridge 與入口程式。
- 雙語 catalog：`shared/i18n/catalog.json`。
- 人工核定核心詞彙：`shared/i18n/overrides.json`。
- 人工審閱句子修正：`shared/i18n/reviewed-corrections.json`；用於修正具上下文的教學、規則、事件及歷史名稱，不取代繁中正式來源。
- 顯示層產物：`ClientI18n.html`，由 `scripts/i18n-runtime-generator.mjs` 產生，不手改。
- JSX 顯示轉換：`scripts/i18n-babel-plugin.mjs`；GAS 與 SPA／CrazyGames 使用同一來源。
- 支援語系：`zh-TW`、`en`。官網／GAS 自動模式預設繁中；CrazyGames 讀 `SDK.user.systemInfo.locale`，不支援時回退英文。

語言偏好存於 `qing_player_preferences_v1.language` 及相容的 `qing_language_v1` 顯示鍵，只影響 UI。切換語言不得改寫 `qing_saveData`、五槽 payload、人物／物品識別碼或排行榜資料。

## 新增或修改玩家文字

1. 在原本 fragment／TypeScript 中維持繁體中文正式來源，不複製一套英文玩法程式。
2. 對動態句使用完整句型，不用中文片段拼英文；執行期參數會以 `{{0}}`、`{{1}}` 契約檢查。
3. 將重要術語的人工英文加入 `shared/i18n/overrides.json`；完整句子的人工修正加入 `shared/i18n/reviewed-corrections.json`。
4. 執行 `npm run i18n:update`。若有新文字而未提供翻譯，指令會 fail closed；大量初始翻譯所用的本機模型不是 runtime 依賴，也不會進入 build。
5. 執行 `npm run verify:i18n`，再跑目標平台建置與瀏覽器測試。
6. 人工檢查繁中、英文、桌面、手機及 iframe；特別留意按鈕、表格、人物卡、教學與彈窗溢位。

## CI 防線

`verify:i18n` 會檢查：

- 缺少／重複訊息 ID。
- 缺少英文或英文殘留漢字。
- `{{n}}` 動態參數集合不一致。
- catalog 與原始碼漏項／過期項。
- 核心品牌及語言選單詞彙。
- 已知模型殘句、錯置的現代國名／人名、未預期音效符號及異常縮短的長篇翻譯。
- 文治、武力、萬等容易被誤判為姓名或英文單字的上下文錯譯。

`verify:crazygames` 另檢查英文 bootstrap、SDK locale、平台靜音、安全區域、Firebase／GAS／AdSense 排除及 build 容量。Playwright 以多個官方常見 iframe 尺寸檢查英文顯示、語言切換、存檔不變與水平溢位。

## 翻譯品質政策

- 自動檢查只能證明覆蓋、參數與建置一致，不能代替母語人工校對。
- v1.7.12 已人工修正 511 筆高風險詞句，並逐段重譯新手教學、官員、科技、皇室、戰爭、外交及遠征等核心說明；其餘 catalog 仍須在 Portal Preview 依實際流程持續人工抽查。
- 重要新手流程、系統名稱、付費／廣告、帳號、存檔衝突與敏感敘事必須人工審閱。
- 玩家自訂文字、歷史自由文字及存檔識別值屬合理排除，不應為了讓掃描器通過而翻譯。
- 若英文可能改變玩法語意，以繁中正式規則及測試為準；不得反向修改遊戲數值迎合翻譯。
- `The Qing Empire` 仍是待 Portal 品牌衝突檢查的暫定英文名稱。

## 回歸清單

```bash
npm run verify:i18n
npm run verify:production
npm run verify:spa
npm run verify:crazygames
npm run verify:all
npm run verify:emulator
git diff --check
```

正式 CrazyGames Preview 還須測試 SDK locale、手動語言優先、重新整理保留、訪客／登入存檔與安全區域；本機 Mock 結果不得標示為真實平台通過。
