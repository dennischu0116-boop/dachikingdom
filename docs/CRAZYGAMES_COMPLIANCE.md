# CrazyGames 上架合規矩陣

查核日期：2026-12-22（Asia/Taipei）

狀態：**通過**、**部分通過**、**未通過**、**待人工驗收**、**不適用**。本矩陣依查核日官方文件整理；Developer Portal 當日欄位與審核意見優先。

## 官方來源

- [Requirements overview](https://docs.crazygames.com/requirements/intro/)
- [Technical requirements](https://docs.crazygames.com/requirements/technical/)
- [Gameplay requirements](https://docs.crazygames.com/requirements/gameplay/)
- [Advertisement requirements](https://docs.crazygames.com/requirements/ads/)
- [SDK v3 introduction](https://docs.crazygames.com/sdk/intro/)
- [Game module and settings](https://docs.crazygames.com/sdk/game/)
- [Data module](https://docs.crazygames.com/sdk/data/)
- [CrazyGames App / safe area](https://docs.crazygames.com/resources/crazygames-app/)
- [Game covers](https://docs.crazygames.com/requirements/game-covers/)

## 強制要求

| 要求 | 類型 | 狀態 | 證據／待辦 |
| --- | --- | --- | --- |
| HTML5 SDK v3 先完成 `init()` | Full | 通過 | 專用入口等待初始化後才載入遊戲 |
| 英文本地化 | Basic | 部分通過 | v1.7.12 共 7,300 筆結構覆蓋、缺漏 0、過期 0；511 筆高風險詞句與核心玩法長文已人工修正，已知模型殘句由 CI 阻擋；完整母語遊玩校對仍待 Portal Preview |
| 依 `systemInfo.locale` 選語言，無支援時英文 | Basic | 通過 | CrazyGames Adapter 提供 locale；玩家手動選擇優先 |
| 可讀文字及常見 iframe 尺寸 | Basic | 部分通過 | 自動測試涵蓋 1365×768、1216×684、907×510、800×450、390×844；Portal 真實 iframe 待驗收 |
| PEGI 12／適合 13+ | Basic | 待人工驗收 | 生育、流產、處決、暗殺、宮鬥、戰爭等敘事需 Portal／內容人工審閱；本階段未擅自刪玩法或改敘事 |
| 不含跨平台促銷／自訂全螢幕按鈕 | Basic | 通過 | CrazyGames build verifier 與人工程式盤點 |
| 訪客可玩、不強制外部登入 | Basic | 通過 | CrazyGames 官方帳號提示只由玩家點擊；訪客可本機遊玩 |
| Full Launch 最多一個動作進入玩法 | Full | 待人工驗收 | 王朝建立屬策略遊戲必要設定；Portal QA 是否接受須實測說明 |
| `gameplayStart`／`gameplayStop` | Full | 通過（Mock） | Adapter 去重及生命週期測試；真實 SDK debugger 待驗收 |
| loading lifecycle | Full | 通過（Mock） | `loadingStart`／`loadingStop` 已串接 |
| 尊重 `game.settings.muteAudio` 且優先於遊戲設定 | Full | 通過（Mock） | 初始設定及 change listener；與廣告暫停合併，不會被遊戲重新開聲 |
| CrazyGames App safe area | Full／App | 通過（本機） | 使用 SDK CSS 變數並保留 `env()` fallback；真機待驗收 |
| 初始下載 ≤50 MB（手機首頁 ≤20 MB） | Basic | 通過（本機） | 本機初始 HTML/JS/CSS 約 2.36 MiB（gzip 約 0.84 MiB）；Portal CDN 首載待實測 |
| 總量 ≤250 MB、檔案 ≤1,500 | Basic | 通過（本機） | build verifier 自動檢查；實際 ZIP 數據記錄於 Phase 08 報告 |
| 相對資源路徑／iframe 可執行 | Basic | 通過（本機） | Vite `base='./'`、iframe smoke 通過 |
| Basic Launch 不得外部廣告 | Basic | 通過 | 專用 build 不含 AdSense，正式廣告關閉 |
| Full Launch 廣告只能使用官方 SDK | Full | 通過（設計） | Adapter 只有官方 callback；Phase 09 前 production unavailable |
| CrazyGames 帳號保存進度 | Full（適用時） | 部分通過 | Data SDK 五槽、隔離、容量及 revision 測試通過；真實登入／跨裝置待 Portal 驗收 |
| 不顯示 Firebase／Google 外部登入 | Basic | 通過 | build verifier 禁止 Firebase bootstrap 與 Google 登入入口 |

## 內容、素材與提交

| 項目 | 狀態 | 說明 |
| --- | --- | --- |
| 英文遊戲名稱 | 待人工驗收 | 暫定 `The Qing Empire`；Portal 品牌／重名檢查未完成 |
| 英文短介、長介、操作方式 | 部分通過 | 草稿已寫入提交指南；Portal 欄位尚未填寫 |
| 封面及影片 | 未通過 | 原始候選素材已列出，仍須依 Portal 當日 1920×1080、800×1200、800×800 等欄位輸出並人工審核 |
| 圖片內文字 | 部分通過 | 主要 UI 文字由 HTML 顯示；開場素材含裝飾性御覽印記，需在 Preview 判斷是否影響英文理解 |
| 初次教學 | 部分通過 | 登基目標、資源失敗條件、免費事件選項及排行榜說明已人工重譯；一步進入玩法與實際英文流程仍需 Preview QA |
| 桌面／手機操作 | 部分通過 | 自動 smoke 無溢位；真實觸控、安全區域、軟鍵盤待人工驗收 |
| 外部連結／第三方服務 | 通過（程式） | 專用 build 僅允許 SDK、共用 Workers API 及遊戲素材；沒有官網促銷 CTA |

## 不阻擋草稿、但阻擋正式送審的事項

1. Portal Preview 的完整英文母語人工遊玩及敏感敘事審閱；自動掃描與核心流程人工修正不能取代全程遊玩。
2. Portal 真實 iframe、手機 App、安全區域及 SDK debugger 驗收。
3. Game ID、實際 iframe origin、Workers 精確 CORS；取得使用者確認前不得部署。
4. 真實登入、五槽、第二帳戶隔離、跨裝置同步與 1 MB 容量邊界。
5. Portal 規定尺寸的封面、方形／直式素材、截圖及影片。

`rankedWrites=false`、`rankedVerification=false` 維持關閉；完整防作弊不是草稿／Preview 的阻擋條件，但未驗證成績不得標為 verified。
