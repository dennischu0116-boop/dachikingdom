# 遠征系統實作與驗收紀錄

## 程式盤點（main `76ab30d`，v1.6.13）

遊戲使用 `Index.html` 依序載入 `Client*.html` 與 `App*.html`。`AppState.html` 建立 React 的 `App`，`AppWarAndMain.html` 提供兵部、外交、年度畫面及頁面分派。`ClientContent.html` 定義原有十區、戰役關卡、戰力與軍職技能、邦交和初始 `gameState`。`ClientRules.html` 負責讀檔遷移；`ClientShell.html` 清理保存資料；`AppState.html` 實施本機即時存檔、Google 雲端修訂與衝突處理。GAS 後端位於 `程式碼.js`，生產建置與驗證由 `package.json` 的 `verify:production` 串接。

既有 `ENEMIES` 同時是原有國內區域、戰爭及外交的索引，遠征三國必須先使用獨立設定，待外交整合時再把實際藩屬國加入既有邦交權威資料，不可直接擴充 `ENEMIES` 而改變十區征服條件。遠征戰力應沿用 `armyBasePowerMultiplier`、挑戰模式倍率、`battlePlayerSpecialPowerBonus`、`battleEnemyPowerReduction`、`battleLossMultiplier`、`nationalBattleCost`、`battleOutcome` 及後宮、科技、國策適用條件；這些函式仍須在 A 階段逐一核對疊加順序。

## 六階段順序與預計檔案

1. 共用核心與遷移：新增 `ClientExpedition.html`、`AppExpedition.html`、`scripts/verify-expedition.mjs`；修改 `Index.html`、`ClientContent.html`、`ClientShell.html`、`ClientRules.html`、`AppState.html`、`AppWarAndMain.html`、`package.json`。尚未完成的模式只展示解鎖資訊。
2. A 域外征服：擴充 `ClientExpedition.html` 戰鬥與結算，`AppExpedition.html` 部署和關卡畫面，`AppState.html` 年度朝貢，`AppWarAndMain.html`／`ClientContent.html` 現有禮部外交，再加 A 專屬測試。不得新增一套邦交資料。
3. B 無盡遠征：擴充相同核心與介面，`程式碼.js` 新增獨立最高關卡排行端點，維持原有榜單計分及資格，新增後端測試。
4. C 隨機戰役：核心保存固定種子、圖、節點、兵糧、士氣、軍費、兵力與結算 ID；加入直式地圖、十二事件、年度行軍限制與操作測試。
5. 史館、起居注、功名殿與既有人才科技政策整合，朝貢與長期平衡，桌面與手機適配。
6. 全量回歸、舊存檔及雲端重試、極高關卡、GAS 正式建置驗證。正式發佈及部署由另行授權決定。

## 待明確化數值與風險

- 原有最終關基準戰力 `P0` 需釐清採用最後一區原始 `strength` 還是已套用最後一關倍率的實際戰力，並用實際中後期存檔驗證。不可依玩家現有軍隊調整敵軍。
- A 的普通／進階關分布、三國年度基礎朝貢及 C 敵軍、補給、事件、缺糧士氣值尚需基於實際公式建立模擬。候選朝貢 800／1200／1800 不是正式值。
- `normalizeEnemyDiplomacy` 只接受原有十國，A 結束時須將藩屬寫入同一權威資料，同時使舊版隨機入侵與聯軍只讀原有敵國；和親、贈禮與外交政務需辨別實際藩屬。
- 本機與雲端保存整個 `gameState`，但雲端含修訂、鎖定與衝突保護。未知遠征版本在讀取前拒絕遷移，本機寫入與開新局皆被保護，避免覆寫原始資料；較新版本的雲端檔由現有載入失敗流程保留。
- A/B 每次戰鬥及 C 戰役結束都需要交易識別碼與結算狀態，避免連點、重新整理與雲端重試重複扣除或給獎。

## 階段 1 紀錄

新增遠征資料版本及規則版本、三國與 A/B/C 已鎖定的設定、三模式獨立戰功和陣容、舊檔一統解鎖、部署驗證以及未開放的遠征司入口。待決定的平衡值以 `null` 保留，沒有加入正式行動。原有資源和十區資料未在遷移時改寫。

測試：`npm run verify:production` 通過（含遠征資料遷移、冪等、舊檔解鎖、未知版本保留與本機防覆寫、陣容失效、模式隔離及現有正式驗證）。後續階段需再測雲端重試、外交與戰鬥回歸；目前 A/B/C 仍刻意關閉。
