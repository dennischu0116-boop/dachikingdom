# Cloudflare Pages 部署

此版本的遊戲網址為 https://dachikingdom.pages.dev/。Cloudflare Pages 的 Git 設定使用下列值。

| 欄位 | 值 |
| --- | --- |
| GitHub repo | `dennischu0116-boop/dachikingdom` |
| Production branch | `feature/sponsor-ads` |
| Framework preset | None |
| Build command | `npm run build:pages` |
| Build output directory | `dist/pages` |
| Root directory | 留空（repository 根目錄） |

## Pages 廣告版位預覽

- `preview/v1.5.3-ad-layout` 分支會由 `CF_PAGES_BRANCH` 自動開啟展示廣告版位預覽，不需要加入正式廣告變數。
- 預覽卡不載入 AdSense、不產生曝光或收益。1536px 以上的朝堂使用左右各一個 160px 直式版位；較窄畫面改用底部單一橫幅，只用於核對行動／桌面版面。
- 正式 Production 分支不會因這個預覽開關顯示模擬版位。

## AdSense 重新送審

- 重新送審時，建置程式會在所有非 `preview/v1.5.3-ad-layout` 的 Cloudflare 分支強制關閉測試獎勵與版位預覽，即使舊的 Production 變數仍為 `true` 也不會編入正式頁；部署後仍應確認朝堂不顯示測試入口。
- `/about`、`/guide`、`/campaign`、`/cloud-save`、`/faq`、`/contact`、`/terms` 與 `/privacy` 是不含廣告的公開原創內容頁；開始畫面提供直接導覽。
- 送審期間不要設定正式展示廣告版位。AdSense 核准後才依朝堂內容區規則啟用，開始畫面、設定、戰爭、過場、彈窗與裁決畫面維持無廣告。

## 接回 GAS

1. 依專案批准的發布流程將含同站 API 的版本推送到 Google Apps Script，並更新原有正式 `/exec` 部署。原部署網址可沿用，既有 Google OAuth 重新導向 URI 繼續指向該網址。僅推送功能分支時，正式 GAS 的 GitHub Actions 部署不會執行。
2. 產生高熵機密，例如使用 `openssl rand -hex 32`，把同一值存入 GAS 專案的指令碼屬性及 Cloudflare Pages Production 的加密機密，名稱都使用 `QING_PAGES_API_SECRET`。請在各自控制台輸入機密。
3. 在 Pages Production 設定 `QING_GAS_EXEC_URL`，值為正式 Apps Script 網頁的 `https://script.google.com/macros/s/…/exec`。
4. 部署後，先核對遊客版、新站 OAuth、五槽讀寫及排行榜。使用同頁 Google 登入時，授權後按「返回大清帝國」回到新站。跨網址可從舊版下載備份並匯入新版。

## AdSense 與獎勵廣告

- 尚未取得廣告帳號時，只能在 `preview/v1.5.3-ad-layout` 預覽分支使用 Google 官方測試版位 `/22639388115/rewarded_web_example`；不需登入、不會產生收益，完成觀看只會在目前瀏覽器工作階段暫時顯示測試外框。Production 與其他 Cloudflare 分支一律忽略測試廣告變數。
- 網站可玩後，在 AdSense 新增 `dachikingdom.pages.dev`。若 Google 要求所有權驗證，將 AdSense 提供的公開 `ca-pub-…` ID 設為 Pages 的建置變數 `QING_ADSENSE_PUBLISHER_ID` 並重新部署。建置會為該 ID 產生所有權 meta 標記及根目錄 `ads.txt`。再依 AdSense 畫面進行驗證與送審。
- 通過 AdSense 審核後，在 Ad Manager 標準版確認網頁獎勵廣告、自動廣告來源、同意管理及後端驗證的資格與設定。Google 公開說明描述完成通知，但缺少本專案所需的通知驗證規格、交易識別及如何回傳玩家領獎識別碼。需以實際帳戶能力及平台正式規格完成並驗證後，才能啟用。
- 前端在玩家同意觀看後，向 GAS 建立一筆領獎請求，再以 GPT 的 `qing_reward_claim` 版位目標設定帶入識別碼。這個設定本身不能保證 Google 的完成通知會回傳此欄位。正式啟用的條件是 Google 的可驗證通知能提供與領獎請求的可靠對應。
- 完成 Google 通知驗證的伺服器可經 HTTPS POST 將 `{kind:"rewardCompletion",claimId,transactionId,secret}` 送往 GAS。機密使用獨立的 `QING_REWARD_VERIFIER_SECRET`。先依 Google 的正式規格驗證通知來源及完整性，並確認領獎識別碼、交易識別碼和版位，再從受信任的伺服器轉送。瀏覽器 API 不開放發獎。
- 核對完整流程和同意管理後，設定 GAS 的 `QING_REWARD_GPT_UNIT` 與 `QING_REWARD_ADS_ENABLED=true`。日常以 Ad Manager 的計費曝光報表監控免費額度。移除或將 `QING_REWARD_ADS_ENABLED` 設為 `false` 可停止新的領獎請求，已驗證的獎勵仍可同步。
