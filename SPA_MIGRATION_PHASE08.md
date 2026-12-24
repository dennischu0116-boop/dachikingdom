# 《大清帝國》SPA 遷移 Phase 08：CrazyGames SDK 整合及上架準備

更新日期：2026-12-21（Asia/Taipei）

Repository：`dennischu0116-boop/dachikingdom`

開發分支：`migration/spa`

遊戲版本：v1.7.11

排行榜規則版本：`dynasty-v1`

本階段狀態：**程式與本機上架準備完成；尚待 CrazyGames Developer Portal、正式 Game ID 與人工預覽驗收**

## 1. 分支同步基準

| 項目 | 結果 |
| --- | --- |
| 開始前 `origin/main` | `15ff6a01ec02021784bcfa31450cbbf51ca3a6c8`（v1.7.10） |
| 開始前 `origin/migration/spa` | `2ae912b54eaa148b1b734825dbca6ac270dc274d` |
| Fetch 後相對 main | 開始時領先 40、落後 0；沒有需要同步的新 main commit |
| Phase 08 實作 SHA | `d6d94c676e550a368458bfff9ac1a71b48217cbd` |
| 遠端部署 | 無；沒有建立 Portal 專案、Game ID 或修改 production 設定 |

Phase 07 官網、GAS、舊 Pages、Workers、D1 與 Firebase production 均未更動。`rankedWrites=false`、`rankedVerification=false` 維持關閉。

## 2. 官方 CrazyGames 規範

本階段依 2026-12-21 查閱的官方文件實作，完整來源及 Portal 操作列於 [docs/CRAZYGAMES_SUBMISSION.md](docs/CRAZYGAMES_SUBMISSION.md)。重點如下：

- 使用 HTML5 SDK v3：`https://sdk.crazygames.com/crazygames-sdk-v3.js`，先 `SDK.init()` 再載入遊戲。
- SDK environment 明確區分 `local`、`crazygames`、`disabled`；非平台失敗時仍可降級為本機離線遊玩。
- Data SDK 為同步 localStorage-like API；登入玩家跨裝置同步，訪客使用本機資料，總容量上限 1 MB。
- 玩家登入須由玩家操作觸發 `showAuthPrompt()`；不自動彈出登入。JWT 約一小時，前端每次受保護請求重新取得，不永久保存。
- gameplay lifecycle 使用 `gameplayStart()`／`gameplayStop()`；單純 focus loss 不自行重複通知。
- 解壓總量上限 250 MB、最多 1,500 檔案；初始下載不超過 50 MB，手機首頁建議 20 MB 內。
- 正式公開金鑰來源是 `https://sdk.crazygames.com/publicKey.json` 的 PEM `publicKey`，不是 JWKS。

## 3. 平台 Adapter 與 SDK 整合

新增正式 `crazygames` Adapter，既有 `crazygames-mock` 完整保留給本機／CI。共用 `QING_PLATFORM_CONTRACT` 沒有另建永久分叉。

| 介面 | 正式 CrazyGames 行為 |
| --- | --- |
| Platform | `id=crazygames`；SDK disabled 時安全降級 |
| Auth | 訪客可玩；按鈕觸發官方登入；短效 JWT 不寫入 storage；平台管理登出／切換 |
| Save | Data SDK 五槽；原 payload、revision、slot identity、匯入／下載格式保持 |
| Leaderboard | 共用 Workers/D1 唯讀九榜、搜尋、分頁、詳情、頭像與歷史 |
| RankVerification | 不支援；fail closed；未驗證成績不提交 |
| Announcement | 共用 Workers/D1 公開讀取；CrazyGames 客戶端不開放管理 UI |
| Ads | 正式 Adapter 已有 callback／暫停／靜音／單次 claim；只允許 local development 測試，production 不呼叫 |
| Assets | 專用相對路徑，適用 Portal iframe／ZIP |
| Lifecycle | start／resume／pause／end 對應 gameplayStart／gameplayStop；忽略純 visibility 通知 |

## 4. 帳號、JWT 與 Workers 安全

- Firebase 與 CrazyGames identity namespace 保持獨立，不自動連結玩家或存檔。
- Global API client 新增可選 `CrazyGames <JWT>` authorization scheme；官網仍使用 `Bearer <Firebase ID Token>`。
- Workers 依官方 PEM 公鑰驗證 RS256 簽章，檢查 `gameId`、`userId`、`exp`、`iat` 及可選 profile 欄位型別。
- 公鑰有一小時快取、併發共用 pending request、30 秒失敗退避；不對每次請求重抓。
- 測試 PEM／JWKS fixture 僅允許 `APP_ENV=test`；production 使用 fixture 會 fail closed。
- 尚未取得 `CRAZYGAMES_GAME_ID` 時所有 CrazyGames 身分 API 回 `CRAZYGAMES_AUTH_NOT_CONFIGURED`；公開排行榜／公告不需登入，仍可讀取。
- Mock token 不得進 production；正式排行寫入仍被拒絕。

## 5. 五槽 Data SDK 與相容政策

- `src/crazygames/bridge.ts` 實作五槽 CRUD、revision／slot identity／game identity 衝突、防跨帳戶誤讀與安全 rename/delete。
- 每槽保存原遊戲 payload 及最小摘要，不修改玩家下載／匯入格式或五槽數量。
- Data SDK 寫入前估算受管理槽位大小，預留 16 KiB；超過 1 MB 前回 `CRAZYGAMES_DATA_LIMIT`，不覆寫舊值。
- 本機自動存檔使用瀏覽器 localStorage，不占用 Data SDK 同步額度；下載、Base64、URL-safe、JSON 匯入及復原保持。
- CrazyGames Data SDK 沒有 Firestore transaction 等級的跨裝置 CAS；revision 防護為 best effort。正式 Portal 驗收需另測同帳戶兩裝置競爭。
- Data SDK 寫入有官方 debounce／最長延遲；使用者結束頁面前的實際同步行為須在 Portal Preview 再驗證。

## 6. 專用建置

| 項目 | 結果 |
| --- | --- |
| 建置指令 | `npm run build:crazygames` |
| 完整驗證 | `npm run verify:crazygames` |
| 輸出 | `dist-crazygames/`（Git ignored） |
| Vite config | `vite.crazygames.config.ts`，`base='./'` |
| SDK | index 先載入官方 v3，再啟動 bridge／遊戲 |
| Firebase | 未 import／未 bootstrap；無 Firebase 登入入口 |
| GAS／Pages transport | generator 從 CrazyGames bundle 移除實作；build verifier 禁止 `google.script.run` 與 `/api/game` |
| AdSense | 未載入 |
| Assets | 共用 `.spa-public`；不複製玩法程式或建立獨立遊戲分支 |

本機 production build 實測：639 檔、54.11 MiB、初始 JS／CSS 1.36 MiB。低於 CrazyGames 250 MB／1,500 檔案及初始 50 MB門檻；實際 Portal CDN 首載仍尚未查核。

本機 Vite Preview 最終桌面 smoke 測得 load event 約 182 ms、10 個資源、瀏覽器回報 transfer 約 518,101 bytes。這只反映同機 loopback、gzip 與 SDK/API fixture，不是正式 CDN 或玩家網路數據；Portal Preview 仍須實測。CrazyGames 首頁不再請求原本的 `transparenttextures.com` 紙張紋理，改由該專用產物的本機 CSS 紋理替代；官網與 GAS 樣式來源不變。

## 7. Lifecycle、音效與廣告測試整合

- App 開始／結束現有 lifecycle 已接正式 Adapter；SDK 呼叫去重。
- 純 visibility pause/resume 不轉送 CrazyGames SDK，避免與平台自己的視窗管理重複。
- 廣告 callback 可在 `adStarted` 觸發 gameplayStop 與平台音效暫停事件，`adFinished`／`adError` 恢復。
- Reward claim ID 只能領取一次；錯誤／取消不核發 reward。
- `VITE_CRAZYGAMES_ADS_TEST_ENABLED` 只有 DEV + local SDK 同時成立才可用；production 永遠 unavailable。
- 本階段沒有 UI 版位、沒有真實廣告請求、沒有新增遊戲獎勵。

## 8. 自動測試結果

| 測試 | 結果 |
| --- | --- |
| Platform contract（GAS/Web/Offline/CG/Mock） | 通過 |
| CrazyGames Bridge／Data SDK 五槽 | 通過 |
| 登入／訪客／auth listener／fresh token | 通過（fixture；不等同真實 Portal） |
| revision／slot identity／帳號隔離 | 通過 |
| 1 MB preflight／保留原檔 | 通過 |
| Lifecycle 去重／廣告停用 | 通過 |
| JWT PEM 簽章／欄位／Game ID／快取 | 通過（本機簽章 fixture） |
| Mock／fixture production 隔離 | 通過 |
| Global API CrazyGames auth scheme | 通過 |
| Dedicated build 檔數／大小／禁用 Firebase、GAS | 通過 |
| Desktop 1365×768 | 通過（本機 SDK stub） |
| Mobile 390×844 | 通過（本機 SDK stub） |
| iframe | 通過（本機 SDK stub） |
| `npm run verify:production` | 通過；GAS v1.7.10 bundle 及正式規則未受影響 |
| `npm run verify:spa` | 通過；Firebase 官網 SPA、存檔與平台 Adapter 回歸成功 |
| `npm run verify:crazygames` | 通過；build、契約、五槽與容量檢查成功 |
| `npm run verify:workers` | 通過；JWT、D1、安全、trusted fail-closed 與效能 fixture 成功 |
| `npm run verify:all` | 通過 |
| `npm run verify:emulator` | 通過；Rules、帳號隔離、SPA 桌面／手機瀏覽器整合成功 |
| `npm run build:pages && npm run verify:pages` | 通過；舊 Pages／AdSense guard 未受影響 |
| `npm run test:crazygames:browser` | 通過；桌面、手機與 iframe |
| `git diff --check` | 通過 |
| Linux／Windows／Emulator GitHub Actions | 通過；[Run 50784198434](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50784198434)，Linux 1m15s、Windows 3m40s、Emulator 1m7s |

瀏覽器 smoke 使用隔離 SDK stub，沒有偽裝成真實 CrazyGames 登入、Data cloud sync 或廣告測試結果。

Firebase CLI 顯示 Java 25 未來相容警告，但目前 Emulator 正常完成；啟動器已使用隔離的暫存設定目錄及 CI 模式，避免使用者 home 更新檢查權限造成假失敗，沒有改動 Firebase Rules。

## 9. 尚需使用者操作

1. 在 Developer Portal 建立 HTML5 遊戲草稿並選擇 Progress Save。
2. 取得正式 Game ID；不在對話、報告或 repository 提供秘密／權杖。
3. 在 Portal Preview 上傳 ZIP，完成真實 SDK、登入、Data SDK、兩帳戶隔離、lifecycle 與行動裝置人工驗收。
4. 確認 Portal 實際 iframe origins 後，另行授權修改 production Workers CORS 與 `CRAZYGAMES_GAME_ID`。
5. 準備 Portal 當下要求的圖示、封面、截圖、遊戲描述、操作說明與隱私資料；現有遊戲素材可重用，但尚未依 Portal 尺寸輸出提交圖。
6. 正式提交審核須另行確認；本階段不提交。

## 10. 阻擋問題與已知風險

- **阻擋正式帳號 API**：尚無 Game ID，Workers 正確 fail closed。
- **尚未驗證**：真實 CrazyGames OAuth/JWT、Data SDK 跨裝置同步、Portal iframe origin／CORS、Portal CDN 首載、官方 App safe area。
- **Data 容量**：完整五槽受 1 MB 共用上限約束；不刪減功能，但大型長期存檔可能要求玩家清理槽位或下載備份。正式 fixture 分布尚待 Portal 測量。
- **多裝置競爭**：Data SDK 無伺服器 transaction，revision 只能降低風險，不能宣稱完全原子。
- **防作弊**：可信 reducer 未完整；排行寫入與驗證繼續關閉，不阻擋唯讀排行榜與上架準備。
- **外部 SDK 可用性**：SDK 載入失敗會降級離線，不阻止普通遊玩；平台帳號／Data cloud 暫不可用。
- **廣告**：只完成 Adapter 測試介面；正式廣告與獎勵策略必須留待 Phase 09。

## 11. 上架準備程度

程式、專用 build、Mock／browser smoke、安全邊界與操作文件已具備 **Portal 草稿上傳與 Preview 驗收條件**。尚不具備正式提交審核條件，原因是 Game ID、production CORS、真實 Portal 身分／Data SDK 測試、提交素材與人工驗收尚未完成。

Phase 08 完成後停止，不自行部署、不提交審核、不進入 Phase 09。

## 12. Phase 08 補充：共用國際化與上架合規

本補充工作沿用既有 Adapter、Firebase／Workers 契約及 CrazyGames 專用建置，沒有建立英文版分支，也沒有變更玩法、公式、存檔格式或遠端服務。

### 12.1 共用 i18n 架構

- `shared/i18n/catalog.json` 是 GAS、Pages、SPA、CrazyGames 共用的 `zh-TW`／`en` catalog；`shared/i18n/overrides.json` 保存人工核定的核心詞彙。
- `scripts/i18n-runtime-generator.mjs` 產生 `ClientI18n.html`；GAS production builder 與 SPA generator 都使用同一產物，不需手動維護兩份公式或 UI。
- `scripts/i18n-babel-plugin.mjs` 將 JSX 靜態文字、動態句型及可及性屬性接入顯示層；長篇教學支援分段翻譯，動態參數以 `{{n}}` 驗證。
- 官網、GAS 與舊 Pages 自動模式預設繁中；CrazyGames 讀取 `SDK.user.systemInfo.locale`，不支援的 locale 回退英文。玩家手動選擇優先並保存於本機偏好。
- 語言切換只改顯示層；瀏覽器測試確認 `qing_saveData` 不變。五槽 payload、人物／物品 ID、排行榜規則及玩家自訂名稱均未改寫。

### 12.2 翻譯覆蓋與品質界線

| 項目 | 結果 |
| --- | --- |
| catalog 訊息 | 7,300（v1.7.12） |
| 支援語系 | `zh-TW`、`en` |
| 缺少英文 | 0 |
| 過期訊息 | 0 |
| 動態參數不一致 | 0 |
| 核心術語 | 已由 `overrides.json` 鎖定；見 `docs/I18N_GLOSSARY.md` |
| 人工修正 | `reviewed-corrections.json` 共 511 筆；新手教學、核心操作、官員、科技、皇室／宮廷、戰爭、外交及遠征長文已重譯 |
| 英文母語／完整遊玩校對 | **尚未完成；阻擋正式送審，不阻擋 Portal 草稿與 Preview** |

初始英文草稿以隔離的本機模型產生；模型、套件及翻譯快取都不在 repository，也不進入 runtime 或 ZIP。v1.7.12 針對已知錯譯完成三輪掃描與人工修正，移除 DPRK、錯置人名、機器翻譯殘句、音效符號及異常縮短內容，並新增 CI 防線。自動驗證與核心流程修正仍不能證明所有支線敘事自然正確；正式提交前必須在 Portal Preview 完整遊玩校對。

### 12.3 CrazyGames SDK 與 UI 合規補強

- Adapter 讀取 `systemInfo.locale`／`applicationType`／`isOfflineMode`，串接 `loadingStart`／`loadingStop` 及平台設定 change listener。
- `game.settings.muteAudio` 優先於玩家音訊偏好；平台靜音與廣告暫停狀態分開保存，不能由遊戲內開關繞過。
- CrazyGames App 安全區域使用 SDK `--safe-area-inset-*`，並以瀏覽器 `env(safe-area-inset-*)` 作 fallback。
- offline mode 不嘗試共用 API；排行榜／公告失效仍不阻止普通遊玩與本機存檔。
- 專用 build 繼續排除 Firebase 登入、GAS transport、AdSense 與正式廣告。`rankedWrites=false`、`rankedVerification=false` 未改動。

### 12.4 本機介面與容量實測

| 項目 | 結果 |
| --- | --- |
| 桌面／iframe 尺寸 | 1365×768、1216×684、907×510、800×450 通過 |
| 手機尺寸 | 390×844 通過 |
| 英文初始流程漢字殘留 | 0（玩家自訂文字屬合理排除） |
| 水平溢位 | 0 |
| 語言切換後存檔 | 未改寫 |
| 本機 load event | 147 ms（loopback fixture，非正式 CDN） |
| 瀏覽器 transfer | 943,942 bytes（loopback fixture） |
| CrazyGames build | 639 檔、57,776,390 bytes（55.10 MiB） |
| 初始 HTML／JS／CSS | 約 2.36 MiB；gzip 約 0.84 MiB |

容量低於官方 250 MB／1,500 檔案與初始 50 MB門檻，也低於手機首頁 20 MB 建議值；Portal CDN、真實 SDK 及裝置網路仍待 Preview 實測。

### 12.5 合規結論與正式送審阻擋

詳細矩陣見 `docs/CRAZYGAMES_COMPLIANCE.md`。程式已具備 Portal 草稿／Preview 條件，但以下仍阻擋正式送審：

1. 完整英文母語人工遊玩與生育、流產、處決、暗殺、宮鬥、戰爭等 PEGI 12 敏感敘事審閱。
2. Portal 真實 iframe、CrazyGames App、安全區域、軟鍵盤與 SDK debugger 驗收。
3. 正式 Game ID、實際 iframe origin、Workers 精確 CORS，以及真實登入／五槽／跨帳號／跨裝置／1 MB 邊界測試。
4. Portal 當日要求的封面、直式／方形素材、截圖及影片。
5. `The Qing Empire` 品牌／重名確認。

本補充未建立 Portal 專案、未部署、未啟用廣告或付費服務、未修改 production Workers／Firebase，也未提交正式審核。完成後停止等待使用者驗收，不自行進入 Phase 09。

### 12.6 最終產物與回歸結果

- Phase 08 i18n／合規實作 SHA：`cdf580fea980907623212b57f715fc516ba41e9d`
- GitHub Actions：[Run 50957930830](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/50957930830) 全部通過；Linux 2m12s、Windows 4m44s、Firebase Emulator／CrazyGames browser 3m37s。
- 上傳 ZIP：`/workspace/phase08-artifacts/daqingkingdom-crazygames-v1.7.11-phase08-i18n.zip`
- ZIP 大小：55,958,609 bytes；SHA-256：`d0fb5cbb3ad6c85c72173f4b91214937fdb9c2772017f41d3849bbabe7a23364`
- `index.html` 已確認位於 ZIP 根目錄；ZIP 未包含 source、Firebase 設定、GAS transport、AdSense、翻譯模型或快取。
- `npm run verify:all`：通過（GAS、SPA、CrazyGames、Workers、共用規則、安全與效能 fixture）。
- `npm run verify:emulator`：通過（Rules、模擬登入／恢復、五槽、隔離、舊存檔、年度結算、公告、離線、桌面／手機）。
- `npm run build:pages && npm run verify:pages`：通過；舊 Pages／AdSense guard 與 proxy isolation 未受影響。
- `npm run test:crazygames:browser`：通過（五種桌面／手機尺寸與 iframe；英文初始流程、手動切換、存檔不變、安全區域、外部來源限制）。
- `git diff --check`：通過。

測試過程另修正 GAS builder 的 replacement-token 問題：compiled i18n runtime 內的 `$&` 現在以 replacer function 安全嵌入，不再誤插原始 Babel script。GAS production 單檔實測 2,760,247 bytes，維持 4 MB 有界回歸守門且確認不含 browser Babel／Tailwind compiler。

## 13. v1.7.12 英文品質修正補充（2026-12-22）

本次依 Portal 上架前人工查核修正英文，不重新開發 SDK、帳號、存檔或後端功能，也沒有部署或送審。

- 遊戲版本更新為 `v1.7.12`；繁中正式來源、玩法、數值、機率、排行榜公式與存檔格式均未變更。
- `shared/i18n/reviewed-corrections.json` 收錄 511 筆人工審閱修正；catalog 共 7,300 筆，缺少英文、過期項目與動態參數差異皆為 0。
- 已人工重譯登基教學、核心資源規則、官員／書院、科技、皇室／宮廷、戰爭、外交、遠征及排行榜說明；歷史人物採一致拼音，朝鮮使用 `Joseon`，銀兩使用 `taels`。
- 已移除查出的模型殘句、錯置現代國名／人名、錯誤音效符號及異常縮短長文；CI 新增對已知殘句、文治／武力／萬等上下文錯譯、未預期第一人稱、符號與長文比例的 fail-closed 檢查。
- 自動檢查結果：7,300 筆中已知 artifact 0、異常縮短長文 0。這不等同完整英文母語審稿；Portal Preview 的全程英文與敏感內容人工驗收仍為送審前必要項目。

### 13.1 回歸結果

| 驗證 | 結果 |
| --- | --- |
| `npm run verify:i18n` | 通過；7,300 筆、missing 0、stale 0 |
| `npm run verify:all` | 通過；GAS、SPA、CrazyGames、Workers 與共用規則 |
| `npm run verify:emulator` | 通過；Rules、登入 fixture、五槽、隔離、公告、離線與桌面／手機 |
| `npm run build:pages && npm run verify:pages` | 通過；既有 Pages／AdSense guard 未受影響 |
| `npm run test:crazygames:browser` | 通過；桌面、手機與 iframe；本機 load event 552 ms、transfer 954,788 bytes |
| `git diff --check` | 通過 |
| GitHub Actions | [Run 51001820362](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51001820362) 全部通過；Linux 2m11s、Windows 4m28s、Firebase Emulator／CrazyGames browser 2m48s |

### 13.2 上傳產物與停止點

- CrazyGames build：639 個實體檔案、55.12 MiB；初始 JS／CSS 約 2.38 MiB。
- ZIP：`/workspace/phase08-artifacts/daqingkingdom-crazygames-v1.7.12-phase08-i18n-fix.zip`
- ZIP 大小：55,969,593 bytes；SHA-256：`6362ecf684b9c0559446e6dc51bebe6f707df8e4637352b794d24a2802609988`
- `index.html` 已確認位於 ZIP 根目錄。
- `rankedWrites=false`、`rankedVerification=false` 維持關閉。
- 英文修正實作提交：`3e775e037203d101f8fb393dfb70c2f9d860ff11`。
- 尚待 Developer Portal 草稿、Game ID／iframe origin、真實平台登入與 Data SDK、跨裝置、容量、lifecycle、素材及完整英文／分級人工驗收。
- 本次未修改 `main`、未部署網站／Workers／Firebase、未啟用廣告或付費服務，也未提交 CrazyGames 審核或進入 Phase 09。

## 14. v1.7.13 送審前必要修正（2026-12-22）

本次依 Developer Portal 實際檢查集中修正預設英文、第一分鐘操作引導及仍可能誤導核心操作的英文，不重新開發 SDK、後端、帳號或存檔架構。

### 14.1 語言啟動政策

- CrazyGames 從未設定語言的首次啟動固定使用英文；以 `zh-TW` SDK fixture 驗證也不會在首畫面自動切成繁中。
- 玩家明確選擇繁中或英文後保留該偏好；玩家主動選擇「自動（依平台）」後才使用 `SDK.user.systemInfo.locale`，不支援的 locale 回退英文。
- 此政策同時保留 Portal 的「預設英文」要求與官方 Gameplay Requirements 的 locale 支援。正式 Portal QA 是否接受此解讀仍列人工確認，不以本機測試冒充通過。
- GAS、舊 Pages 與官網 SPA 的既有預設語言未改；語言切換不改寫 `qing_saveData`、五槽 payload 或王朝識別資料。

官方查核來源：[Gameplay requirements](https://docs.crazygames.com/requirements/gameplay/)、[SDK user system info](https://docs.crazygames.com/sdk/user/)、[Quality guidelines／Onboarding](https://docs.crazygames.com/requirements/quality/)。

### 14.2 三步快速入門

- CrazyGames 首次進入王朝時顯示三步 coachmark：「查看資源 → 上朝政務 → 結束本年」。
- 直接高亮既有資源列、上朝按鈕及年結按鈕，不新增大量說明視窗、不強迫選擇政務結果，也不核發獎勵。
- 玩家可完成或跳過；系統設定提供「重新查看快速入門」。完成狀態只使用 `qing_crazygames_quick_tutorial_v1` 本機介面偏好，不加入王朝／雲端存檔格式。
- 原本完整 How to Play 保留。非 CrazyGames 平台沿用原教學流程。
- 自動測試涵蓋三步順序、高亮目標、完成、跳過、重播及重新整理後不重複顯示；非開發者一分鐘理解度仍須在 Portal Preview 人工驗收。

### 14.3 英文與 PEGI 12

- catalog 增至 7,319 筆，missing 0、stale 0；人工審閱 correction 增至 560 筆。
- 補正 CrazyGames 帳號／五槽／token、核心資源、雲端重新整理、鰲拜 `Oboi`、西施 `Xi Shi` 等仍會誤導操作或人物辨識的英文。
- CI 新增拒絕 `This post is part of`、`Five Tray`、`login cane`、`Come on. Come on`、`Western applied` 等已知翻譯殘句。
- `docs/CRAZYGAMES_COMPLIANCE.md` 已整理生育／懷孕、流產、處決／賜死、暗殺／自盡、宮鬥及戰爭六類 PEGI 12 人工確認項目。本次沒有刪除、弱化或改寫玩法與敘事。

### 14.4 本機驗證

| 驗證 | 結果 |
| --- | --- |
| `npm run verify:i18n` | 通過；7,319 筆、missing 0、stale 0 |
| `npm run verify:all` | 通過；GAS v1.7.13、SPA、CrazyGames、Workers、共用規則、安全及效能 fixture |
| `npm run build:pages && npm run verify:pages` | 通過；舊 Pages、AdSense guards、proxy isolation 未受影響 |
| `npm run verify:emulator` | 通過；Rules、登入 fixture、五槽、隔離、公告、離線及桌面／手機 |
| `npm run test:crazygames:browser` | 通過；五種 viewport、iframe、首次英文、SDK locale、自動／繁中切換、快速入門完整流程；本機 load event 77 ms、transfer 912,940 bytes |
| `node scripts/verify-crazygames-build.mjs` | 通過；639 檔、55.13 MiB、初始 JS／CSS 2.38 MiB；不含 Firebase bootstrap 或 GAS transport |
| `git diff --check` | 通過 |
| GitHub Actions | [Run 51012310230](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51012310230) 全部通過；Linux 1m38s、Windows 5m01s、Firebase Emulator／CrazyGames browser 1m53s |

本機 load／transfer 僅代表 loopback fixture，不是 Portal CDN 或玩家網路數據。

### 14.5 CrazyGames 上傳產物

- ZIP：`/workspace/phase08-artifacts/daqingkingdom-crazygames-v1.7.13-pre-submit.zip`
- 大小：55,972,703 bytes。
- SHA-256：`e92ecad09960272328915783da5d714194ffb0c7b2fc0650d8d688f7016efb73`。
- `index.html` 已確認位於 ZIP 根目錄；ZIP 未包含 Firebase 設定、GAS transport、AdSense、翻譯模型、測試憑證或正式廣告。

### 14.6 停止點

- v1.7.13 實作提交：`3805453392a44ead70caf41218ecbc6ddd97a36b`。
- 尚待 Portal Preview 的桌面 20 秒、真機手機、第一分鐘非開發者測試、完整英文母語校對及 PEGI 12 人工確認。
- Game ID、實際 iframe origin、Workers CORS、真實登入／跨裝置 Data SDK 等仍依原流程，未經使用者確認不部署。
- `rankedWrites=false`、`rankedVerification=false` 維持關閉。
- 本次未修改 `main`、未部署 SPA／Workers／Firebase、未啟用廣告或付費服務、未提交 CrazyGames 審核，也未進入 Phase 09。
