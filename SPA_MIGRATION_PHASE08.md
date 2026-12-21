# 《大清帝國》SPA 遷移 Phase 08：CrazyGames SDK 整合及上架準備

更新日期：2026-12-21（Asia/Taipei）

Repository：`dennischu0116-boop/dachikingdom`

開發分支：`migration/spa`

遊戲版本：v1.7.10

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
