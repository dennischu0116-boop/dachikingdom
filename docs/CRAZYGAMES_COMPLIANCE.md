# CrazyGames 上架合規矩陣

查核日期：2026-12-22（Asia/Taipei）

狀態：**通過**、**部分通過**、**未通過**、**待人工驗收**、**不適用**。本矩陣依查核日官方文件整理；Developer Portal 當日欄位與審核意見優先。

## Developer Portal 實際送審前檢查（2026-12-22）

以下六項來自 Developer Portal 實際送審畫面。自動化結果只作為準備證據；必須在 Portal Preview、真實裝置或由真人完成的項目不得以本機 Mock 取代。

| Portal 要求 | 狀態 | 現有證據 | 送審前待辦 |
| --- | --- | --- | --- |
| 桌面 Chrome 在 20 秒內載入、可正常遊玩且無錯誤 | 部分通過 | 本機 Chrome／Vite Preview 的 CrazyGames build smoke 無 console／page error；最近一次 loopback load event 552 ms、transfer 954,788 bytes | 在 Portal Preview 使用桌面 Chrome 計時，記錄由開啟到可操作所需秒數，至少完成建立王朝與第一個有效操作；只有實測低於 20 秒且無錯誤才可標示通過 |
| 手機測試通過，否則標記 desktop only | 部分通過 | 390×844 自動 smoke 無水平溢位，safe-area fallback 通過 | 使用 Portal 手機預覽或真機完成觸控、捲動、軟鍵盤、建立王朝及第一年操作；若無法完成，送審資料必須如實標示 desktop only |
| 預設語言為英文 | 通過（本機） | v1.7.13 使用 `zh-TW` SDK locale fixture 時，從未設定語言的 CrazyGames 首次啟動仍為英文；繁中／英文選擇可保存，玩家主動選「自動（依平台）」後會使用 SDK locale | Portal Preview 再確認首次乾淨瀏覽器為英文，切換繁中、重新整理及改回自動均正確 |
| 第一分鐘內清楚知道如何遊玩，只需少量閱讀或教學 | 部分通過 | v1.7.13 已實作「資源 → 上朝政務 → 結束本年」三步 coachmark，高亮現有介面，可跳過、完成及從設定重播；完整 How to Play 保留 | 自動流程已通過，但仍須由非開發者在 Portal Preview 計時並確認一分鐘內能理解，不得以自動測試代替 |
| 至少一位開發者以外的人完成遊戲測試 | 待人工驗收 | 無可核對的外部測試紀錄 | 由至少一位非開發者在 Portal Preview 完成桌面或手機流程，記錄日期、裝置、瀏覽器、完成範圍、問題及結論 |
| 非模板／非其他遊戲複製品，且程式碼、美術、音效均具合法使用權 | 部分通過 | 專案為獨立清代王朝經營遊戲；使用者於 2026-12-22 聲明所有圖片均由 Codex 為本專案生成。開場素材另有 `assets/cinematics/README.md`；音訊的原創合成、CC0 來源與曲目記錄在 `assets/audio/LICENSES.md` | 送審者仍須對程式碼與全部素材權利作最終聲明；保留生成來源、原始檔與音訊授權頁。若 Portal 要求逐檔證明，再建立完整素材來源清冊 |

### 第一分鐘流程實作（v1.7.13）

為避免大幅修改介面，CrazyGames 首次遊玩使用可略過的精簡引導：

1. 以三張短提示說明 Treasury／Public Support／Energy、朝堂操作與 End Year。
2. 每張只保留一個主要動作；提供 `Start Ruling` 與 `Full Guide`，不強迫閱讀完整規則。
3. 玩家略過或完成後記住狀態；不改遊戲數值、存檔格式或其他平台既有教學。
4. 英文第一分鐘自動流程已納入 CrazyGames browser test；非開發者仍須在 Portal Preview 計時驗收。

完成或跳過狀態只保存在瀏覽器介面偏好，不進入王朝或五槽存檔；本功能沒有新增獎勵、強迫政務選項或修改任何玩法數值。

## 官方來源

- [Requirements overview](https://docs.crazygames.com/requirements/intro/)
- [Technical requirements](https://docs.crazygames.com/requirements/technical/)
- [Gameplay requirements](https://docs.crazygames.com/requirements/gameplay/)
- [Quality guidelines／Onboarding](https://docs.crazygames.com/requirements/quality/)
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
| 英文本地化 | Basic | 部分通過 | v1.7.13 共 7,319 筆結構覆蓋、缺漏 0、過期 0；560 筆高風險詞句與核心玩法長文已人工修正，已知模型殘句由 CI 阻擋；完整母語遊玩校對仍待 Portal Preview |
| 依 `systemInfo.locale` 選語言，無支援時英文 | Basic | 部分通過 | 官方 Gameplay Requirements 要求有英文、翻譯品質良好並建議以 SDK locale 選語言；Portal 實際檢查另要求預設英文。v1.7.13 採「首次英文、玩家主動選自動後依 SDK locale、不支援時英文」的明確政策，兩條路徑皆有自動測試；仍待 Portal QA 確認此解讀 |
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
| 初次教學 | 部分通過 | CrazyGames 已改為三步短提示並保留完整說明；桌面自動測試覆蓋完成、跳過、重播及重新整理不再出現，尚未證明非開發者能在一分鐘內理解操作 |
| 桌面／手機操作 | 部分通過 | 自動 smoke 無溢位；真實觸控、安全區域、軟鍵盤待人工驗收 |
| 外部連結／第三方服務 | 通過（程式） | 專用 build 僅允許 SDK、共用 Workers API 及遊戲素材；沒有官網促銷 CTA |
| 圖片來源 | 部分通過 | 使用者於 2026-12-22 聲明所有圖片均由 Codex 為本專案生成；開場原始圖記錄於 `assets/cinematics/README.md` | 保留生成來源與原始檔；若 Portal 要求逐檔證明，再補完整素材來源清冊 |
| 音訊授權 | 通過（文件） | `assets/audio/LICENSES.md` 記錄專案原創合成音效、香港微音樂 CC0 及 BiteMe Games CC0 來源 | 送審時保留授權頁與來源連結 |

## PEGI 12 敏感內容人工確認清單

以下只整理實際內容與送審風險，沒有刪除或改寫玩法。最終分級仍須由提交者及 CrazyGames Portal QA 人工確認。

| 類別 | 現有呈現 | 初步判斷 | 人工驗收重點 |
| --- | --- | --- | --- |
| 生育與懷孕 | 人物數值、診脈、懷孕及皇嗣出生的策略文字 | 無露骨性內容；仍屬成熟題材 | 英文是否保持醫療／策略語氣，沒有性暗示或錯誤直譯 |
| 流產 | 冷宮孕妃及宮廷危機中的文字結果，可選安胎／救治 | 無圖像化或血腥描寫，但屬敏感議題 | Portal 是否接受目前用語；若要求弱化敘事，須另取得使用者確認 |
| 處決／賜死 | 重大罪證確認後的文字裁決，具二次確認 | 無處刑動畫或血腥畫面 | 確認英文不美化暴力，也不把未查明案件描述為可任意處決 |
| 暗殺／自盡 | 刺客事件、人物死亡原因的文字敘述 | 無視覺化傷害；部分死亡措辭較直接 | 由人工逐段確認是否符合 13+／PEGI 12；必要敘事修改需另行批准 |
| 宮鬥 | 一般、重大、致命事件與調查／救治／裁決 | 以案件與資源選擇呈現，沒有可操作的酷刑 | 檢查毒酒、深宮血案等英文語氣及人物年齡脈絡 |
| 戰爭 | 勝率、兵損、失城、戰報與非寫實插畫 | 策略數值為主，沒有血腥戰鬥動畫 | 核對 massacre、casualties 等詞是否符合畫面強度及 Portal 分級 |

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
