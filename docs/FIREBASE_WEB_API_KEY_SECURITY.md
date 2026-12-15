# Firebase Web API Key 安全設定

Firebase Web API Key 是用來辨識 Firebase 專案的公開 Web 設定之一，不等同服務帳戶私鑰，也不能取代 Firestore Rules。它仍應只放在被 Git 忽略的本機環境檔或受控建置環境，並在 Google Cloud Console 設定可用範圍。

## 測試專案建議

本專案的真實測試目標固定為 `daqingkingdom-spa-test`。設定限制時：

1. 在 Google Cloud Console 選擇測試專案所使用的 Web API Key。
2. 「應用程式限制」選擇網站（HTTP referrers）。
3. 只加入實際使用的測試來源，例如 Firebase Authentication 已授權的 `localhost`、明確連接埠及日後另行核准的測試網域。不要加入萬用正式網域。
4. 「API 限制」只允許目前 Firebase Web SDK 實際需要的 API。至少逐項核對 Identity Toolkit API、Token Service API 與 Cloud Firestore API；若 Console 顯示名稱不同，以網路請求及官方 Firebase 文件為準，先在測試專案驗證再收緊。
5. Firebase Authentication 的 Authorized domains 必須另外維護；API Key 的 referrer 限制不會自動取代它。
6. Firestore 的資料授權仍完全由 `firestore.rules` 判定。API Key 限制不能防止已知 Project ID 的直接請求，也不得為了通過測試而放寬 Rules。

## 驗證與輪替

- 限制完成後，另行驗證 Google 登入、登入恢復、五槽存檔、排行榜與公告讀取。
- Emulator 使用 `demo-dachikingdom-spa`，不依賴真實 Key；限制真實測試 Key 不應影響 `npm run verify:emulator`。
- 若 Key 曾出現在不受控位置，由專案擁有者在 Console 建立或輪替 Key，更新本機 `.env.test.local`，完成驗證後再停用舊 Key。
- 不要把 Key、OAuth token、服務帳戶金鑰或完整 `.env.test.local` 貼入 Issue、報告、提交紀錄或測試輸出。

本文件只提供操作指引；第五階段不會自行讀出、輪替或變更任何實際 Key。
