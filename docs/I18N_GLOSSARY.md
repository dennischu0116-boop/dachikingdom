# 《大清帝國》繁中／英文詞彙表

更新日期：2026-12-22（Asia/Taipei）

英文品牌暫定為 **The Qing Empire**。本表是 GAS、Pages、SPA、CrazyGames 共用翻譯的規範；實際顯示值由 `shared/i18n/catalog.json` 提供，核心詞彙放在 `shared/i18n/overrides.json`，具上下文的人工句子修正放在 `shared/i18n/reviewed-corrections.json`。

| 繁體中文 | 英文 | 備註 |
| --- | --- | --- |
| 大清帝國 | The Qing Empire | 暫定正式英文品牌 |
| 王朝 | Dynasty | 排名單位也是 Dynasty |
| 皇帝 | Emperor | 不翻譯玩家自訂皇帝姓名 |
| 年號 | Era Name | 不翻譯玩家自訂年號 |
| 太子 | Crown Prince | 皇位繼承人 |
| 皇子／公主 | Prince / Princess | 皇室子女 |
| 皇嗣 | Imperial Heir | 泛稱 |
| 妃嬪 | Consort | 不使用 concubine 作主要 UI 詞 |
| 佳人錄 | Gallery of Beauties | 收藏介面名稱 |
| 官員 | Official | 文武官共用 |
| 文官／武官 | Civil / Military Official | 人物類別 |
| 名臣 | Distinguished Ministers | 排行榜用語 |
| 文治 | Civil Ability | 人物能力 |
| 武力 | Martial Ability | 人物能力 |
| 資質 | Aptitude | 人物能力 |
| 忠誠 | Loyalty | 人物狀態 |
| 健康 | Health | 人物狀態 |
| 體力 | Energy | 皇帝行動資源 |
| 國庫 | Treasury | 銀兩資源與排行榜名稱 |
| 銀兩／兩 | Taels / taels | 清代貨幣重量單位；保留底層數值與單位 |
| 民心 | Public Support | 不翻成 popularity |
| 軍力 | Military Strength | 不翻成 force |
| 人口 | Population | 資源 |
| 科技 | Technology | 系統名稱 |
| 國策 | National Policy | 系統名稱 |
| 皇家寶庫 | Imperial Treasury | 物品系統 |
| 上朝 | Hold Court | 政務操作 |
| 年度結算 | Annual Settlement | 不改結算順序或公式 |
| 政務 | State Affairs | 奏摺／治理系統 |
| 天災 | Natural Disaster | 年度事件 |
| 邊疆危機 | Border Crisis | 持續事件 |
| 宮鬥 | Palace Intrigue | 內容分級需人工審閱 |
| 冷宮 | Cold Palace | 不使用 Cold House |
| 入朝／在朝 | Enter court service / Serving at court | 不翻成 enter North Korea 或其他現代國名 |
| 朝鮮 | Joseon | 遊戲時代國名，不使用 DPRK 或 North Korea |
| 天下統一 | Unification | `UNITY` 排行 |
| 在位年數 | Reign Length | `REIGN`，歷代皇帝最長在位 |
| 跨域征服 | Foreign Conquests | `FOREIGN` 排行 |
| 無盡遠征 | Endless Expedition | `ENDLESS` 排行 |
| 遠征戰功 | Expedition Merit | `MERIT` 排行 |
| 挑戰功勳 | Challenge Merit | `CHALLENGE` 排行 |
| 一般模式 | Standard Mode | 非挑戰模式 |
| 挑戰模式 | Challenge Mode | 保留既有難度及倍率 |
| 遊客模式 | Guest Mode | 不強制登入 |
| 本機存檔 | Local Save | 瀏覽器自動存檔 |
| 雲端存檔 | Cloud Saves | 官網 Firebase／CrazyGames Data 各自獨立 |
| 存檔槽位 | Save Slot | 固定五槽，不改格式 |
| 版本衝突 | Revision Conflict | 不以 overwrite 模糊處理 |
| 天下王朝排行榜 | Global Dynasty Leaderboards | 九項共用唯讀榜 |
| 歷史資料 | Historical | 不代表新後端驗證 |
| 已驗證 | Verified | 本階段正式提交仍關閉 |
| 公告 | Announcements | 共用 Workers/D1 讀取 |
| 系統設定 | Settings | 顯示、音訊、通知、存檔、遊戲 |
| 玩法說明 | How to Play | 教學入口 |
| 更新說明 | Release Notes | 版本紀錄 |

## 人名及自訂文字

- 歷史人物姓名採一致漢語拼音；沒有核定拼音時列入人工校對，不自行混用威妥瑪式或意譯。
- 玩家自訂王朝、皇帝、年號及自由文字只原樣顯示，不寫回翻譯後的值。
- 存檔內人物、物品、政策及事件識別碼不翻譯；本地化只作用於顯示層。
- 數字可依語系格式化；任何 K／M／B 縮寫都只能改顯示，不可改底層資源單位或公式。
