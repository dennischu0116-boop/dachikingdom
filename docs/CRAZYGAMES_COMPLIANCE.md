# CrazyGames 上架合規矩陣

查核日期：2026-12-22（Asia/Taipei）

狀態：**通過**、**部分通過**、**未通過**、**待人工驗收**、**不適用**。本矩陣依查核日官方文件整理；Developer Portal 當日欄位與審核意見優先。

## Developer Portal 實際送審前檢查（2026-12-22）

以下六項來自 Developer Portal 實際送審畫面。自動化結果只作為準備證據；必須在 Portal Preview、真實裝置或由真人完成的項目不得以本機 Mock 取代。

| Portal 要求 | 狀態 | 現有證據 | 送審前待辦 |
| --- | --- | --- | --- |
| 桌面 Chrome 在 20 秒內載入、可正常遊玩且無錯誤 | 部分通過 | 本機 Chrome／Vite Preview 的 CrazyGames build smoke 無 console／page error；最近一次 loopback load event 552 ms、transfer 954,788 bytes | 在 Portal Preview 使用桌面 Chrome 計時，記錄由開啟到可操作所需秒數，至少完成建立王朝與第一個有效操作；只有實測低於 20 秒且無錯誤才可標示通過 |
| 手機測試通過，否則標記 desktop only | 部分通過 | 390×844 自動 smoke 無水平溢位，safe-area fallback 通過 | 使用 Portal 手機預覽或真機完成觸控、捲動、軟鍵盤、建立王朝及第一年操作；若無法完成，送審資料必須如實標示 desktop only |
| 預設語言為英文 | 未通過 | `en-US` SDK fixture 會顯示英文，未支援 locale 也回退英文；但目前 `auto` 會接受 CrazyGames SDK 的 `zh*` locale 並顯示繁中 | 若 Portal 的「預設英文」是嚴格條件，應將 CrazyGames 首次啟動預設改為英文；玩家手動選擇仍可覆蓋並記住。變更需另行確認、實作及測試 |
| 第一分鐘內清楚知道如何遊玩，只需少量閱讀或教學 | 部分通過 | 開始頁已有預設人物／年號、一般模式與單一主要「登基」按鈕；登基後會顯示遊戲目標與玩法說明 | 現有首次教學篇幅過長，尚未做真人一分鐘理解測試。建議以三步短引導呈現「查看資源 → 處理朝政 → 結束年度」，完整規則保留於 How to Play；不修改玩法 |
| 至少一位開發者以外的人完成遊戲測試 | 待人工驗收 | 無可核對的外部測試紀錄 | 由至少一位非開發者在 Portal Preview 完成桌面或手機流程，記錄日期、裝置、瀏覽器、完成範圍、問題及結論 |
| 非模板／非其他遊戲複製品，且程式碼、美術、音效均具合法使用權 | 部分通過 | 專案為獨立清代王朝經營遊戲；使用者於 2026-12-22 聲明所有圖片均由 Codex 為本專案生成。開場素材另有 `assets/cinematics/README.md`；音訊的原創合成、CC0 來源與曲目記錄在 `assets/audio/LICENSES.md` | 送審者仍須對程式碼與全部素材權利作最終聲明；保留生成來源、原始檔與音訊授權頁。若 Portal 要求逐檔證明，再建立完整素材來源清冊 |

### 第一分鐘流程改善方案（尚未實作）

為避免大幅修改介面，建議只在 CrazyGames 首次新王朝加入一個可略過的精簡引導：

1. 以三張短提示說明 Treasury／Public Support／Energy、朝堂操作與 End Year。
2. 每張只保留一個主要動作；提供 `Start Ruling` 與 `Full Guide`，不強迫閱讀完整規則。
3. 玩家略過或完成後記住狀態；不改遊戲數值、存檔格式或其他平台既有教學。
4. 新增英文第一分鐘自動流程檢查，並由非開發者在 Portal Preview 計時驗收。

本方案只供後續確認，不在本次文件更新中直接修改 UI 或玩法。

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
| 依 `systemInfo.locale` 選語言，無支援時英文 | Basic | 部分通過 | CrazyGames Adapter 提供 locale、未支援時回退英文且玩家手動選擇優先；但 Portal 另要求預設英文，目前 `zh*` locale 會自動顯示繁中，需先釐清或調整 |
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
| 初次教學 | 部分通過 | 登基目標、資源失敗條件、免費事件選項及排行榜說明已人工重譯；現有內容偏長，尚未證明非開發者能在一分鐘內以少量閱讀理解操作 |
| 桌面／手機操作 | 部分通過 | 自動 smoke 無溢位；真實觸控、安全區域、軟鍵盤待人工驗收 |
| 外部連結／第三方服務 | 通過（程式） | 專用 build 僅允許 SDK、共用 Workers API 及遊戲素材；沒有官網促銷 CTA |
| 圖片來源 | 部分通過 | 使用者於 2026-12-22 聲明所有圖片均由 Codex 為本專案生成；開場原始圖記錄於 `assets/cinematics/README.md` | 保留生成來源與原始檔；若 Portal 要求逐檔證明，再補完整素材來源清冊 |
| 音訊授權 | 通過（文件） | `assets/audio/LICENSES.md` 記錄專案原創合成音效、香港微音樂 CC0 及 BiteMe Games CC0 來源 | 送審時保留授權頁與來源連結 |

## 不阻擋草稿、但阻擋正式送審的事項

1. Portal Preview 的完整英文母語人工遊玩及敏感敘事審閱；自動掃描與核心流程人工修正不能取代全程遊玩。
2. Portal 真實 iframe、手機 App、安全區域及 SDK debugger 驗收。
3. Game ID、實際 iframe origin、Workers 精確 CORS；取得使用者確認前不得部署。
4. 真實登入、五槽、第二帳戶隔離、跨裝置同步與 1 MB 容量邊界。
5. Portal 規定尺寸的封面、方形／直式素材、截圖及影片。
6. Developer Portal 的桌面 Chrome 20 秒、手機實機與第一分鐘理解度人工驗收。
7. 至少一位非開發者完成遊戲測試並留下可核對紀錄。
8. 送審者確認程式碼、Codex 生成圖片及音訊授權聲明；如 Portal 要求，補逐檔素材來源清冊。

`rankedWrites=false`、`rankedVerification=false` 維持關閉；完整防作弊不是草稿／Preview 的阻擋條件，但未驗證成績不得標為 verified。
