# SPA 遷移 Phase 09：官網廣告整合

狀態：v1.7.14 AdSense 驗證版已部署並送交網站審查；v1.7.15 多頁面桌面雙側版位已完成程式整合，尚未部署，正式廣告仍關閉。

## 1. 分支與同步基準

- 開發分支：`migration/spa`。
- 開始基準：`95c8bb85c0017a0cc29a62388000bf4aeaa9fe57`。
- 查核時 `origin/main`：`15ff6a01ec02021784bcfa31450cbbf51ca3a6c8`。
- `migration/spa` 已包含 main，領先 49、落後 0；main 沒有新增需同步的提交。
- 已部署驗證版本：v1.7.14。
- 目前開發版本：v1.7.15。
- Phase 09 實作提交：`6a4d6c5305131771b15e83ce17cc22130895b419`。
- GitHub Actions：[51077951892](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51077951892) 全部通過（Linux、Windows、Firebase Emulator／CrazyGames browser）。
- v1.7.15 多頁面版位提交：`2dc24fe740384a3820b0ff6a8474e64eee2035b4`。
- v1.7.15 GitHub Actions：[51385652177](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51385652177) 全部通過（Linux 1m35s、Windows 3m49s、Firebase Emulator／CrazyGames browser 2m26s）。

## 2. 完成內容

| 項目 | 結果 | 實作 |
|---|---|---|
| 三個既有展示版位 | 通過 | 沿用 `throne-left`、`throne-right`、`throne-bottom` 及原 slot ID，不新建版位 |
| 響應式策略 | 通過 | 1824px 以上使用雙側；較窄畫面使用底部；沿用字體縮放與朝堂安全區域 |
| 空廣告收合 | 通過 | 監聽 `data-ad-status`；unfilled 或 12 秒無結果時移除版位 |
| Preview 保護 | 通過 | Preview 只顯示本機版位，不載入 Google script |
| Production 保護 | 通過 | 必須同時符合 production、有效 publisher ID、LIVE=true、精確 hostname allowlist |
| 網站驗證 | 通過 | 有 publisher ID 時產生 meta 與根目錄 `ads.txt`；LIVE 可保持 false |
| 公開內容 | 通過 | 新增 8 個繁中與 8 個英文頁面、canonical、hreflang、sitemap、robots |
| 隱私與同意 | 通過（程式／文件） | 說明 Firebase、Firestore、Workers/D1、Cookie；要求採 Google 認證 CMP |
| CrazyGames 隔離 | 通過 | 專用入口未匯入 SPA ads module，既有 build verifier 禁止 AdSense |
| GAS 隔離 | 通過 | GAS 不設定 `QING_WEB_CONTENT_SITE`，維持無廣告 |
| 獎勵廣告 | 通過 | `qingRewardAdsEnabled=false`，未啟用或新增獎勵 |
| 多頁面桌面雙側版位 | 通過（程式） | v1.7.15 將原左右版位安全重用於朝堂、天下征伐、邊疆防守、遠征、管理疆域、中央與百官、上書房、後宮及科技研發 |

## 3. SPA 專屬架構

`src/spa/ads.ts` 是新版官網的啟動層。它只設定內容站與展示廣告全域值，沒有改變 Firebase/Web Adapter。這避免把 `QING_PAGES_GAME` 設為 true 而錯誤啟用舊 GAS/Pages transport。

預設 `VITE_ADSENSE_LIVE=false`。`VITE_ADSENSE_ALLOWED_HOSTS` 使用 exact match，`preview.daqingkingdom.pages.dev` 及惡意後綴不會繼承正式站資格。Publisher ID 只在 live 條件完整時傳入遊戲 runtime；所有權驗證的公開 meta／ads.txt 由建置後處理產生。

內容頁不載入 AdSense。v1.7.15 的遊戲頁只在九個明確允許的主要畫面重用左右版位；廣告保持在遊戲主體外側，不插入人物卡、戰鬥選項或操作按鈕。只有視窗寬度至少 1824px 且文字比例為 100% 才顯示雙側版位；手機、平板、窄螢幕、彈窗、轉場及結果揭曉期間隱藏。朝堂既有較窄畫面底部版位維持原規則，其他頁面不新增底部廣告。

九個允許畫面為：`THRONE`、`WAR`、`DEFEND`、`EXPEDITION`、`PROVINCES`、`MINISTERS`、`SCHOOL`、`HAREM`、`WORKS`。所有畫面沿用 `throne-left=8246994281` 與 `throne-right=8352779377`，未建立新廣告單元；朝堂底部仍沿用 `1787371029`。未填充、逾時或載入失敗均會收合。

## 4. AdSense 規範查核

依 2026-12-22 查核的 Google 官方文件：網站需有原創內容與清楚導覽；隱私權政策需揭露 Cookie；EEA／英國／瑞士需使用 Google 認證 CMP；廣告不可干擾操作或造成誤觸。完整來源與申請步驟見 `docs/ADSENSE_SPA_DEPLOYMENT.md`。

建議流程是先以 publisher ID + `LIVE=false` 部署驗證版本，再由使用者新增 AdSense 網站並要求審查。通過後另行確認，才啟用 live ads。Auto ads 保持關閉。

## 5. 測試

| 指令 | 結果 |
|---|---|
| `npm run test:spa:ads` | 通過：正式 hostname、preview、development、無效 publisher、惡意 hostname fail closed |
| `npm run typecheck:spa` | 通過 |
| `npm run build:spa` | 通過；生成遊戲、雙語內容頁、robots 與 sitemap |
| `npm run verify:spa:site` | 通過；內容、隱私、無廣告頁、三版位與 host allowlist |
| `npm run verify:production` | 通過：GAS production bundle 及既有玩法、排行、戰爭、遠征與存檔驗證 |
| `npm run verify:spa` | 通過：型別、建置、三版位、host allowlist、雙語公開內容及平台介面 |
| `npm run verify:crazygames` | 通過：專用產物未包含 Firebase bootstrap、GAS transport 或 AdSense |
| `npm run verify:workers` | 通過：API、安全、排行寫入拒絕與 100／1,000／10,000 fixture |
| `npm run verify:all` | 通過：以上完整集中回歸 |
| `npm run verify:emulator` | 通過：Rules、模擬登入、五槽、衝突、舊存檔、離線、桌面／手機；預設 SPA 未載入 AdSense |
| `npm run verify:phase07:env` | 通過：正式 Firebase／API 設定完整且 Emulator 關閉；未輸出實際值 |
| AdSense ownership fixture | 通過：虛構 publisher 產生 meta／ads.txt，`LIVE=false` 時無 Google script |
| `git diff --check` | 通過 |
| GitHub Actions 51077951892 | 通過：Linux 2m03s、Windows 4m52s、Emulator 2m05s |
| GitHub Actions 51385652177 | 通過：v1.7.15 Linux 1m35s、Windows 3m49s、Emulator／CrazyGames browser 2m26s |

實際部署 ZIP：`/workspace/phase09-artifacts/daqingkingdom-spa-v1.7.14-adsense-verification.zip`，57,954,592 bytes，SHA-256 `430cc804b7e7edfee47d5fa8207f08b39651c0c35f42ef94d41a96f258bfdc87`。使用者已透過 Direct Upload 部署至 `https://daqingkingdom.pages.dev`；公開首頁版本、`ads.txt` 及中英文隱私頁均已查核。建置包含公開 publisher 驗證資料，但 `VITE_ADSENSE_LIVE=false`，未載入正式展示廣告。

## 6. 尚未執行與人工事項

- v1.7.14 已部署；使用者已於 2026-12-24 在 AdSense 新增 `daqingkingdom.pages.dev`、完成所有權驗證並送出網站審查。
- v1.7.15 尚未部署；推送程式碼及 CI 通過不代表可更新正式站，仍需另行取得部署確認。
- 尚未在 AdSense 啟用 Google 認證 CMP；應由帳戶擁有者在申請流程操作。
- 尚未用真實廣告回應人工確認 filled／unfilled、桌面雙側與手機底部版位。
- 審核通過且另行確認前 `VITE_ADSENSE_LIVE` 必須維持 false；目前沒有 AdSense／DoubleClick 正式請求。

## 7. 提前合併 main 評估

技術上 migration/spa 已包含 main，可規劃整合；目前不建議立即合併。main 的既有 GitHub Actions 會部署 GAS，而 migration/spa 同時包含 SPA、Workers、CrazyGames、i18n 與尚未啟用的 AdSense 架構。若現在合併，會把部署責任與多平台設定一次移入正式主線，回復範圍過大。

建議 Phase 10 先：保護 main、自動部署依平台拆分、明確設定 SPA production/preview secrets、建立不觸發 GAS 的文件／前端變更規則，再以 fast-forward 或受控 PR 合併。不得直接把舊 GAS API 代理當成 Workers 後端，也不得覆蓋 `dachikingdom.pages.dev`。

## 8. 結論

Phase 09 的驗證版部署與網站審查申請已完成；Google 審查結果、CMP 設定、v1.7.15 部署及 live ads 啟用仍是彼此分開、需使用者確認的操作。v1.7.15 只擴大既有桌面左右版位的安全顯示範圍，沒有修改玩法、平衡、排行公式、存檔格式、正式服務或玩家資料。
