# 《大清帝國》CrazyGames Developer Portal 上架指南

更新日期：2026-12-22（Asia/Taipei）

本文件只供 Phase 08 上架準備。尚未建立 Developer Portal 遊戲、尚未取得正式 Game ID，也尚未提交審核或啟用正式廣告。

## 1. 官方規範來源

- SDK v3 與初始化：<https://docs.crazygames.com/sdk/intro/>
- Data SDK：<https://docs.crazygames.com/sdk/data/>
- Game lifecycle：<https://docs.crazygames.com/sdk/game/>
- Video ads：<https://docs.crazygames.com/sdk/video-ads/>
- 技術要求：<https://docs.crazygames.com/requirements/technical/>
- 遊戲體驗要求：<https://docs.crazygames.com/requirements/gameplay/>
- 廣告要求：<https://docs.crazygames.com/requirements/ads/>
- CrazyGames App／行動環境：<https://docs.crazygames.com/resources/crazygames-app/>
- 玩家 JWT 官方公開金鑰：<https://sdk.crazygames.com/publicKey.json>
- 英文／內容／iframe 要求：<https://docs.crazygames.com/requirements/gameplay/>
- 封面及影片要求：<https://docs.crazygames.com/requirements/game-covers/>

送審前應再開啟以上官方頁面核對；Portal 畫面及素材尺寸若更新，以當日 Portal 顯示為準。

## 2. 本機建置與檢查

需求：Node.js 22、`npm ci` 已完成。

```bash
npm run verify:crazygames
```

專用建置：

```bash
npm run build:crazygames
```

輸出位置：`dist-crazygames/`。上傳時必須壓縮此目錄「裡面的內容」，讓 `index.html` 位於 ZIP 根目錄；不要把外層 `dist-crazygames` 資料夾再包一層。

本機 SDK 測試：

```bash
npm run dev:crazygames -- --host 127.0.0.1
```

需要官方 local SDK 行為時，使用 SDK 文件允許的 `?useLocalSdk=true`。`VITE_CRAZYGAMES_ADS_TEST_ENABLED=true` 只允許本機 development 使用；production build 會保持廣告不可用。

## 3. 建立 Portal 專案（需要專案擁有者操作）

1. 登入 CrazyGames Developer Portal。
2. 建立新的 HTML5 遊戲，英文名稱暫填 `The Qing Empire`；不要覆蓋官網、GAS 或既有 Pages 專案。若 Portal 顯示品牌衝突，先停止並回報，不自行改名。
3. 選擇／啟用 `Progress Save`，讓 Data SDK 可同步登入玩家進度。
4. 取得 Portal 核發的正式 Game ID，先保存於密碼管理工具或部署環境；不要貼入 Git、報告、Issue 或聊天紀錄。
5. 上傳由 `dist-crazygames/` 產生的 ZIP。
6. 依 Portal 當下要求填入英文遊戲名稱與說明、分類、語言、操作方式、手機支援、橫幅／縮圖／宣傳圖及隱私資訊；可另外提供繁中資料。
7. 只建立預覽／草稿，不按正式提交審核；Phase 08 驗收後另取得使用者確認。

### Portal 欄位草稿

- 遊戲名稱：`The Qing Empire`
- 類型建議：策略／模擬（最終依 Portal 可選分類）
- 顯示名稱（繁中）：`大清帝國`
- 主要語言：英文；另支援繁體中文
- 操作：Mouse or touchscreen; no keyboard required.
- 短說明：`Rule a Qing dynasty, appoint officials, manage the treasury, raise the imperial family, and lead your realm through war and expeditions.`
- 長說明：`The Qing Empire is a dynasty management strategy game. Balance annual income and expenses, resolve state affairs, appoint and train officials, manage the imperial family, develop technologies and national policies, and face disasters, palace crises, border conflicts, wars, and overseas expeditions. Guests can play without signing in, while CrazyGames accounts can use five progress slots. Download and import backups remain available. Global leaderboards are currently read-only, and unverified results are never presented as verified scores.`
- 付費／內購：無
- 正式廣告：Phase 08 未啟用
- 外部登入：只使用 CrazyGames 官方帳號提示；不顯示 Firebase 登入
- 語言：自動讀取 CrazyGames SDK locale；無支援時英文，玩家手動選擇優先

### 可重用素材清單

下列是「來源候選」，尚未依 Portal 當日尺寸裁切，不應直接標示為已通過素材審核：

- 主視覺候選：`assets/cinematics/source/title-background.png`
- 宮殿／遊戲情境候選：`assets/cinematics/source/forbidden-city.png`
- 登基情境候選：`assets/cinematics/source/coronation.png`
- 山河背景候選：`assets/cinematics/source/landscape.png`
- 玉璽／圖示元素：`assets/cinematics/source/jade-seal.png`
- 實際遊戲截圖：應從 `dist-crazygames` 的桌面與手機 Portal Preview 擷取，不使用 Mock UI 合成圖冒充實機畫面。

建立 Portal 草稿後，依欄位標示的像素、比例、格式與檔案大小另輸出提交素材；不得用推測尺寸預先覆蓋來源圖。

## 4. Workers 與 Game ID（取得正式設定後才做）

CrazyGames 與 Firebase 使用不同身分 namespace。Workers 必須驗證官方 JWT 簽章、`gameId`、`userId`、`exp` 與 `iat`，不信任前端傳入 UID。

正式設定前應先取得使用者確認，再執行：

1. 將 Workers secret／environment 中的 `CRAZYGAMES_GAME_ID` 設為 Portal 核發值；不得寫入 repository。
2. 依 Portal 實際 preview／production iframe origin 更新精確 CORS allowlist。不要使用 `*`，也不要把 CORS 當身分驗證。
3. 不設定 `CRAZYGAMES_PUBLIC_KEY_JSON` 或 `CRAZYGAMES_JWKS_JSON` fixture；production 只從官方 `publicKey.json` 取得並快取公鑰。
4. 保持 `MOCK_AUTH_ENABLED=false`、`RANKED_WRITES_ENABLED=false`；capability 仍須顯示 `rankedWrites=false`、`rankedVerification=false`。
5. 重新部署屬遠端正式設定變更，必須在另一次取得明確確認後進行。

沒有正式 Game ID 時，公開排行榜及公告仍可唯讀；所有需要 CrazyGames 身分的 API 必須 fail closed。

## 5. 存檔相容性

- 登入玩家：五槽透過 CrazyGames Data SDK 儲存。
- 訪客：普通遊玩與瀏覽器本機自動存檔可用，不強制登入。
- 每槽仍使用原本完整遊戲 payload，保留 revision、slot identity、王朝／遊戲識別與衝突保護。
- 本機自動存檔留在瀏覽器 localStorage，避免占用 Data SDK 1 MB 同步額度；五個帳號槽位使用 Data SDK。
- Data SDK 五槽合計接近 1 MB 時，寫入前會拒絕並保留原資料；玩家可下載備份或刪除不需要的槽位。
- Data SDK 的跨裝置同步不是原子 compare-and-swap；極短時間的多裝置同槽競爭仍可能需要重新讀取。UI revision 防護是 best effort，不宣稱等同 Firestore transaction。
- 官網 Firebase 與 CrazyGames 不自動同步帳號或存檔。

## 6. Lifecycle 與廣告

- 玩家開始／恢復實際遊戲時呼叫 `gameplayStart()`；結束、開啟中斷遊戲的功能或平台廣告時呼叫 `gameplayStop()`。
- 單純分頁失焦／visibility 變更不重複通知 SDK，交由平台處理。
- 廣告 Adapter 已支援 `adStarted` 暫停／靜音，以及 `adFinished`、`adError` 恢復；reward claim 具單次領取保護。
- Phase 08 production build 不呼叫真實廣告、不提供遊戲獎勵，也不新增版位。正式策略留待 Phase 09。

## 7. 上傳前最小人工驗收

在 Portal 預覽環境逐項記錄實際結果：

1. 桌面 Chrome／Edge與手機預覽載入，沒有橫向溢出，安全區域可操作；英文與繁中都走完主要流程。
2. 訪客開始遊戲、年度結算、本機自動存檔、下載與匯入。
3. 使用 CrazyGames 官方登入提示登入；重新整理後仍為相同帳戶與五槽。
4. 五槽新增、讀取、覆蓋、改名、刪除及版本衝突。
5. 第二個 CrazyGames 帳戶看不到第一個帳戶的 Data SDK 進度。
6. Workers 九項排行榜、搜尋、分頁、王朝詳情、頭像、歷史資料標記與公告讀取。
7. 斷網、timeout、429、503 時仍可普通遊玩、使用本機存檔及下載備份。
8. `gameplayStart`／`gameplayStop` 在 Portal SDK debugger／事件紀錄中的順序。
9. Firebase 登入入口、GAS transport、AdSense、正式廣告與 rewarded reward 均未出現在 CrazyGames build。
10. Game ID 不符、過期／偽造 JWT、Mock token 均被 Workers 拒絕。
11. SDK locale 為英文、繁中及未支援語言時，分別顯示英文／繁中／英文；手動切換、重新整理及存檔內容保持。
12. `muteAudio` 初始值與設定變更都能立即靜音，遊戲內音訊開關不能繞過平台靜音。

上述真實 Portal、真實 Game ID 與第二帳戶測試目前均未執行，不得以本機 Mock 結果替代。

## 8. 技術容量檢查

Phase 08 i18n 補充前的本機 production build 實測：

- 輸出檔案：639 個（官方上限 1,500）。
- 解壓後總量：54.11 MiB（官方上限 250 MB）。
- 初始 JS／CSS：1.36 MiB（不含之後依操作載入的遊戲素材）。
- 完整 `.spa-public` 素材約 55 MiB。

加入雙語 catalog 後的 v1.7.12 本機 production build 為 639 個實體檔案、55.12 MiB（57,797,458 bytes，含目錄配置）；初始 JS／CSS 約 2.38 MiB。本機瀏覽器 smoke 的 transfer 為 954,788 bytes。正式 CDN、Portal 包裝與實際首次素材請求仍須在 Portal Preview 的 Network 面板重測，本機數字不能當成正式網路效能。

可上傳 ZIP：`/workspace/phase08-artifacts/daqingkingdom-crazygames-v1.7.12-phase08-i18n-fix.zip`（55,969,593 bytes；SHA-256 `6362ecf684b9c0559446e6dc51bebe6f707df8e4637352b794d24a2802609988`）。已確認 `index.html` 位於 ZIP 根目錄；ZIP 不包含 Firebase 設定、GAS transport、AdSense、翻譯模型或快取。

## 9. 回復與停止點

- Phase 08 沒有遠端部署，所以回復只需切回上一個 `migration/spa` commit 或重新建置既有 SPA。
- 不修改 `main`、SPA01、官網 Pages、Workers production、D1、Firebase、GAS 或舊廣告網站。
- 不開始 Phase 09、不啟用廣告、不提交 CrazyGames 審核，直到使用者另行下達指令。
