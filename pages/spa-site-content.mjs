export const spaSiteLinks = [
  ['about', '遊戲介紹', 'About'],
  ['guide', '玩法指南', 'How to Play'],
  ['campaign', '戰役規則', 'Campaign Rules'],
  ['cloud-save', '雲端存檔', 'Cloud Saves'],
  ['faq', '常見問題', 'FAQ'],
  ['contact', '聯絡方式', 'Contact'],
  ['terms', '服務條款', 'Terms'],
  ['privacy', '隱私權政策', 'Privacy']
];

const zh = [
  ['about', '遊戲介紹', '統治、改革並延續你的大清王朝。', [
    ['原創策略模擬', '《大清帝國》是免費的原創網頁策略遊戲。玩家管理國庫、人口、民心、軍隊、官員與皇室，在每年有限的體力中作出長期決策。'],
    ['勝利與失敗', '完成戰役的天下統一是主要目標；國庫、人口或民心崩潰也可能終結王朝。皇帝駕崩後，可由合資格皇嗣繼承並延續歷史。'],
    ['公平營運', '一般展示廣告不影響遊戲結果或提供獎勵。獎勵式廣告、付費資源與可信排行榜提交目前皆未啟用。']
  ]],
  ['guide', '玩法指南', '第一年先看資源，再處理政務，最後進入下一年。', [
    ['基本流程', '先查看國庫、人口、民心、軍隊、健康與體力。前往朝堂處理官職和政務，再依資源安排建設、外交或軍事，最後按「結束本年」。'],
    ['長期治理', '高稅與募兵能帶來短期收益，卻會影響人口與民心。官員能力、忠誠與貪腐會改變治理效果，皇室與繼承則決定王朝能否跨世代延續。'],
    ['保存進度', '遊戲會自動保存到目前瀏覽器。可隨時下載備份；選擇 Google 登入後，另可使用五個相互隔離的 Firestore 雲端槽位。']
  ]],
  ['campaign', '戰役規則', '了解戰役進度、外交、防守、失城收復與天下統一。', [
    ['二十五關戰役', '敵國依強弱拆分為固定關卡。中間據點只記錄戰役進度，完成該國最終關後才取得正式領土。'],
    ['戰爭準備', '主將、副將、軍師、兵力、忠誠與人物技能都會影響結果。戰敗、相持、反攻與失城收復沿用遊戲內公開規則。'],
    ['排行榜狀態', '九項排行榜目前提供歷史資料唯讀查詢；正式可信成績提交仍關閉，未驗證成績不會冒充 verified。']
  ]],
  ['cloud-save', 'Google 登入與雲端存檔', '不登入也能完整遊玩；登入後可選用五槽雲端存檔。', [
    ['三種保存方式', '本機自動存檔適合日常遊玩；下載備份可自行保存與匯入；Google 登入玩家可在 Firebase Firestore 使用五個雲端槽位。'],
    ['安全與隔離', '每個槽位保留 revision 與 slot identity 衝突保護。帳號、測試環境與正式環境彼此隔離，遊戲不會取得 Google 密碼。'],
    ['跨裝置建議', '切換裝置前先下載備份。遇到版本衝突時，先比較時間與摘要，再決定讀取或覆蓋；服務中斷不影響本機遊玩和下載存檔。']
  ]],
  ['faq', '常見問題', '遊戲、存檔、手機、排行榜及廣告的常見答案。', [
    ['需要付費嗎？', '不需要。官網以 Cloudflare Free 與 Firebase Spark 為營運目標，沒有必須付費才能繼續的關卡。'],
    ['手機可以玩嗎？', '可以。主要介面會依螢幕寬度重新排列。若裝置效能有限，可在設定降低動態效果或調整文字比例。'],
    ['廣告會擋住操作嗎？', '不會。展示廣告只安排在朝堂外側或內容下方；開始設定、彈窗、戰爭部署及獨立內容頁不放送廣告，無填充時版位自動收合。'],
    ['API 中斷怎麼辦？', '排行榜與公告會顯示暫時無法使用，但不會阻止普通遊玩、本機存檔或下載備份。']
  ]],
  ['contact', '聯絡方式', '透過 GitHub 回報問題或提出建議。', [
    ['錯誤回報', '請在 GitHub Issues 提供版本、裝置、瀏覽器、操作步驟與實際結果。請勿公開完整存檔、登入權杖、API 金鑰或私人資料。'],
    ['聯絡入口', '<a class="button" href="https://github.com/dennischu0116-boop/dachikingdom/issues">前往 GitHub Issues</a>']
  ]],
  ['terms', '服務條款', '使用本網站時適用的基本規則。', [
    ['服務內容', '網站提供免費策略遊戲、本機與選用雲端存檔、公開唯讀排行榜及公告。第三方服務或維護可能造成短暫中斷，玩家應自行保存重要備份。'],
    ['可接受使用', '不得破壞服務、偽造排行、繞過驗證、散布惡意程式、侵犯他人權利，或製造無效廣告流量。'],
    ['第三方服務', 'Firebase、Cloudflare、GitHub 及 Google AdSense 各自適用其條款與政策。本網站只在提供相關功能所需範圍內使用它們。']
  ]],
  ['privacy', '隱私權政策', '本網站如何處理遊戲進度、登入、雲端存檔、公開資料與廣告資料。', [
    ['本機與雲端資料', '遊戲會在瀏覽器保存進度與偏好。玩家主動登入 Google 後，Firebase Authentication 用於識別帳號，Firestore 用於五槽存檔、revision 與 slot identity 核對。'],
    ['排行榜與公告', 'Cloudflare Workers 與 D1 提供公開唯讀排行榜和公告。公開資料可能包含遊戲內名稱、規則版本、歷史成績與玩家選用頭像；請勿在自訂名稱中填入敏感資料。'],
    ['廣告與 Cookie', '網站通過審查並明確啟用後，Google AdSense 可能使用 Cookie、IP 位址、裝置資訊或網頁信標來放送與衡量廣告、限制頻率及偵測無效流量。獨立內容頁不放送廣告。適用地區會使用 Google 認證的同意管理平台。'],
    ['你的選擇', '不登入仍可遊玩。你可以下載備份、刪除雲端槽位、登出帳號或清除瀏覽器資料。詳見 <a href="https://policies.google.com/technologies/partner-sites?hl=zh-TW">Google 合作夥伴網站資料說明</a>。最近更新：2026 年 12 月 22 日。']
  ]]
];

const en = [
  ['about', 'About the Game', 'Rule, reform, and preserve your own Qing dynasty.', [
    ['An original strategy simulation', 'The Qing Empire is a free browser strategy game about governing a dynasty. Balance the treasury, population, public support, army, officials, and royal family while making long-term decisions with limited Energy each year.'],
    ['Victory and defeat', 'Unifying the realm through the campaign is the main objective. A collapsed treasury, population, or public support can end the dynasty. When an emperor dies, an eligible heir may continue its history.'],
    ['Fair operation', 'Display ads never change game outcomes or grant rewards. Rewarded ads, paid resources, and verified leaderboard submissions are currently disabled.']
  ]],
  ['guide', 'How to Play', 'Read your resources, handle court affairs, then advance to the next year.', [
    ['The basic loop', 'Review the Treasury, Population, Public Support, Army, Health, and Energy. Handle appointments and court affairs, spend resources on development, diplomacy, or war, and then select End Year.'],
    ['Long-term rule', 'High taxes and recruitment offer short-term gains but can damage population and public support. Officials, corruption, the royal family, and succession all shape the dynasty over generations.'],
    ['Saving progress', 'Progress is saved automatically in this browser. You may download a backup at any time. After choosing Google Sign-In, you can also use five isolated Firestore cloud slots.']
  ]],
  ['campaign', 'Campaign Rules', 'Learn about campaign progress, diplomacy, defense, reconquest, and unification.', [
    ['Twenty-five-stage campaign', 'Enemy nations are divided into fixed stages. Intermediate strongholds track campaign progress only; permanent territory is awarded after the nation’s final stage.'],
    ['Preparing for war', 'Your commander, deputy, strategist, troops, loyalty, and character abilities all affect the result. Defeats, stalemates, counterattacks, and reconquest follow the rules shown in the game.'],
    ['Leaderboard status', 'The nine leaderboards currently provide read-only historical results. Verified score submission remains disabled, and unverified results are never presented as verified.']
  ]],
  ['cloud-save', 'Google Sign-In and Cloud Saves', 'The full game works without an account; signing in adds five optional cloud slots.', [
    ['Three ways to save', 'Local autosaves are designed for everyday play. Downloaded backups can be stored and imported manually. Signed-in players may use five Firebase Firestore cloud slots.'],
    ['Safety and isolation', 'Each slot retains revision and slot-identity conflict protection. Accounts, test data, and production data remain isolated. The game never receives your Google password.'],
    ['Moving between devices', 'Download a backup before changing devices. If a conflict appears, compare timestamps and summaries before loading or overwriting. An online-service outage does not block local play or downloads.']
  ]],
  ['faq', 'Frequently Asked Questions', 'Answers about play, saves, mobile support, leaderboards, and ads.', [
    ['Does the game require payment?', 'No. The official site targets Cloudflare Free and Firebase Spark, and there are no paywalls required to continue playing.'],
    ['Can I play on mobile?', 'Yes. Core screens rearrange for narrower displays. On slower devices, reduce motion or adjust text size in Settings.'],
    ['Can ads cover controls?', 'No. Display ads are limited to the outer sides of the throne screen or below its content. They do not appear on setup, dialogs, battle deployment, or these public information pages, and empty units collapse.'],
    ['What if an API is unavailable?', 'Leaderboards and announcements show a temporary error, but normal play, local saves, and downloaded backups remain available.']
  ]],
  ['contact', 'Contact', 'Report issues or suggest improvements through GitHub.', [
    ['Bug reports', 'In GitHub Issues, include the version, device, browser, steps, and observed result. Never post a complete save, sign-in token, API key, or private information.'],
    ['Contact link', '<a class="button" href="https://github.com/dennischu0116-boop/dachikingdom/issues">Open GitHub Issues</a>']
  ]],
  ['terms', 'Terms of Service', 'Basic rules for using this website.', [
    ['The service', 'The site provides a free strategy game, local and optional cloud saves, public read-only leaderboards, and announcements. Maintenance or third-party services may cause temporary interruptions; keep backups of important progress.'],
    ['Acceptable use', 'Do not disrupt the service, forge rankings, bypass validation, distribute malware, infringe rights, or create invalid advertising traffic.'],
    ['Third-party services', 'Firebase, Cloudflare, GitHub, and Google AdSense each have their own terms and policies. This site uses them only as needed to provide the corresponding features.']
  ]],
  ['privacy', 'Privacy Policy', 'How this site handles progress, sign-in, cloud saves, public data, and advertising data.', [
    ['Local and cloud data', 'The game stores progress and preferences in your browser. After you choose Google Sign-In, Firebase Authentication identifies the account and Firestore manages five cloud slots with revision and slot-identity checks.'],
    ['Leaderboards and announcements', 'Cloudflare Workers and D1 provide public read-only leaderboards and announcements. Public data may include in-game names, a rules version, historical scores, and an optional avatar. Do not put sensitive information in custom names.'],
    ['Advertising and cookies', 'After the site passes review and ads are explicitly enabled, Google AdSense may use cookies, IP addresses, device information, or web beacons to serve and measure ads, limit frequency, and detect invalid traffic. Public information pages do not show ads. A Google-certified consent platform will be used where required.'],
    ['Your choices', 'You can play without signing in. You may download a backup, delete cloud slots, sign out, or clear browser storage. See <a href="https://policies.google.com/technologies/partner-sites">How Google uses data from partner sites</a>. Last updated: December 22, 2026.']
  ]]
];

export const spaContentPages = { 'zh-TW': zh, en };

const escapeAttribute = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

export const renderSpaContentPage = ({ locale, page, publisherId = '', version, origin = 'https://daqingkingdom.pages.dev' }) => {
  if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error('SPA public page requires the shared game version');
  const english = locale === 'en';
  const [slug, title, lead, sections] = page;
  const prefix = english ? '/en' : '';
  const links = spaSiteLinks.map(([target, zhLabel, enLabel]) => `<a href="${prefix}/${target}/">${english ? enLabel : zhLabel}</a>`).join('');
  const alternate = english ? `/${slug}/` : `/en/${slug}/`;
  const description = escapeAttribute(lead);
  return `<!doctype html>
<html lang="${english ? 'en' : 'zh-Hant'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${description}">${publisherId ? `<meta name="google-adsense-account" content="${publisherId}">` : ''}
<link rel="canonical" href="${origin}${prefix}/${slug}/"><link rel="alternate" hreflang="${english ? 'zh-TW' : 'en'}" href="${origin}${alternate}">
<title>${title} | ${english ? 'The Qing Empire' : '大清帝國模擬器'}</title><link rel="stylesheet" href="/site.css"></head>
<body><header class="site-header"><div><a class="brand" href="/">${english ? 'The Qing Empire' : '大清帝國模擬器'}</a><p>${english ? 'Free original browser strategy game' : '免費原創網頁策略遊戲'}</p></div><a class="play" href="/">${english ? 'Play' : '開始遊戲'}</a></header>
<nav class="site-nav" aria-label="${english ? 'Site navigation' : '網站內容導覽'}">${links}</nav><main><article><p class="eyebrow">${english ? 'The Qing Empire' : '大清帝國模擬器'}</p><h1>${title}</h1><p class="lead">${lead}</p>${sections.map(([heading, text]) => `<section><h2>${heading}</h2><p>${text}</p></section>`).join('')}</article>
<aside class="related"><h2>${english ? 'More information' : '繼續了解遊戲'}</h2>${links}<a href="${alternate}">${english ? '繁體中文' : 'English'}</a></aside></main>
<footer><p>${english ? 'The Qing Empire' : '大清帝國模擬器'} · ${version}</p><p>${english ? 'No ads are served on this information page.' : '本資訊頁不放送廣告。'}</p></footer></body></html>`;
};
