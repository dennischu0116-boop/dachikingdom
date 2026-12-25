# 《大清帝國》專案狀態與交接入口

> 以 GitHub `main` 為長期資訊來源。本頁記錄**最後已驗證**的正式狀態；一般 commit 不代表各平台已發布。接手時先讀 [協作規則](../AGENTS.md)，再依任務選讀下方文件。部署前仍須回讀各平台控制台。

## 專案與版本

| 項目 | 狀態 |
|---|---|
| 遊戲 | 《大清帝國》；英文名稱 The Qing Empire |
| Repository／正式開發分支 | [dennischu0116-boop/dachikingdom](https://github.com/dennischu0116-boop/dachikingdom)／`main` |
| Repository 遊戲版本 | `package.json` 的 `2.0.0`；日常開發提交用 Git SHA 辨識，不自動發布或增版 |
| 最近正式發布 | **v2.0.0**，2026-12-25 UTC；來源 `14e3295bfa0b36d9a3cd7eba8c7f258e320b2aea`（下方三個正式入口） |
| 遷移狀態 | SPA Phase 01～10 與主分支整合完成；`migration/spa` 留作歷史及回復參考，不作長期開發分支 |
| 主要目標 | 一份共用遊戲核心及規則，依平台獨立提供登入、存檔、廣告與發布；維持既有玩家資料及相容性 |

## 平台狀態

下表的「版本」是**平台最後已驗證的發布版本**，與日後 `main` 最新開發 SHA 分開。Workers、D1 與 Firebase 有自己的契約／部署版本，不跟隨遊戲版本號。

| 平台 | 正式入口與最後已驗證版本 | 架構、發布及維護重點 |
|---|---|---|
| GAS 正式版 | [既有 `/exec`](https://script.google.com/macros/s/AKfycbw-Mnwmb042CXx9EvGQtUW9DElXiM-sEMHoOOtF_d_1AyXo1q_0gnOdPPCGPfFjdFmX/exec)，v2.0.0／Apps Script `@73` | GAS 後端；原有 Google 帳號／Drive 五槽存檔及本機備份；無廣告。從核准 SHA 手動推 source，再**另行**更新既有 `/exec`，不可建立替代正式入口。 |
| 舊 Cloudflare Pages 廣告站 `dachikingdom` | [dachikingdom.pages.dev](https://dachikingdom.pages.dev/)，v2.0.0 | Pages Function 代理既有 GAS；沿用 GAS 登入及五槽存檔。原有 AdSense Publisher／三個版位營運中，`ads.txt` 已驗證。Git 連 `main`，Production 自動部署**暫停**、Preview 保留；正式發布須獨立授權與部署，切勿因普通 merge 重新開啟自動部署。 |
| 新 SPA 官網 `daqingkingdom` | [daqingkingdom.pages.dev](https://daqingkingdom.pages.dev/)，v2.0.0 | 獨立 Pages Direct Upload，無舊站 Pages Function；Firebase Auth／Firestore 五槽雲存檔及本機備份；Workers／D1 供公開排行、公告。AdSense 驗證內容在站上，但 `VITE_ADSENSE_LIVE=false`，審核與正式廣告尚未完成。與 GAS 帳號／存檔不自動同步。 |
| CrazyGames | 尚無正式遊戲網址／正式發布版本；v2.0.0 專用 ZIP **已建置，未送審** | 使用 CrazyGames SDK 帳號、訪客模式與 Data SDK 五槽存檔；獨立於 Firebase、GAS；不含 AdSense。Developer Portal Preview、Game ID、正式 iframe origin 與平台人工驗收尚待完成。 |
| Cloudflare Workers／D1 | [daqingkingdom-api.dennischu0116.workers.dev](https://daqingkingdom-api.dennischu0116.workers.dev/)；**實際 Worker 部署版本尚未查核** | D1 `daqingkingdom-db`，binding `DB`；公開九項排行榜與公告 API。`rankedWrites=false`、`rankedVerification=false`；一般遊戲發布不必重部署。正式 D1 資料不可用測試 fixture 覆蓋。 |
| Firebase | Production Project ID `daqingkingdom-spa`；Test Project ID `daqingkingdom-spa-test`；**遠端 Rules／Indexes 目前版次尚未查核** | 官網 SPA 專用 Auth／Firestore；Google、匿名遊玩與五槽存檔，Rules 管理帳號隔離。最後確認維持 Spark 免費方案；發布 Rules／Indexes 須獨立核准，不能因一般遊戲更新無條件發布。 |

CrazyGames 與官網帳號／存檔分離；舊站與 GAS 使用其原有資料路徑。完整端點、環境設定與回滾步驟請查 [發布指南](RELEASE_GUIDE.md)。不要從歷史遷移報告的「當前」字樣推斷今天的 Production 版本。

## v2.0.0 發布與回滾紀錄

來源：2026-12-25 UTC 已驗證的發布 manifest、[main CI](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51715165251)、[GAS source](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51716260222) 與 [GAS web app](https://github.com/dennischu0116-boop/dachikingdom/actions/runs/51721693943) 紀錄。發布來源均為 `14e3295bfa0b36d9a3cd7eba8c7f258e320b2aea`。日後若另有發布，先核對控制台並更新本表。

| 平台 | v2.0.0 正式 deployment | 上一個已驗證回滾點 | 發布時證據及限制 |
|---|---|---|---|
| GAS | `AKfycbw-Mnwmb042CXx9EvGQtUW9DElXiM-sEMHoOOtF_d_1AyXo1q_0gnOdPPCGPfFjdFmX`，既有 `/exec` `@73` | 同一 deployment `@72` | `/exec` HTTP 200、顯示 v2.0.0；未用正式玩家帳號寫入驗收。 |
| 舊 Pages `dachikingdom` | `a93e63af-29f2-44eb-8a90-2332a38bbfd4` | `555dec35-c915-4735-9da2-ad84293c1f77` | 顯示 v2.0.0；舊廣告設定／`ads.txt` 與 GAS 五槽代理檢查通過；實際廣告填充未作人工保證。 |
| 新 SPA `daqingkingdom` | `4b236562-39f4-476a-be85-911844b34bfc` | `27e9a0c9-a959-4261-81f2-6eff49c499cd` | 顯示 v2.0.0；中文／英文公開頁、AdSense LIVE=false、無舊站 Pages Function；正式帳號存檔寫入尚待人工回歸。 |

**禁止使用** SPA deployment `16a2c034-58d9-4e81-8f8a-f752d54ef7dc` 回滾：該次上傳誤帶舊站 Pages Function，已由乾淨的正式部署取代。回滾前仍應在控制台確認目標 deployment 可用且來源正確，勿只憑短 SHA 或版本字樣選取。

## 待辦與驗收邊界

| 狀態 | 項目 |
|---|---|
| 已完成 | Phase 01～10、v2.0.0 共用核心與三個正式入口發布；公開網站、版本、基礎 API 與發布建置檢查。 |
| 待人工驗收 | 正式 Google 帳號登入／登出、五槽新增／讀取／覆蓋／改名／刪除／衝突與跨帳號隔離的**發布後**回歸；使用專門測試王朝，不動既有重要玩家存檔。 |
| 待人工驗收 | 新 SPA AdSense 網站審核、CMP 與正式廣告開關；任何啟用均需另案授權。 |
| 暫緩 | CrazyGames Portal Preview 的真實帳號、存檔、桌面／手機、生命週期、內容分級與素材驗收及正式送審；目前未確認正式 Game ID／origin。 |
| 長期規劃 | 完整可信排行榜、防作弊、歷史資料匯入及可能的跨平台玩家資料遷移；正式排行寫入與驗證仍關閉。 |

以上待辦不阻擋日常遊戲功能開發。Mock／Emulator 與 CI 通過不等於正式帳號或平台人工驗收；未確認的遠端版本與用量不得推測。

## 文件索引

| 工作 | 入口 |
|---|---|
| 必守協作規則；日常開發；正式發布／回滾 | [AGENTS.md](../AGENTS.md)、[DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md)、[RELEASE_GUIDE.md](RELEASE_GUIDE.md) |
| 玩家可見完整玩法與更新說明來源 | [ClientContent.html](../ClientContent.html) 的 `TUTORIAL_CONTENT` 與版本條目、[ClientRules.html](../ClientRules.html)；在遊戲內「玩法說明／How to Play」閱讀最終呈現 |
| 國際化詞彙與維護 | [I18N_GLOSSARY.md](I18N_GLOSSARY.md)、[I18N_MAINTENANCE.md](I18N_MAINTENANCE.md) |
| SPA AdSense；CrazyGames 上架 | [ADSENSE_SPA_DEPLOYMENT.md](ADSENSE_SPA_DEPLOYMENT.md)、[CRAZYGAMES_SUBMISSION.md](CRAZYGAMES_SUBMISSION.md)、[CRAZYGAMES_COMPLIANCE.md](CRAZYGAMES_COMPLIANCE.md) |
| 平台建置、後端與測試 | [pages/DEPLOY.md](../pages/DEPLOY.md)、[workers/README.md](../workers/README.md)、[FIREBASE_EMULATOR.md](FIREBASE_EMULATOR.md)、[PHASE07_PRODUCTION_RUNBOOK.md](PHASE07_PRODUCTION_RUNBOOK.md)（後兩份含歷史驗收背景） |
| SPA 遷移歷史 | [Phase 07](../SPA_MIGRATION_PHASE07.md)、[Phase 08](../SPA_MIGRATION_PHASE08.md)、[Phase 09](../SPA_MIGRATION_PHASE09.md)、[Phase 10](../SPA_MIGRATION_PHASE10.md)；更早 Phase 02～06 報告僅於追查歷史時閱讀 |

## 維護本頁

正式版本發布、正式 deployment 或回滾點變更、平台新增／停用、重要架構決策改變、重大待辦完成時，核對控制台及證據後更新本頁，標明日期與來源 SHA。普通功能 commit 不必更新全部交接文件。協作規則、開發流程或發布方法改變時，才同步更新對應的 `AGENTS.md`、`DEVELOPMENT_GUIDE.md` 或 `RELEASE_GUIDE.md`。重大決策應留在 GitHub PR／文件，避免只存在單一對話中。
