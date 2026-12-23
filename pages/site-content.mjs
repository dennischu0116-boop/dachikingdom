const SITE_NAME = '大清帝國模擬器';

export const siteLinks = [
  ['about', '遊戲介紹'],
  ['about#official-trailer', '宣傳影片'],
  ['guide', '玩法指南'],
  ['campaign', '戰役規則'],
  ['cloud-save', '雲端存檔'],
  ['faq', '常見問題'],
  ['contact', '聯絡方式'],
  ['terms', '服務條款'],
  ['privacy', '隱私權政策']
];

export const contentPages = [
  {
    slug: 'about', title: '遊戲介紹',
    description: '認識大清帝國模擬器的原創策略玩法、遊戲目標、開發原則與免費網頁版特色。',
    lead: '這是一款以朝堂治理、官員任命、人口經濟與天下征伐為核心的免費原創網頁策略遊戲。玩家建立自己的年號與皇帝，在有限體力和資源下延續王朝。',
    trailer: {
      videoId: 'I1d5cLRETC4',
      title: '《大清帝國模擬器》官方宣傳影片'
    },
    sections: [
      ['你在遊戲中扮演什麼角色', [
        '玩家不是操作單一戰鬥角色，而是負責整個王朝的長期決策。每一年都要在國庫、人口、民心、軍力、健康與體力之間取捨。稅率過高能快速增加收入，卻可能損害人口與民心；過度募兵可以提升戰力，也會減少可生產與納稅的人口。',
        '朝堂包含戶部、工部、吏部、兵部、禮部與內廷。官員能力、忠誠與貪腐會影響政策，皇室子女、后妃和繼承人則決定王朝能否跨世代延續。'
      ]],
      ['勝利與失敗', [
        '主要目標是完成所選戰爭規則的統一條件。新版採二十五關分段戰役，經典版採十國單戰制。兩套規則在登基時選定，整個王朝不會中途切換。',
        '國庫、人口或民心歸零都可能使王朝崩潰，皇帝健康歸零則進入駕崩與繼承流程。即使軍事強盛，忽略官職、外交或內政仍可能讓局勢失控。'
      ]],
      ['開發與營運原則', [
        '遊戲不收取下載費或訂閱費。未來若啟用一般廣告，只安排在實際遊戲內容旁，不遮擋操作；獎勵廣告必須由玩家主動選擇，提前關閉不扣除任何遊戲資源。',
        '遊戲持續以版本更新修正存檔、行動裝置操作、戰爭平衡與無障礙文字。版本說明會在遊戲內公開，重要規則也同步整理於本站。'
      ]]
    ]
  },
  {
    slug: 'guide', title: '完整玩法指南',
    description: '大清帝國模擬器的新手流程、年度治理、官員任命、人口經濟、皇室與排行榜玩法說明。',
    lead: '新玩家可以先從一般模式與新版二十五關戰役開始。每一年先處理官職與警告，再安排內政和軍事，最後確認沒有待決事件後結束本年。',
    sections: [
      ['開局設定', [
        '登基前可以選擇一般或挑戰模式、戰爭規則、年號、皇帝姓名與頭像。挑戰模式至少要啟用一項負面條件，條件和分數會在登基後永久鎖定。',
        '新版戰役適合第一次遊玩，因為進攻成本會依關卡拆分；經典戰爭適合熟悉舊規則或想比較一次攻下一國節奏的玩家。'
      ]],
      ['每年的建議順序', [
        '先查看頂部資源和官職待任命清單。中央與地方官職空缺會降低治理完整度，應優先前往吏部和疆域頁面處理。接著檢查人口稅率、貪腐案件、內廷消息與邊疆戰線。',
        '體力是當年主動操作的限制。上朝、微服、募兵、改革與戰爭都會消耗體力。健康越低，年度體力上限可能由一百逐步下降，因此不宜只追求短期行動。'
      ]],
      ['經濟、人口與民心', [
        '年度人口稅率會影響收入、民心與人口成長。低稅較穩定，高稅能增加收入但可能造成長期衰退。強徵稅賦每年有限制，開倉賑糧則以國庫交換民心。',
        '募兵會把部分人口轉為軍隊，遣散兵馬則讓人口返回。人口既是稅基也是國力來源，長期戰爭前應先確保國庫和人口能承擔消耗。'
      ]],
      ['皇室、存檔與排行榜', [
        '皇帝駕崩後可以由合適皇嗣繼承。王朝累計年份、疆域與多數制度會延續，新帝則擁有自己的在位紀錄。',
        '遊戲會自動保存到目前瀏覽器。建議定期下載備份；登入 Google 後可以使用五個雲端槽位。一般榜、挑戰榜及兩套戰爭規則會分開比較，避免不同條件混在同一排名。'
      ]]
    ]
  },
  {
    slug: 'campaign', title: '戰役與戰爭規則',
    description: '比較大清帝國模擬器的二十五關戰役制與經典十國單戰制，了解情報、反攻、外交與統一條件。',
    lead: 'v1.5.2 起，新遊戲可以在新版二十五關戰役與經典十國單戰之間選擇。兩者共享基本外交和防守系統，但主動進攻節奏與統一判定不同。',
    sections: [
      ['新版二十五關戰役制', [
        '十個敵國依強弱拆成二十五個固定關卡。中間據點只記錄戰役進度，不會立刻增加城市、官職、人口、稅收或建設負擔；打完該國最終關才取得正式敵國舊地。',
        '戰敗或相持會在目前關卡累積情報勝率，最高百分之十五。通關後情報清除。未滅亡敵國可能反攻玩家最前線的中間據點，防守失敗最多倒退一關。'
      ]],
      ['經典十國單戰制', [
        '每個敵國以一場主動戰爭決勝，沿用原版進攻成本與戰利品。沒有中間關、戰敗情報或前線據點反攻，勝利後直接取得該國舊地。',
        '經典制仍保留外交、和親、年度城市入侵、聯軍、多線防守與失土收復。它不是簡化模式，而是不同的戰爭節奏。'
      ]],
      ['共同規則與統一', [
        '玩家需要選擇主將、副將和軍師，並依敵軍強度配置兵力。官員不能同時占用多個軍職；忠誠、能力和特殊技能會影響戰果。',
        '敵國舊地可能被第三國奪走，玩家必須攻打實際占領者才能收復。排行榜會記錄所選規則，避免新版關卡進度與經典一次決戰直接比較。'
      ]]
    ]
  },
  {
    slug: 'cloud-save', title: 'Google 登入與雲端存檔',
    description: '了解大清帝國模擬器本機存檔、備份檔、Google 登入、Drive 五槽雲端存檔及跨裝置使用方式。',
    lead: '不登入也能完整遊玩。本機進度保存在目前瀏覽器；Google 登入只在玩家選擇跨裝置存檔或管理五個雲端槽位時使用。',
    sections: [
      ['三種保存方式', [
        '即時本機存檔適合日常遊玩，但清除瀏覽器資料、使用無痕模式或更換裝置可能使它消失。下載備份會產生可自行保存的檔案，之後能從系統設定匯入。',
        'Google 雲端存檔提供五個槽位。每個槽位保存遊戲資料、摘要、版本和修訂資訊，用來檢查是否由舊裝置或另一分頁更新。'
      ]],
      ['登入與資料範圍', [
        '登入採 Google OAuth。遊戲使用帳號識別碼確認槽位歸屬，並顯示帳號名稱協助玩家辨認目前使用者。遊戲不會取得 Google 密碼。',
        '雲端檔案由 Google Apps Script 與 Google Drive 管理。公開排行榜和私人雲端存檔是不同用途；排行榜只提交規則中列出的遊戲名稱、成績和選用縮圖。'
      ]],
      ['安全使用建議', [
        '進行重大戰役、繼承或跨裝置前，建議先下載一份備份。若看到槽位版本衝突，應先比較時間與摘要，不要直接覆寫。',
        '使用共用裝置後請登出 Google，並視需要清除本網站資料。遇到登入回呼失敗時，本機進度仍會保留，可以稍後重試。'
      ]]
    ]
  },
  {
    slug: 'faq', title: '常見問題',
    description: '大清帝國模擬器的免費方式、存檔、手機支援、廣告、排行榜與錯誤處理常見問題。',
    lead: '以下整理玩家最常遇到的操作與資料問題。若仍無法解決，可以透過聯絡頁提供版本、裝置和重現步驟。',
    sections: [
      ['遊戲需要付費嗎？', ['不需要。網頁版可以免費遊玩，不販售遊戲資源，也沒有必須付費才能繼續的關卡。未來廣告若啟用，獎勵廣告仍由玩家自願選擇。']],
      ['為什麼重新整理後進度不同？', ['請先確認是否使用相同瀏覽器、相同網址與相同 Google 帳號。若曾載入雲端槽位，遊戲會核對修訂版本；本機與雲端資料不同時應先閱讀提示再決定。']],
      ['手機可以玩嗎？', ['可以。開始畫面、朝堂、戰爭、後宮與彈窗會依手機寬度重新排列。若文字過小，可以在系統設定調整文字比例；若動畫造成負擔，可開啟減少動態效果。']],
      ['廣告會擋住按鈕嗎？', ['不會。規劃中的一般廣告只位於朝堂外側或內容底部，不放在開始設定、戰爭部署、動畫、彈窗與裁決按鈕附近。沒有廣告可顯示時會收起版位。']],
      ['排行榜為什麼分很多類？', ['一般模式、挑戰模式、新版戰役與經典戰爭的條件不同，因此分開比較。伺服器會重新計算重要條件，不直接採信前端傳入的總分。']],
      ['遇到錯誤要提供什麼？', ['請提供遊戲版本、裝置與瀏覽器、發生前的操作、畫面訊息，以及問題是否能重現。不要公開貼上完整存檔、Google 權杖或其他私人資料。']]
    ]
  },
  {
    slug: 'contact', title: '聯絡方式',
    description: '回報大清帝國模擬器錯誤、提出玩法建議或詢問網站資料處理方式。',
    lead: '本專案以 GitHub 管理程式版本與問題。為避免公開私人信箱，錯誤回報與一般建議統一使用公開 Issues。',
    sections: [
      ['錯誤回報', [
        '請前往 GitHub Issues，描述遊戲版本、裝置、瀏覽器、操作步驟與實際結果。若問題涉及存檔，先刪除玩家姓名、帳號資訊和完整權杖，再提供最少必要片段。',
        '<a class="button" href="https://github.com/dennischu0116-boop/dachikingdom/issues">前往 GitHub Issues</a>'
      ]],
      ['玩法與網站建議', [
        '可以提出介面、平衡、無障礙、行動裝置或內容頁建議。建議標題請清楚說明目的，並區分現有錯誤與全新功能。',
        '涉及 Google 登入、廣告帳戶、付款或政策審查的私人資料，不應張貼在公開 Issue。此類問題請只描述非敏感狀態與錯誤文字。'
      ]]
    ]
  },
  {
    slug: 'terms', title: '服務條款',
    description: '使用大清帝國模擬器網頁版、雲端存檔、排行榜與社群功能時適用的基本規則。',
    lead: '使用本網站代表你同意以合法、善意且不干擾其他玩家與服務運作的方式使用遊戲。若不同意，可停止使用並移除本機資料。',
    sections: [
      ['服務內容', [
        '網站提供免費策略遊戲、本機存檔、選用的 Google 雲端存檔與公開排行榜。功能可能因維護、第三方服務、政策或版本更新而調整，無法保證永不中斷。',
        '玩家應自行保存重要備份。網站會盡力維持存檔相容與資料保護，但不保證任何單一瀏覽器、裝置或第三方平台永久保存資料。'
      ]],
      ['可接受使用', [
        '不得嘗試破壞服務、偽造排行榜、繞過驗證、重複結算獎勵、散布惡意程式，或利用自動化方式製造無效廣告流量。',
        '遊戲名稱、頭像縮圖及公開回報不得侵犯他人權利、冒用身分或包含違法與騷擾內容。違反規則的公開紀錄可能被移除。'
      ]],
      ['第三方服務與變更', [
        'Google OAuth、Drive、Apps Script、Cloudflare、GitHub 及未來廣告服務各自適用其條款與政策。本網站只在提供相關功能所需範圍內使用它們。',
        '條款重大更新會修改本頁日期或於版本說明中公告。繼續使用更新後的服務，代表接受當時有效的條款。'
      ]]
    ]
  },
  {
    slug: 'privacy', title: '隱私權政策',
    description: '大清帝國模擬器如何處理本機進度、Google 登入、Drive 雲端存檔、排行榜、廣告與聯絡資料。',
    lead: '本政策說明網頁版在提供遊戲、存檔、排行榜與未來廣告功能時處理的資料。遊客不登入也能遊玩。',
    sections: [
      ['本機資料與備份', [
        '遊戲將進度、顯示偏好與必要狀態儲存在瀏覽器。玩家可以下載備份，也可以透過瀏覽器設定清除本站資料。本站不會自動取得裝置上的其他檔案。'
      ]],
      ['Google 登入與雲端存檔', [
        '玩家主動登入後，遊戲使用 Google 帳號識別碼區分槽位，並使用顯示名稱協助辨認帳號。五槽資料由 Google Apps Script 與 Google Drive 管理，用於存檔、讀檔、版本核對與跨裝置使用。',
        '登入權杖只用於授權中的操作，不應由玩家公開分享。玩家可以從遊戲管理槽位或停止使用登入功能。'
      ]],
      ['公開排行榜', [
        '遊戲可能提交遊戲編號、遊戲內名稱、規則、成績和選用的頭像縮圖至公開排行榜。請勿把真實敏感資料放入皇帝姓名或自訂圖片。'
      ]],
      ['廣告與 Cookie', [
        '本站通過 Google AdSense 網站審查後，可在實際遊戲的朝堂畫面放送一般展示廣告。寬螢幕使用朝堂左右版位，較窄螢幕使用朝堂底部版位；本站的介紹、指南與政策等獨立內容頁不放送廣告。自動廣告、錨定廣告、插頁廣告及獎勵式廣告目前皆未啟用。',
        'Google 等廣告服務可能使用 Cookie、IP 位址、裝置資訊或網頁信標放送與衡量廣告、限制頻率及偵測無效流量。本站會依適用地區及 Google 規則提供必要的隱私與同意選項。玩家是否看見或點擊一般廣告，不會改變遊戲資源、勝率或存檔內容。',
        '<a href="https://policies.google.com/technologies/partner-sites?hl=zh-TW">了解 Google 如何使用合作網站提供的資料</a>'
      ]],
      ['聯絡與政策更新', [
        '公開 Issue 內容會由 GitHub 顯示，請勿提交存檔全文、登入權杖或私人識別資料。本政策會隨功能調整更新；最近更新日期為 2026 年 12 月 16 日。'
      ]]
    ]
  }
];

const navHtml = siteLinks.map(([slug, label]) => `<a href="/${slug}">${label}</a>`).join('');

const renderTrailer = trailer => trailer ? `<section id="official-trailer" class="trailer-section" aria-labelledby="trailer-title">
        <p class="eyebrow">官方影片</p>
        <h2 id="trailer-title">${trailer.title}</h2>
        <p>點擊下方封面後才會載入 YouTube 播放器；進入頁面時不會下載影片。</p>
        <div class="trailer-player" data-video-id="${trailer.videoId}">
          <button class="trailer-load" type="button" aria-label="載入並觀看${trailer.title}">
            <span class="trailer-mark" aria-hidden="true">▶</span>
            <span><strong>觀看官方宣傳影片</strong><small>點擊後載入 YouTube</small></span>
          </button>
        </div>
        <p class="trailer-fallback"><a href="https://youtu.be/${trailer.videoId}" target="_blank" rel="noopener noreferrer">在 YouTube 開啟影片</a></p>
      </section>` : '';

const renderTrailerScript = trailer => trailer ? `<script>
  (() => {
    const host = document.querySelector('.trailer-player[data-video-id]');
    const button = host?.querySelector('.trailer-load');
    if (!host || !button) return;
    button.addEventListener('click', () => {
      const videoId = host.dataset.videoId;
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return;
      const frame = document.createElement('iframe');
      frame.title = ${JSON.stringify(trailer.title)};
      frame.src = 'https://www.youtube-nocookie.com/embed/' + videoId + '?rel=0';
      frame.allow = 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.allowFullscreen = true;
      host.replaceChildren(frame);
    }, { once: true });
  })();
</script>` : '';

export const renderContentPage = (page, publisherId = '') => `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${page.description}">
  <title>${page.title}｜${SITE_NAME}</title>
  ${publisherId ? `<meta name="google-adsense-account" content="${publisherId}">` : ''}
  <link rel="stylesheet" href="/site.css">
</head>
<body>
  <header class="site-header"><div><a class="brand" href="/">${SITE_NAME}</a><p>免費原創網頁策略遊戲</p></div><a class="play" href="/">開始遊戲</a></header>
  <nav class="site-nav" aria-label="網站內容導覽">${navHtml}</nav>
  <main>
    <article>
      <p class="eyebrow">${SITE_NAME}</p>
      <h1>${page.title}</h1>
      <p class="lead">${page.lead}</p>
      ${renderTrailer(page.trailer)}
      ${page.sections.map(([heading, paragraphs]) => `<section><h2>${heading}</h2>${paragraphs.map(text => `<p>${text}</p>`).join('')}</section>`).join('')}
    </article>
    <aside class="related"><h2>繼續了解遊戲</h2>${navHtml}</aside>
  </main>
  <footer><p>大清帝國模擬器・版本 v1.7.8</p><p>本頁不放送廣告，內容可在未登入狀態下閱讀。</p></footer>
  ${renderTrailerScript(page.trailer)}
</body>
</html>`;
