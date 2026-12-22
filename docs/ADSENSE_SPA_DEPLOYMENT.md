# SPA 官網 AdSense 申請與部署指南

本文件只整理 `daqingkingdom.pages.dev` 的部署與審核步驟。未取得專案擁有者明確確認前，不部署、不提交 AdSense 審核，也不把 `VITE_ADSENSE_LIVE` 設為 `true`。

## 1. 安全開關

新版 SPA 採四層條件：production 建置、有效的 `ca-pub-` 發布商編號、`VITE_ADSENSE_LIVE=true`、目前 hostname 精確包含於 allowlist。任何一項不符都不載入 Google 廣告程式。

建議先只做網站所有權驗證：

```text
VITE_ADSENSE_PUBLISHER_ID=ca-pub-你的16位數編號
VITE_ADSENSE_LIVE=false
VITE_ADSENSE_PREVIEW_MODE=false
VITE_ADSENSE_ALLOWED_HOSTS=daqingkingdom.pages.dev
```

此設定會產生 `google-adsense-account` meta 與 `/ads.txt`，但不載入展示廣告。版位檢查則另用 Preview 環境的 `VITE_ADSENSE_PREVIEW_MODE=true`；Preview 模式不向 Google 發送廣告請求。

## 2. AdSense 網站申請

1. 登入 AdSense，按「網站」→「新增網站」。
2. 輸入 `daqingkingdom.pages.dev`，不要輸入舊站 `dachikingdom.pages.dev`。
3. 選擇以 AdSense 程式碼、`ads.txt` 或 meta 驗證。新版 SPA 同時準備 meta 與 `ads.txt`。
4. 先部署 `LIVE=false` 的驗證版本，確認：
   - `https://daqingkingdom.pages.dev/ads.txt` 可公開讀取；
   - 首頁原始碼含正確的 `google-adsense-account`；
   - `/about/`、`/guide/`、`/terms/`、`/privacy/` 及 `/en/...` 可公開讀取；
   - 內容頁沒有 `adsbygoogle.js`。
5. 回到 AdSense 按「驗證」或「要求審查」。Google 說明審查通常需數日，個別情況可能需 2–4 週。

送審不是部署的一部分，必須由帳戶擁有者確認後手動執行。

## 3. 隱私與同意管理

- 隱私權頁已說明 Firebase Authentication、Firestore、Cloudflare Workers／D1、Google AdSense、Cookie 及玩家選擇。
- EEA、英國與瑞士的個人化廣告必須使用 Google 認證、符合 IAB TCF 的 CMP。
- 建議在 AdSense「隱私權與訊息」使用 Google CMP 的三按鈕訊息（同意／不同意／管理選項）。不要以遊戲內自製彈窗取代認證 CMP。
- 自動廣告保持關閉；本階段只使用三個既有展示版位，不啟用錨定、插頁或獎勵式廣告。

## 4. 審核通過後啟用

審核通過後仍需再次取得部署確認，才把 production 的 `VITE_ADSENSE_LIVE` 改為 `true` 並重新建置。部署後檢查：

- 只有 `daqingkingdom.pages.dev` 能載入廣告；Preview 與 localhost 不載入。
- 寬度至少 1824px 且遊戲字體為 100% 時使用朝堂左右版位；其他尺寸使用朝堂底部版位。
- 開始畫面、系統設定、戰爭部署、動畫、事件彈窗與獨立內容頁沒有廣告。
- `data-ad-status=unfilled` 或 12 秒無結果時版位收合。
- 廣告不覆蓋控制、不鄰接誤觸區，也不改變遊戲資源、勝率、存檔或排行榜。

## 5. 官方參考資料（查核日期：2026-12-22）

- [網站內容與導覽要求](https://support.google.com/adsense/answer/7299563)
- [新增網站與審核](https://support.google.com/adsense/answer/12169212)
- [ads.txt 指南](https://support.google.com/adsense/answer/12171612)
- [隱私權政策與 Cookie 揭露](https://support.google.com/adsense/answer/7549925)
- [歐洲地區認證 CMP 要求](https://support.google.com/adsense/answer/13554116)
- [Google CMP](https://support.google.com/adsense/answer/16918505)
- [廣告不得干擾內容或操作](https://support.google.com/publisherpolicies/answer/11035030)
- [關閉 Auto ads](https://support.google.com/adsense/answer/9305577)

## 6. 回復

Cloudflare Pages 保留上一個 deployment。若啟用後發現政策、版面或載入問題，先把 `VITE_ADSENSE_LIVE=false` 重新部署；必要時回退上一個已驗證 deployment。此操作不需要變更 Workers、D1、Firebase、玩家資料、GAS 或舊廣告網站。
