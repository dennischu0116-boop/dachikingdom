# Cloudflare Pages 部署

此版本的遊戲網址為 https://dachikingdom.pages.dev/。Cloudflare Pages 的 Git 設定使用下列值。

| 欄位 | 值 |
| --- | --- |
| GitHub repo | `dennischu0116-boop/dachikingdom` |
| Production branch | `main`（完成下列發布準備後才切換） |
| Framework preset | None |
| Build command | `npm run build:pages` |
| Build output directory | `dist/pages` |
| Root directory | 留空（repository 根目錄） |

## v1.7.12 Pages 廣告版位

- `preview/v1.7.8-adsense-layout` 分支會由 `CF_PAGES_BRANCH` 自動開啟展示廣告版位預覽，不需要加入正式廣告變數。
- 預覽卡不載入 AdSense、不產生曝光或收益。寬度1824px、高度720px以上、文字100%，且能完整容納90rem遊戲主體、左右各160px直式版位及安全間距時才使用雙側廣告。朝堂在文字放大、高度不足或較窄畫面改用底部單一全寬版位；天下征伐、邊疆防守、遠征系統、管理疆域、中央與百官、上書房、後宮管理及科技研發則直接隱藏，不縮小遊戲區。開始畫面、載入中及全螢幕視窗存在時不掛載廣告，廣告不得覆蓋遊戲內容。
- 正式 Production 分支不會因這個預覽開關顯示模擬版位。
- 正式 AdSense 只會在 `CF_PAGES_BRANCH=main`、`QING_ADSENSE_PUBLISHER_ID` 格式有效，且未明確設定 `QING_ADSENSE_LIVE=false` 時載入。三個版位固定為左側 `8246994281`、右側 `8352779377`、底部 `1787371029`。切換 Production branch 前，既有廣告分支上的正式 Pages 仍沿用舊建置設定。
- Google AdSense 控制台的自動廣告須維持關閉；本專案不啟用錨定、插頁或全螢幕廣告。獎勵式廣告也維持停用。

## AdSense 啟用保護

- 所有非 `preview/v1.7.8-adsense-layout` 的 Cloudflare 預覽分支都強制關閉模擬版位；即使繼承 Production 變數，也不會載入真實 AdSense。
- `/about`、`/guide`、`/campaign`、`/cloud-save`、`/faq`、`/contact`、`/terms` 與 `/privacy` 是不含廣告的公開原創內容頁；開始畫面提供直接導覽。
- 開始畫面、設定、過場、彈窗與裁決畫面維持無廣告；同一組左右版位至少保留60秒，只有切換主要頁面且已滿60秒才重新掛載，同頁操作不刷新。空填、載入失敗或請求後30秒仍未完成的版位會收起。

## 接回 GAS

正式發布順序：先完成整合 PR 驗證並合併 `main`；確認 GAS source push Action 成功，再由維護者更新**現有** `/exec` 部署（保留網址與部署 ID）。接著核對下方兩項 Production 變數與 GAS 指令碼屬性，驗證同站 API，最後才把 Cloudflare Pages 的 Production branch 從 `feature/sponsor-ads` 改為 `main` 並部署。不要清除或重建玩家存檔或排行榜工作表。

1. 依專案批准的發布流程將含同站 API 的版本推送到 Google Apps Script，並更新原有正式 `/exec` 部署。原部署網址可沿用，既有 Google OAuth 重新導向 URI 繼續指向該網址。僅推送功能分支時，正式 GAS 的 GitHub Actions 部署不會執行。
2. 產生高熵機密，例如使用 `openssl rand -hex 32`，把同一值存入 GAS 專案的指令碼屬性及 Cloudflare Pages Production 的加密機密，名稱都使用 `QING_PAGES_API_SECRET`。請在各自控制台輸入機密。
3. 在 Pages Production 設定 `QING_GAS_EXEC_URL`，值為正式 Apps Script 網頁的 `https://script.google.com/macros/s/…/exec`。
4. 部署後，先核對遊客版、新站 OAuth、五槽讀寫及排行榜。使用同頁 Google 登入時，授權後按「返回大清帝國」回到新站。跨網址可從舊版下載備份並匯入新版。

### `/api/game` 回傳 503 時

- 回應為 `遊戲雲端連線尚未啟用。`：Pages Production 的 `QING_GAS_EXEC_URL` 不是完整正式 `/exec` 網址，或 `QING_PAGES_API_SECRET` 未設定／長度不足。到 Cloudflare Pages → Settings → Variables and Secrets 核對 Production 作用域，修正後重新部署；不要在 GitHub 或回報中貼出機密。這是 Pages 設定檢查，請先處理，再判斷 GAS。
- 回應為 `雲端操作失敗。`：GAS 已收到請求，但拒絕共用機密；核對 GAS → Project Settings → Script properties 的同名機密與 Pages 設定是否一致，並確認正式 `/exec` 已更新。
- 回應為 `遊戲雲端設定尚未完成。`（502）：正式 `/exec` 尚未包含 `qing-pages-v1` API；更新既有 GAS 部署的版本。其他 502 可檢查 GAS 執行記錄及現有部署存取權限。

回滾時保留既有玩家資料：Cloudflare Production branch 可先切回 `feature/sponsor-ads` 的已知正常部署；GAS 可將原 `/exec` 部署改回前一版本。Git 程式碼則以合併前備份標記 `backup/pre-sponsor-main-71aec51` 為依據，對合併提交建立 revert，不強制重設 `main`。

## AdSense 與獎勵廣告

- 網站可玩後，在 AdSense 新增 `dachikingdom.pages.dev`。若 Google 要求所有權驗證，將 AdSense 提供的公開 `ca-pub-…` ID 設為 Pages 的建置變數 `QING_ADSENSE_PUBLISHER_ID` 並重新部署。建置會為該 ID 產生所有權 meta 標記及根目錄 `ads.txt`。再依 AdSense 畫面進行驗證與送審。
- 網站通過審核後，重新部署 Production 即會啟用；若需緊急停用，設定 `QING_ADSENSE_LIVE=false` 並重新部署。一般展示廣告不提供任何遊戲資源或獎勵。
- v1.7.8 不啟用獎勵式廣告；以下後端驗證架構只保留供未來另案實作，不得設定 `QING_REWARD_ADS_ENABLED=true`。
- 通過 AdSense 審核後，在 Ad Manager 標準版確認網頁獎勵廣告、自動廣告來源、同意管理及後端驗證的資格與設定。Google 公開說明描述完成通知，但缺少本專案所需的通知驗證規格、交易識別及如何回傳玩家領獎識別碼。需以實際帳戶能力及平台正式規格完成並驗證後，才能啟用。
- 前端在玩家同意觀看後，向 GAS 建立一筆領獎請求，再以 GPT 的 `qing_reward_claim` 版位目標設定帶入識別碼。這個設定本身不能保證 Google 的完成通知會回傳此欄位。正式啟用的條件是 Google 的可驗證通知能提供與領獎請求的可靠對應。
- 完成 Google 通知驗證的伺服器可經 HTTPS POST 將 `{kind:"rewardCompletion",claimId,transactionId,secret}` 送往 GAS。機密使用獨立的 `QING_REWARD_VERIFIER_SECRET`。先依 Google 的正式規格驗證通知來源及完整性，並確認領獎識別碼、交易識別碼和版位，再從受信任的伺服器轉送。瀏覽器 API 不開放發獎。
- 核對完整流程和同意管理後，設定 GAS 的 `QING_REWARD_GPT_UNIT` 與 `QING_REWARD_ADS_ENABLED=true`。日常以 Ad Manager 的計費曝光報表監控免費額度。移除或將 `QING_REWARD_ADS_ENABLED` 設為 `false` 可停止新的領獎請求，已驗證的獎勵仍可同步。
