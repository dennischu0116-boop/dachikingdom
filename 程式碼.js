/**
 * 大清帝國模擬器 - Google Apps Script 後端
 * 世界排行榜：使用既有的 Google Sheets，所有玩家共用。
 * 部署：網頁應用程式；執行身分「我」；存取權限「任何人」。
 * 可手動執行 setupLeaderboard() 授權及確認試算表。
 * v1.4.1 排行榜擴充：保留 A:P 舊欄位，首次讀寫時自動補齊 Q:R 頭像欄。
 */
const QING_SHEET_PROPERTY = 'QING_LEADERBOARD_SPREADSHEET_ID';
const QING_SPREADSHEET_ID = '1-4Jbgl5C7_HoJj7VNY2E4GyVm5h1AIWSBxyufWgwKPE';
const QING_SHEET_NAME = '世界排行榜';
const QING_CHALLENGE_SHEET_NAME = '挑戰模式排行榜';
const QING_EXPEDITION_SHEET_NAME = '無盡遠征排行榜';
const QING_EXPEDITION_HEADERS = ['gameId','dynastyId','name','eraName','gameMode','difficulty','rulesVersion','highestCleared','merit','wins','challengePoints','timestamp','totalMerit'];
const QING_LEGACY_HEADERS = [
  'gameId', 'name', 'eraName', 'years', 'maxMinisterScore',
  'maxMinisterName', 'maxChildScore', 'maxChildName', 'timestamp', 'gameWon'
];
const QING_BASE_HEADERS = [
  ...QING_LEGACY_HEADERS, 'winYears', 'dynastyId', 'unificationOwnerGameId',
  'maxTreasury', 'maxConsortCount', 'maxDescendantCount', 'avatarKind', 'avatarValue'
];
const QING_CAMPAIGN_HEADERS = [
  'campaignRulesVersion', 'campaignCompletedStages', 'campaignAttackWins',
  'campaignAttackLosses', 'campaignDraws', 'campaignDefenseWins',
  'campaignFrontLosses', 'campaignCasualties', 'dynastyWinYears'
];
const QING_HEADERS = [...QING_BASE_HEADERS, ...QING_CAMPAIGN_HEADERS, 'specialConsortRulesVersion', 'regionalWarVersion'];
const QING_CHALLENGE_PERFORMANCE_HEADERS = [
  'challengeProgress', 'challengeMaxPopulation', 'challengeMaxArmy',
  'challengeMaxStability', 'challengeMaxTechCount'
];
// 挑戰榜既有欄位必須留在原本位置；治績欄只追加在既有戰役欄右側。
const QING_CHALLENGE_HEADERS = [
  ...QING_BASE_HEADERS, 'challengePoints', 'challengeTier', 'challengeConfig',
  ...QING_CAMPAIGN_HEADERS, ...QING_CHALLENGE_PERFORMANCE_HEADERS, 'specialConsortRulesVersion', 'regionalWarVersion'
];
const QING_CHALLENGE_POINTS = {
  recruitment:[1,2,3], income:[1,2,3], playerPower:[2,4,6], enemyPower:[2,4,6],
  energyCost:[1,2,3], corruptionFloor:[1,2,3], stabilityDrain:[1,2,3]
};
const QING_CAMPAIGN_RULES_INTRODUCED_AT = 1795936543000;

function doGet(e) {
  // Google OAuth2 授權碼回呼與遊戲首頁共用同一個正式 /exec 網址。
  if (e && e.parameter && e.parameter.state && (e.parameter.code || e.parameter.error) &&
      typeof qcsOAuthCallback_ === 'function') {
    return qcsOAuthCallback_(e);
  }
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('大清帝國模擬器')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// 瀏覽器只可透過 Pages 的同站代理呼叫這些既有遊戲端點。
function doPost(e) {
  const output = data => ContentService.createTextOutput(
    JSON.stringify({ transport: 'qing-pages-v1', ...data })
  ).setMimeType(ContentService.MimeType.JSON);
  let request;
  try {
    if (String(e?.postData?.type || '').split(';')[0].trim() !== 'application/json' || !e.postData.contents ||
        e.postData.contents.length > 8000000) {
      return output({ ok: false, error: '請求格式或大小無效。' });
    }
    request = JSON.parse(e.postData.contents);
    const properties = PropertiesService.getScriptProperties();
    if (request?.kind === 'rewardCompletion') {
      const verifier = properties.getProperty('QING_REWARD_VERIFIER_SECRET');
      if (verifier === properties.getProperty('QING_PAGES_API_SECRET') ||
          !qprSecretMatches_(verifier, request.secret)) {
        return output({ ok: false, status: 403, error: '來源驗證失敗。' });
      }
      const result = qprComplete_(request.claimId, request.transactionId);
      return output(result.ok ? { ok: true, data: result } : result);
    }
    if (!qprSecretMatches_(properties.getProperty('QING_PAGES_API_SECRET'), request?.secret)) {
      return output({ ok: false, status: 403, error: '來源驗證失敗。' });
    }

    // OAuth 回呼與帳號資料仍走原有伺服器邏輯；不接受由瀏覽器指定回跳網址。
    const methods = {
      getCloudPublicConfig: () => ({ ...getCloudPublicConfig(), rewardAds: qprPublicAdConfig_() }),
      getGoogleAuthUrl: mode => qcsGoogleAuthUrl_(mode, true),
      consumeCloudLoginHandoff, logoutCloudSession, listCloudSaves, loadCloudSave, downloadRawCloudSave,
      saveCloudGame, renameCloudSave, deleteCloudSave,
      getLeaderboard, getLeaderboardAvatar, submitLeaderboardScore,
      getExpeditionLeaderboard, submitExpeditionLeaderboardScore,
      getDynastyLeaderboard, submitDynastyLeaderboardScore,
      beginRankedAttempt, syncRankedAttempts,
      getAnnouncements, listAnnouncementAdmin, canManageAnnouncements, saveAnnouncement, deleteAnnouncement,
      getRewardStatus: qprStatus_, beginRewardAd: qprBegin_
    };
    const maxArgs = request.method === 'saveCloudGame' ? 9 : 8;
    if (!Object.prototype.hasOwnProperty.call(methods, request.method) ||
        !Array.isArray(request.args) || request.args.length > maxArgs) {
      return output({ ok: false, error: '不支援的遊戲操作。' });
    }
    return output({ ok: true, data: methods[request.method](...request.args) });
  } catch (error) {
    console.warn('Pages game request failed: ' + String(error?.message || error));
    return output({ ok: false, error: '遊戲服務暫時無法完成操作。' });
  }
}

function qprSecretMatches_(secret, supplied) {
  if (!secret || secret.length < 43 || typeof supplied !== 'string' || supplied.length !== secret.length) return false;
  const left = qcsSha256_(secret);
  const right = qcsSha256_(supplied);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

/** 將拆分後的 HTML／CSS／前端程式依 Index.html 的順序組合成同一個頁面。 */
function include(filename) {
  return HtmlService.createTemplateFromFile(filename).getRawContent();
}

/** 管理者可手動執行，授權並確認排行榜指向既有的試算表。 */
function setupLeaderboard() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = getLeaderboardSheet_();
    getChallengeLeaderboardSheet_();
    getExpeditionLeaderboardSheet_();
    const url = sheet.getParent().getUrl();
    console.log('世界排行榜試算表：' + url);
    return url;
  } finally {
    lock.releaseLock();
  }
}

function getExpeditionLeaderboardSheet_() {
  const book=SpreadsheetApp.openById(QING_SPREADSHEET_ID);
  let sheet=book.getSheetByName(QING_EXPEDITION_SHEET_NAME);
  if(!sheet)sheet=book.insertSheet(QING_EXPEDITION_SHEET_NAME);
  const width=QING_EXPEDITION_HEADERS.length;
  if(sheet.getMaxColumns()<width)sheet.insertColumnsAfter(sheet.getMaxColumns(),width-sheet.getMaxColumns());
  if(sheet.getLastRow()===0)sheet.getRange(1,1,1,width).setValues([QING_EXPEDITION_HEADERS]);
  else{
    const actual=sheet.getRange(1,1,1,width).getValues()[0].map(String);
    QING_EXPEDITION_HEADERS.forEach((header,index)=>{if(actual[index]&&actual[index]!==header)throw new Error('無盡遠征排行榜欄名不符，已停止寫入');});
    sheet.getRange(1,1,1,width).setValues([QING_EXPEDITION_HEADERS]);
  }
  sheet.setFrozenRows(1);
  return sheet;
}

function normalizeExpeditionRank_(input) {
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('遠征成績格式不正確');
  const gameId=String(input.gameId||'').trim();
  if(!/^run_[A-Za-z0-9_-]{1,80}$/.test(gameId)||/test|debug|preview/i.test(gameId))throw new Error('測試或無效存檔不能參加遠征排行榜');
  if(input.unlocked!==true||input.gameWon!==true)throw new Error('尚未完成原有天下一統');
  const gameMode=input.gameMode==='challenge'?'challenge':input.gameMode==='standard'?'standard':null;
  const rulesVersion=Number(input.rulesVersion);
  if(!gameMode||![1,2].includes(rulesVersion))throw new Error('遠征模式或規則版本無效');
  const highestCleared=safeNumber_(input.highestCleared,1000000),wins=safeNumber_(input.wins,1000000);
  const merit=safeNumber_(input.merit,1000000000);
  const totalMerit=rulesVersion===2?safeNumber_(input.totalMerit,1000000000):merit;
  if((rulesVersion===1&&!highestCleared)||(rulesVersion===2&&!highestCleared&&!totalMerit)||
      wins<highestCleared||merit>wins*3000||totalMerit<merit)throw new Error('遠征成績數值異常');
  const challengePoints=gameMode==='challenge'?challengePoints_(normalizeChallengeConfig_(input.challengeConfig)):0;
  if(gameMode==='challenge'&&(!challengePoints||Number(input.challengePoints)!==challengePoints))throw new Error('挑戰條件與積分不一致');
  return {gameId,dynastyId:safeText_(input.dynastyId||'',120),name:safeText_(input.name||'無名氏',30),
    eraName:safeText_(input.eraName||'天命',20),gameMode,difficulty:gameMode==='challenge'?challengeTier_(challengePoints):'一般',
    rulesVersion,highestCleared,merit,totalMerit,wins,challengePoints,timestamp:Date.now()};
}
function expeditionRankRow_(record) {return QING_EXPEDITION_HEADERS.map(header=>record[header]);}
function expeditionRankObject_(row) {return Object.fromEntries(QING_EXPEDITION_HEADERS.map((header,index)=>[header,row[index]]));}
function submitExpeditionLeaderboardScore(input) {
  const lock=LockService.getScriptLock();let locked=false;
  try{
    const incoming=normalizeExpeditionRank_(input);
    lock.waitLock(30000);locked=true;
    const sheet=getExpeditionLeaderboardSheet_(),last=sheet.getLastRow();
    const rows=last>1?sheet.getRange(2,1,last-1,QING_EXPEDITION_HEADERS.length).getValues():[];
    const index=rows.findIndex(row=>{const old=expeditionRankObject_(row);return old.gameId===incoming.gameId&&old.gameMode===incoming.gameMode&&old.difficulty===incoming.difficulty&&Number(old.rulesVersion)===incoming.rulesVersion;});
    if(index>=0){
      const old=expeditionRankObject_(rows[index]);
      const merged={...incoming,highestCleared:Math.max(Number(old.highestCleared)||0,incoming.highestCleared),
        merit:Math.max(Number(old.merit)||0,incoming.merit),totalMerit:Math.max(Number(old.totalMerit)||0,incoming.totalMerit),
        wins:Math.max(Number(old.wins)||0,incoming.wins),
        timestamp:Number(old.timestamp)||incoming.timestamp};
      sheet.getRange(index+2,1,1,QING_EXPEDITION_HEADERS.length).setValues([expeditionRankRow_(merged)]);
    }else sheet.appendRow(expeditionRankRow_(incoming));
    SpreadsheetApp.flush();return {ok:true,updated:true};
  }catch(error){console.error('submitExpeditionLeaderboardScore: '+error);return {ok:false,error:String(error.message||error)};}
  finally{if(locked)lock.releaseLock();}
}
function getExpeditionLeaderboard(gameMode,requestedRulesVersion,playerGameId,requestedDifficulty,metric) {
  try{
    const mode=gameMode==='challenge'?'challenge':'standard',version=Number(requestedRulesVersion);
    if(![1,2].includes(version))throw new Error('遠征規則版本無效');
    const difficulty=mode==='standard'?'一般':String(requestedDifficulty||'');
    if(mode==='challenge'&&!['艱難','嚴苛','地獄','絕境'].includes(difficulty))throw new Error('挑戰難度無效');
    const sheet=getExpeditionLeaderboardSheet_(),last=sheet.getLastRow();
    const rows=last>1?sheet.getRange(2,1,last-1,QING_EXPEDITION_HEADERS.length).getValues():[];
    const meritRanking=version===2&&metric==='merit';
    const all=rows.map(expeditionRankObject_).filter(row=>row.gameMode===mode&&row.difficulty===difficulty&&Number(row.rulesVersion)===version&&
      /^run_[A-Za-z0-9_-]{1,80}$/.test(String(row.gameId||''))&&
      (meritRanking?Number(row.totalMerit)>0:Number(row.highestCleared)>0))
      .sort((a,b)=>meritRanking?(Number(b.totalMerit)||0)-(Number(a.totalMerit)||0)||
        (Number(b.highestCleared)||0)-(Number(a.highestCleared)||0)||(Number(a.timestamp)||0)-(Number(b.timestamp)||0):
        (Number(b.highestCleared)||0)-(Number(a.highestCleared)||0)||
        (Number(b.merit)||0)-(Number(a.merit)||0)||(Number(a.timestamp)||0)-(Number(b.timestamp)||0));
    const position=all.findIndex(row=>row.gameId===String(playerGameId||''));
    return {ok:true,data:all.slice(0,20),mine:position>=0?{rank:position+1,record:all[position]}:null};
  }catch(error){console.error('getExpeditionLeaderboard: '+error);return {ok:false,error:String(error.message||error)};}
}

/** 固定使用現有試算表，避免未設定指令碼屬性時建立新檔案。 */
function getLeaderboardSheet_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(QING_SHEET_PROPERTY) !== QING_SPREADSHEET_ID) {
    props.setProperty(QING_SHEET_PROPERTY, QING_SPREADSHEET_ID);
  }
  const book = SpreadsheetApp.openById(QING_SPREADSHEET_ID);
  let sheet = book.getSheetByName(QING_SHEET_NAME);
  if (!sheet) {
    const sheets = book.getSheets();
    const first = sheets[0];
    if (sheets.length === 1 && first && first.getLastRow() === 0) {
      sheet = first;
      sheet.setName(QING_SHEET_NAME);
    } else {
      // 無相符工作表時不猜測其他分頁；建立指定的排行榜分頁。
      sheet = book.insertSheet(QING_SHEET_NAME);
    }
  }
  ensureLeaderboardHeaders_(sheet);
  return sheet;
}

function getChallengeLeaderboardSheet_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(QING_SHEET_PROPERTY) !== QING_SPREADSHEET_ID) {
    props.setProperty(QING_SHEET_PROPERTY, QING_SPREADSHEET_ID);
  }
  const book = SpreadsheetApp.openById(QING_SPREADSHEET_ID);
  let sheet = book.getSheetByName(QING_CHALLENGE_SHEET_NAME);
  if (!sheet) sheet = book.insertSheet(QING_CHALLENGE_SHEET_NAME);
  const width=QING_CHALLENGE_HEADERS.length;
  if(sheet.getMaxColumns()<width)sheet.insertColumnsAfter(sheet.getMaxColumns(),width-sheet.getMaxColumns());
  if(sheet.getLastRow()===0)sheet.getRange(1,1,1,width).setValues([QING_CHALLENGE_HEADERS]);
  else{
    const actual=sheet.getRange(1,1,1,width).getValues()[0].map(String);
    QING_CHALLENGE_HEADERS.forEach((header,index)=>{
      if(actual[index]&&actual[index]!==header)throw new Error('挑戰排行榜欄名不符（'+(index+1)+' 欄），已停止寫入');
    });
    sheet.getRange(1,1,1,width).setValues([QING_CHALLENGE_HEADERS]);
  }
  sheet.setFrozenRows(1);
  sheet.getRange(1,1,1,width).setFontWeight('bold').setBackground('#7f1d1d').setFontColor('#ffffff');
  return sheet;
}

/**
 * 升級已存在的 A:J、A:M 或 A:P 排行榜：不移動、不刪除也不重寫既有紀錄。
 * 為防止欄位錯位，既有欄名必須位於預期位置；右側缺少的欄名會自動補齊。
 */
function ensureLeaderboardHeaders_(sheet) {
  const width = QING_HEADERS.length;
  if (sheet.getMaxColumns() < width) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, width).setValues([QING_HEADERS]);
  } else {
    const actual = sheet.getRange(1, 1, 1, width).getValues()[0].map(String);
    for (let i = 0; i < QING_LEGACY_HEADERS.length; i++) {
      if (actual[i] !== QING_LEGACY_HEADERS[i]) {
        throw new Error('排行榜欄名不符（' + (i + 1) + ' 欄），已停止寫入以保護舊資料');
      }
    }
    for (let i = QING_LEGACY_HEADERS.length; i < width; i++) {
      if (actual[i] && actual[i] !== QING_HEADERS[i]) {
        throw new Error('排行榜欄名不符（' + (i + 1) + ' 欄），已停止寫入以保護舊資料');
      }
    }
    sheet.getRange(1, QING_LEGACY_HEADERS.length + 1, 1, width - QING_LEGACY_HEADERS.length)
      .setValues([QING_HEADERS.slice(QING_LEGACY_HEADERS.length)]);
  }
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, width)
    .setFontWeight('bold').setBackground('#7f1d1d').setFontColor('#ffffff');
}

function safeText_(value, maxLength) {
  let text = String(value === undefined || value === null ? '' : value)
    .trim().slice(0, maxLength).replace(/[\u0000-\u001f\u007f]/g, '');
  // 防止玩家輸入被 Sheets 解析為公式。
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return text;
}

function safeNumber_(value, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(0, Math.floor(n)));
}

function dynastyCreatedAt_(record) {
  const match=String(record&&record.dynastyId||record&&record.gameId||'').match(/(?:^|_)run_(\d{13})(?:_|$)/);
  return match?Number(match[1]):0;
}

function campaignRulesVersion_(record, requestedVersion) {
  const createdAt=dynastyCreatedAt_(record);
  return createdAt>0&&createdAt<QING_CAMPAIGN_RULES_INTRODUCED_AT
    ? 0 : (Number(requestedVersion)===1?1:0);
}

function normalizeCampaignRecord_(record) {
  record.campaignRulesVersion=campaignRulesVersion_(record,record.campaignRulesVersion);
  record.specialConsortRulesVersion=Number(record.specialConsortRulesVersion)===1?1:0;
  record.regionalWarVersion=Number(record.regionalWarVersion)===2?2:0;
  if(record.campaignRulesVersion===0){
    record.campaignCompletedStages=0;
    record.campaignAttackWins=0;
    record.campaignAttackLosses=0;
    record.campaignDraws=0;
    record.campaignDefenseWins=0;
    record.campaignFrontLosses=0;
    record.campaignCasualties=0;
    record.dynastyWinYears=0;
  }
  return record;
}

function webpDimensions_(bytes) {
  const byte = index => (Number(bytes[index]) + 256) % 256;
  const text = (start, length) => Array.from({length}, (_, i) => String.fromCharCode(byte(start + i))).join('');
  const readLE = (start, length) => Array.from({length}, (_, i) => byte(start + i) * Math.pow(256, i)).reduce((a, b) => a + b, 0);
  if (bytes.length < 30 || text(0, 4) !== 'RIFF' || text(8, 4) !== 'WEBP') throw new Error('排行榜頭像不是有效 WebP');
  const chunk = text(12, 4);
  if (chunk === 'VP8X') return [readLE(24, 3) + 1, readLE(27, 3) + 1];
  if (chunk === 'VP8L') {
    const bits = readLE(21, 4);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (chunk === 'VP8 ') return [readLE(26, 2) & 0x3fff, readLE(28, 2) & 0x3fff];
  throw new Error('排行榜頭像 WebP 格式不支援');
}

function normalizeLeaderboardAvatar_(kindValue, avatarValue) {
  const kind = String(kindValue || '');
  const value = String(avatarValue || '');
  if (!kind && !value) return { avatarKind:'', avatarValue:'' };
  if (kind === 'builtin' && /^emperor_00[1-4]$/.test(value)) return { avatarKind:kind, avatarValue:value };
  if (kind === 'royal' && /^royal_prince_00[1-8]_adult$/.test(value)) return { avatarKind:kind, avatarValue:value };
  if (kind === 'custom') {
    if (value.length > 18000) throw new Error('排行榜頭像資料過大');
    const match = value.match(/^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match) throw new Error('排行榜頭像格式不正確');
    const bytes = Utilities.base64Decode(match[1]);
    if (bytes.length > 12 * 1024) throw new Error('排行榜頭像超過 12KB');
    const dimensions = webpDimensions_(bytes);
    if (dimensions[0] !== 96 || dimensions[1] !== 96) throw new Error('排行榜頭像必須為 96×96');
    return { avatarKind:kind, avatarValue:value };
  }
  throw new Error('排行榜頭像識別資料不正確');
}

/** 前後端一致的皇室官員舊姓名前綴規則。 */
function isRoyalChildMinisterName_(name) {
  return /^(皇子|公主|宗室|長公主|宗親)\s/.test(String(name || '').trim());
}

function stripRoyalChildMinister_(record) {
  if (isRoyalChildMinisterName_(record.maxMinisterName)) {
    record.maxMinisterName = '無';
    record.maxMinisterScore = 0;
  }
  return record;
}

function normalizeScore_(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('成績資料格式不正確');
  }
  const gameId = String(input.gameId || '').trim();
  if (!/^run_[A-Za-z0-9_-]{1,80}$/.test(gameId)) {
    throw new Error('缺少有效的遊戲編號，請重新開始遊戲');
  }
  const years = safeNumber_(input.years, 100000);
  const dynastyId = safeText_(input.dynastyId || '', 120);
  const owner = safeText_(input.unificationOwnerGameId || '', 120);
  const gameWon = !!input.gameWon && (!owner || owner === gameId);
  // 不能將目前在位年數假裝成已知的首次統一年數。
  const requestedWinYears = safeNumber_(input.winYears, 100000);
  const winYears = gameWon && requestedWinYears > 0 ? requestedWinYears : 0;
  const avatar = normalizeLeaderboardAvatar_(input.avatarKind, input.avatarValue);
  const campaignRulesVersion = campaignRulesVersion_({gameId,dynastyId},input.campaignRulesVersion);
  const specialConsortRulesVersion=Number(input.specialConsortRulesVersion)===1?1:0;
  const regionalWarVersion=Number(input.regionalWarVersion)===2?2:0;
  return stripRoyalChildMinister_(normalizeCampaignRecord_({
    gameId,
    name: safeText_(input.name || '無名氏', 30),
    eraName: safeText_(input.eraName || '天命', 20),
    years,
    maxMinisterScore: safeNumber_(input.maxMinisterScore, 100000),
    maxMinisterName: safeText_(input.maxMinisterName || '無', 40),
    maxChildScore: safeNumber_(input.maxChildScore, 100000),
    maxChildName: safeText_(input.maxChildName || '無', 40),
    timestamp: Date.now(),
    gameWon,
    winYears,
    dynastyId,
    unificationOwnerGameId: owner,
    maxTreasury: safeNumber_(input.maxTreasury, 1000000000000000),
    maxConsortCount: safeNumber_(input.maxConsortCount, 100000),
    maxDescendantCount: safeNumber_(input.maxDescendantCount, 100000),
    avatarKind: avatar.avatarKind,
    avatarValue: avatar.avatarValue,
    campaignRulesVersion,
    specialConsortRulesVersion,
    regionalWarVersion,
    campaignCompletedStages: safeNumber_(input.campaignCompletedStages, 25),
    campaignAttackWins: safeNumber_(input.campaignAttackWins, 1000000),
    campaignAttackLosses: safeNumber_(input.campaignAttackLosses, 1000000),
    campaignDraws: safeNumber_(input.campaignDraws, 1000000),
    campaignDefenseWins: safeNumber_(input.campaignDefenseWins, 1000000),
    campaignFrontLosses: safeNumber_(input.campaignFrontLosses, 1000000),
    campaignCasualties: safeNumber_(input.campaignCasualties, 1000000000000),
    dynastyWinYears: gameWon && campaignRulesVersion === 1
      ? safeNumber_(input.dynastyWinYears, 100000) : 0
  }));
}

function normalizeChallengeConfig_(raw) {
  let value=raw;
  if(typeof value==='string'){
    try{value=JSON.parse(value);}catch(error){value={};}
  }
  const config={};
  Object.keys(QING_CHALLENGE_POINTS).forEach(id=>{
    config[id]=Math.max(0,Math.min(3,Math.floor(Number(value&&value[id])||0)));
  });
  return config;
}

function challengePoints_(config) {
  return Object.keys(QING_CHALLENGE_POINTS).reduce((sum,id)=>{
    const rank=Number(config[id])||0;
    return sum+(rank?QING_CHALLENGE_POINTS[id][rank-1]:0);
  },0);
}

function challengeTier_(points) {
  if(points>=17)return '絕境';
  if(points>=10)return '地獄';
  if(points>=5)return '嚴苛';
  return '艱難';
}

function roundChallengeScore_(value) {
  return Math.round((Number(value)||0)*10)/10;
}

function challengePerformance_(record) {
  const points=Math.max(0,Math.min(27,Number(record.challengePoints)||0));
  const totalStages=Number(record.campaignRulesVersion)===1?25:10;
  const legacyProgress=Number(record.campaignRulesVersion)===1?Number(record.campaignCompletedStages)||0:0;
  const progress=Math.max(0,Math.min(totalStages,record.gameWon?totalStages:Math.max(Number(record.challengeProgress)||0,legacyProgress)));
  const progressScore=roundChallengeScore_(progress/totalStages*100);
  const years=Math.max(0,Number(record.years)||0);
  const survivalScore=roundChallengeScore_(Math.min(years,10)*2+Math.min(Math.max(years-10,0),20));
  const treasury=Math.max(0,Number(record.maxTreasury)||0);
  const treasuryScore=roundChallengeScore_(treasury<=1000?0:Math.min(15,Math.log(treasury/1000)/Math.log(20)*15));
  const population=Math.max(0,Number(record.challengeMaxPopulation)||0);
  const populationScore=roundChallengeScore_(Math.max(0,Math.min(15,(population-3000)/3000*15)));
  const army=Math.max(0,Number(record.challengeMaxArmy)||0);
  const armyScore=roundChallengeScore_(Math.max(0,Math.min(15,(army-50)/250*15)));
  const stability=Math.max(0,Math.min(100,Number(record.challengeMaxStability)||0));
  const techCount=Math.max(0,Math.min(17,Number(record.challengeMaxTechCount)||0));
  const governanceScore=roundChallengeScore_(Math.max(0,(stability-70)/30*10)+techCount/17*5);
  const developmentScore=roundChallengeScore_(treasuryScore+populationScore+armyScore+governanceScore);
  const victoryBonus=record.gameWon?20:0;
  const multiplier=Math.round((1+points/27)*100)/100;
  const totalScore=Math.round((progressScore+survivalScore+developmentScore+victoryBonus)*(1+points/27));
  return {challengeTotalStages:totalStages,challengeProgress:progress,challengeProgressScore:progressScore,
    challengeSurvivalScore:survivalScore,challengeTreasuryScore:treasuryScore,
    challengePopulationScore:populationScore,challengeArmyScore:armyScore,
    challengeGovernanceScore:governanceScore,challengeDevelopmentScore:developmentScore,
    challengeVictoryBonus:victoryBonus,challengeMultiplier:multiplier,challengeTotalScore:totalScore};
}

function withChallengePerformance_(record) {
  return {...record,...challengePerformance_(record)};
}

function normalizeChallengeScore_(input) {
  const record=normalizeScore_(input),config=normalizeChallengeConfig_(input&&input.challengeConfig);
  const points=challengePoints_(config);
  if(points<1)throw new Error('挑戰模式至少需要一項有效條件');
  const totalStages=record.campaignRulesVersion===1?25:10;
  const normalized={...record,challengePoints:points,challengeTier:challengeTier_(points),challengeConfig:config,
    challengeProgress:Math.max(record.gameWon?totalStages:0,safeNumber_(input&&input.challengeProgress,totalStages)),
    challengeMaxPopulation:safeNumber_(input&&input.challengeMaxPopulation,1000000000),
    challengeMaxArmy:safeNumber_(input&&input.challengeMaxArmy,1000000000),
    challengeMaxStability:safeNumber_(input&&input.challengeMaxStability,100),
    challengeMaxTechCount:safeNumber_(input&&input.challengeMaxTechCount,17)};
  return withChallengePerformance_(normalized);
}

function challengeRowToObject_(row) {
  const baseWidth=QING_BASE_HEADERS.length,campaignStart=baseWidth+3;
  const standardRow=[...row.slice(0,baseWidth),...row.slice(campaignStart,campaignStart+QING_CAMPAIGN_HEADERS.length),
    row[QING_CHALLENGE_HEADERS.length-2],row[QING_CHALLENGE_HEADERS.length-1]];
  const record=rowToObject_(standardRow);
  record.challengePoints=safeNumber_(row[baseWidth],27);
  record.challengeTier=safeText_(row[baseWidth+1]||challengeTier_(record.challengePoints),10);
  record.challengeConfig=normalizeChallengeConfig_(row[baseWidth+2]);
  record.challengePoints=challengePoints_(record.challengeConfig);
  record.challengeTier=challengeTier_(record.challengePoints);
  const performanceStart=campaignStart+QING_CAMPAIGN_HEADERS.length;
  QING_CHALLENGE_PERFORMANCE_HEADERS.forEach((key,index)=>{record[key]=safeNumber_(row[performanceStart+index],
    key==='challengeMaxPopulation'||key==='challengeMaxArmy'?1000000000:key==='challengeProgress'?25:key==='challengeMaxTechCount'?17:100);});
  return withChallengePerformance_(record);
}

function challengeScoreToRow_(record) {
  return [
    ...QING_BASE_HEADERS.map(key=>record[key]),
    record.challengePoints,record.challengeTier,JSON.stringify(record.challengeConfig),
    ...QING_CAMPAIGN_HEADERS.map(key=>record[key]),
    ...QING_CHALLENGE_PERFORMANCE_HEADERS.map(key=>record[key]),record.specialConsortRulesVersion,record.regionalWarVersion
  ];
}

function rowToObject_(row) {
  const o = {};
  QING_HEADERS.forEach((key, index) => { o[key] = row[index]; });
  o.years = safeNumber_(o.years, 100000);
  o.maxMinisterScore = safeNumber_(o.maxMinisterScore, 100000);
  o.maxChildScore = safeNumber_(o.maxChildScore, 100000);
  o.timestamp = Number(o.timestamp) || 0;
  o.gameWon = o.gameWon === true || String(o.gameWon).toLowerCase() === 'true';
  o.winYears = safeNumber_(o.winYears, 100000);
  o.dynastyId = String(o.dynastyId || '');
  o.unificationOwnerGameId = String(o.unificationOwnerGameId || '');
  o.maxTreasury = safeNumber_(o.maxTreasury, 1000000000000000);
  o.maxConsortCount = safeNumber_(o.maxConsortCount, 100000);
  o.maxDescendantCount = safeNumber_(o.maxDescendantCount, 100000);
  o.avatarKind = String(o.avatarKind || '');
  o.avatarValue = String(o.avatarValue || '');
  o.campaignRulesVersion = campaignRulesVersion_(o,o.campaignRulesVersion);
  o.specialConsortRulesVersion=Number(o.specialConsortRulesVersion)===1?1:0;
  o.regionalWarVersion=Number(o.regionalWarVersion)===2?2:0;
  o.campaignCompletedStages = safeNumber_(o.campaignCompletedStages, 25);
  o.campaignAttackWins = safeNumber_(o.campaignAttackWins, 1000000);
  o.campaignAttackLosses = safeNumber_(o.campaignAttackLosses, 1000000);
  o.campaignDraws = safeNumber_(o.campaignDraws, 1000000);
  o.campaignDefenseWins = safeNumber_(o.campaignDefenseWins, 1000000);
  o.campaignFrontLosses = safeNumber_(o.campaignFrontLosses, 1000000);
  o.campaignCasualties = safeNumber_(o.campaignCasualties, 1000000000000);
  o.dynastyWinYears = safeNumber_(o.dynastyWinYears, 100000);
  if (o.unificationOwnerGameId && o.unificationOwnerGameId !== o.gameId) {
    o.gameWon = false;
    o.winYears = 0;
    o.dynastyWinYears = 0;
  }
  return stripRoyalChildMinister_(normalizeCampaignRecord_(o));
}

function scoreToRow_(record) {
  return QING_HEADERS.map(key => record[key]);
}

/**
 * 合併同一局的分數；延遲年度不能覆蓋較新年度。
 * 首次統一年份一經確認不因繼續遊玩更新；舊資料缺失時允許補入。
 */
function mergeLeaderboardScore_(old, incoming) {
  const mergedPeaks = {
    maxTreasury: Math.max(old.maxTreasury || 0, incoming.maxTreasury || 0),
    maxConsortCount: Math.max(old.maxConsortCount || 0, incoming.maxConsortCount || 0),
    maxDescendantCount: Math.max(old.maxDescendantCount || 0, incoming.maxDescendantCount || 0)
  };
  const mergedCampaign = {
    campaignRulesVersion: Math.max(old.campaignRulesVersion || 0, incoming.campaignRulesVersion || 0),
    regionalWarVersion: Math.max(old.regionalWarVersion || 0, incoming.regionalWarVersion || 0),
    campaignCompletedStages: Math.max(old.campaignCompletedStages || 0, incoming.campaignCompletedStages || 0),
    campaignAttackWins: Math.max(old.campaignAttackWins || 0, incoming.campaignAttackWins || 0),
    campaignAttackLosses: Math.max(old.campaignAttackLosses || 0, incoming.campaignAttackLosses || 0),
    campaignDraws: Math.max(old.campaignDraws || 0, incoming.campaignDraws || 0),
    campaignDefenseWins: Math.max(old.campaignDefenseWins || 0, incoming.campaignDefenseWins || 0),
    campaignFrontLosses: Math.max(old.campaignFrontLosses || 0, incoming.campaignFrontLosses || 0),
    campaignCasualties: Math.max(old.campaignCasualties || 0, incoming.campaignCasualties || 0),
    dynastyWinYears: old.dynastyWinYears > 0 ? old.dynastyWinYears : (incoming.dynastyWinYears || 0)
  };
  // 舊瀏覽器存檔可能落後於雲端年度：只補缺失的統一資訊，不覆寫較新的進度。
  if (incoming.years < old.years) {
    const patched = { ...old, ...mergedPeaks, ...mergedCampaign };
    if (!patched.dynastyId && incoming.dynastyId) patched.dynastyId = incoming.dynastyId;
    if ((!patched.unificationOwnerGameId || patched.unificationOwnerGameId === 'unknown') &&
        incoming.unificationOwnerGameId) {
      patched.unificationOwnerGameId = incoming.unificationOwnerGameId;
    }
    if (patched.unificationOwnerGameId && patched.unificationOwnerGameId !== patched.gameId) {
      patched.gameWon = false;
      patched.winYears = 0;
      patched.dynastyWinYears = 0;
    } else if (!patched.winYears && incoming.winYears && incoming.gameWon) {
      patched.winYears = incoming.winYears;
      patched.gameWon = true;
    }
    return patched.dynastyId !== old.dynastyId ||
      patched.unificationOwnerGameId !== old.unificationOwnerGameId ||
      patched.gameWon !== old.gameWon || patched.winYears !== old.winYears ||
      patched.maxTreasury !== old.maxTreasury ||
      patched.maxConsortCount !== old.maxConsortCount ||
      patched.maxDescendantCount !== old.maxDescendantCount ||
      QING_CAMPAIGN_HEADERS.some(key=>patched[key]!==old[key]) ? patched : null;
  }
  Object.assign(incoming, mergedPeaks, mergedCampaign);
  if (incoming.maxMinisterScore < old.maxMinisterScore) {
    incoming.maxMinisterScore = old.maxMinisterScore;
    incoming.maxMinisterName = old.maxMinisterName;
  }
  if (incoming.maxChildScore < old.maxChildScore) {
    incoming.maxChildScore = old.maxChildScore;
    incoming.maxChildName = old.maxChildName;
  }
  if (!incoming.avatarKind && old.avatarKind) {
    incoming.avatarKind = old.avatarKind;
    incoming.avatarValue = old.avatarValue;
  }
  incoming.dynastyId = incoming.dynastyId || old.dynastyId || '';
  incoming.unificationOwnerGameId = incoming.unificationOwnerGameId && incoming.unificationOwnerGameId !== 'unknown'
    ? incoming.unificationOwnerGameId : (old.unificationOwnerGameId || incoming.unificationOwnerGameId || '');
  if (incoming.unificationOwnerGameId && incoming.unificationOwnerGameId !== incoming.gameId) {
    incoming.gameWon = false;
    incoming.winYears = 0;
    incoming.dynastyWinYears = 0;
  } else {
    incoming.gameWon = incoming.gameWon || old.gameWon;
    // 已保存的首次統一年份具有優先權，避免後續年度覆寫。
    incoming.winYears = old.winYears > 0 ? old.winYears : (incoming.gameWon ? incoming.winYears : 0);
  }
  return incoming;
}

function mergeComparableLeaderboardRecords_(left,right) {
  const leftIsOlder=Number(left.years||0)<=Number(right.years||0);
  const older=leftIsOlder?left:right,newer=leftIsOlder?right:left;
  const merged=mergeLeaderboardScore_(older,{...newer})||{...newer};
  if(left.challengeConfig&&!merged.challengeConfig)merged.challengeConfig=left.challengeConfig;
  if(right.challengeConfig&&!merged.challengeConfig)merged.challengeConfig=right.challengeConfig;
  QING_CHALLENGE_PERFORMANCE_HEADERS.forEach(key=>{
    merged[key]=Math.max(Number(left[key])||0,Number(right[key])||0);
  });
  return normalizeCampaignRecord_(merged);
}

function collapseLeaderboardRecords_(records) {
  const byKey=new Map();
  (records||[]).forEach(record=>{
    const normalized=normalizeCampaignRecord_({...record});
    const key=leaderboardViewKey_(normalized);
    const previous=byKey.get(key);
    if(!previous){byKey.set(key,normalized);return;}
    byKey.set(key,mergeComparableLeaderboardRecords_(previous,normalized));
  });
  return [...byKey.values()];
}

function leaderboardRecordKey_(record) {
  return `${Number(record&&record.campaignRulesVersion)===0?0:1}:${Number(record&&record.specialConsortRulesVersion)===1?1:0}:${Number(record&&record.regionalWarVersion)===2?2:0}:${String(record&&record.gameId||'')}`;
}

// 妃子及區域規則版本保留於原始列；顯示排名時同一局合併，避免重複上榜。
function leaderboardViewKey_(record) {
  return `${Number(record&&record.campaignRulesVersion)===0?0:1}:${String(record&&record.gameId||'')}`;
}

function challengeLeaderboardKeys_() {
  const sheet=getChallengeLeaderboardSheet_(),last=sheet.getLastRow();
  if(last<=1)return new Set();
  return new Set(sheet.getRange(2,1,last-1,QING_CHALLENGE_HEADERS.length).getValues()
    .map(challengeRowToObject_).filter(record=>record.gameId).map(leaderboardViewKey_));
}

function removeStandardLeaderboardRecord_(gameId,rulesVersion,consortVersion,regionalVersion=0) {
  const sheet=getLeaderboardSheet_(),last=sheet.getLastRow();
  if(last<=1)return 0;
  const target=`${Number(rulesVersion)===0?0:1}:${Number(consortVersion)===1?1:0}:${Number(regionalVersion)===2?2:0}:${String(gameId||'')}`;
  const rows=sheet.getRange(2,1,last-1,QING_HEADERS.length).getValues();
  const indexes=[];
  rows.forEach((row,index)=>{if(leaderboardRecordKey_(rowToObject_(row))===target)indexes.push(index);});
  indexes.sort((a,b)=>b-a).forEach(index=>sheet.deleteRow(index+2));
  return indexes.length;
}

function publicLeaderboardRecord_(record,gameMode) {
  return {...record, avatarValue:record.avatarKind === 'custom' ? '' : record.avatarValue,
    hasCustomAvatar:record.avatarKind === 'custom',gameMode:gameMode==='challenge'?'challenge':'standard'};
}

/** 每次年末、勝利或駕崩更新同一局；多使用者同時提交時加鎖。 */
function submitLeaderboardScore(input) {
  if(input&&input.gameMode==='challenge')return submitChallengeLeaderboardScore_(input);
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const incoming = normalizeScore_(input);
    lock.waitLock(30000);
    locked = true;
    const sheet = getLeaderboardSheet_();
    const last = sheet.getLastRow();
    let rows=[],matchingIndexes=[];
    if (last > 1) {
      rows=sheet.getRange(2,1,last-1,QING_HEADERS.length).getValues();
      rows.forEach((row,index)=>{
        const record=rowToObject_(row);
        if(leaderboardRecordKey_(record)===leaderboardRecordKey_(incoming))matchingIndexes.push(index);
      });
    }
    if (matchingIndexes.length) {
      let merged={...incoming};
      matchingIndexes.forEach(index=>{merged=mergeComparableLeaderboardRecords_(rowToObject_(rows[index]),merged);});
      merged=normalizeCampaignRecord_(merged);
      sheet.getRange(matchingIndexes[0]+2,1,1,QING_HEADERS.length).setValues([scoreToRow_(merged)]);
      matchingIndexes.slice(1).sort((a,b)=>b-a).forEach(index=>sheet.deleteRow(index+2));
    } else {
      sheet.appendRow(scoreToRow_(incoming));
    }
    SpreadsheetApp.flush();
    return { ok: true, updated: true };
  } catch (error) {
    console.error('submitLeaderboardScore: ' + error);
    return { ok: false, error: String(error.message || error) };
  } finally {
    if (locked) lock.releaseLock();
  }
}

function submitChallengeLeaderboardScore_(input) {
  const lock=LockService.getScriptLock();let locked=false;
  try{
    const incoming=normalizeChallengeScore_(input);
    lock.waitLock(30000);locked=true;
    const sheet=getChallengeLeaderboardSheet_(),last=sheet.getLastRow();let rows=[],matchingIndexes=[];
    if(last>1){
      rows=sheet.getRange(2,1,last-1,QING_CHALLENGE_HEADERS.length).getValues();
      rows.forEach((row,index)=>{
        const record=challengeRowToObject_(row);
        if(leaderboardRecordKey_(record)===leaderboardRecordKey_(incoming))matchingIndexes.push(index);
      });
    }
    if(matchingIndexes.length){
      let merged={...incoming};
      matchingIndexes.forEach(index=>{
        const old=challengeRowToObject_(rows[index]);
        if(JSON.stringify(old.challengeConfig)!==JSON.stringify(incoming.challengeConfig))throw new Error('挑戰條件與此局首次提交的記錄不一致');
        merged=mergeComparableLeaderboardRecords_(old,merged);
      });
      merged=normalizeCampaignRecord_(merged);
      merged.challengeConfig=incoming.challengeConfig;merged.challengePoints=incoming.challengePoints;merged.challengeTier=incoming.challengeTier;
      sheet.getRange(matchingIndexes[0]+2,1,1,QING_CHALLENGE_HEADERS.length).setValues([challengeScoreToRow_(merged)]);
      matchingIndexes.slice(1).sort((a,b)=>b-a).forEach(index=>sheet.deleteRow(index+2));
    }else sheet.appendRow(challengeScoreToRow_(incoming));
    const removedStandardRecords=removeStandardLeaderboardRecord_(incoming.gameId,incoming.campaignRulesVersion,incoming.specialConsortRulesVersion,incoming.regionalWarVersion);
    SpreadsheetApp.flush();return {ok:true,updated:true,removedStandardRecords};
  }catch(error){
    console.error('submitChallengeLeaderboardScore_: '+error);
    return {ok:false,error:String(error.message||error)};
  }finally{if(locked)lock.releaseLock();}
}

/** 回傳各排行榜的前 20 名集合，並附上指定本局在各榜的完整名次。 */
function getLeaderboard(playerGameId) {
  const gameMode=arguments.length>1?arguments[1]:'standard';
  const rulesVersion=Number(arguments.length>2?arguments[2]:1)===0?0:1;
  const consortVersion=Number(arguments.length>3?arguments[3]:0)===1?1:0;
  if(gameMode==='challenge')return getChallengeLeaderboard_(playerGameId,rulesVersion,consortVersion);
  try {
    const sheet = getLeaderboardSheet_();
    const last = sheet.getLastRow();
    if (last <= 1) return { ok: true, data: [], mine: {} };
    const values = sheet.getRange(2, 1, last - 1, QING_HEADERS.length).getValues();
    const challengeKeys=challengeLeaderboardKeys_();
    const all = collapseLeaderboardRecords_(values.map(rowToObject_)).filter(record =>
      record.gameId&&record.campaignRulesVersion===rulesVersion&&
      !challengeKeys.has(leaderboardViewKey_(record)));
    const worldYears = record => record.campaignRulesVersion===1
      ? (record.dynastyWinYears>0?record.dynastyWinYears:9999)
      : (record.winYears > 0 ? record.winYears : (record.years || 9999));
    const rankings = {
      WORLD: all.filter(record => record.gameWon)
        .sort((a, b) => worldYears(a) - worldYears(b) || a.timestamp - b.timestamp),
      MINISTER: all.filter(record => record.maxMinisterScore > 0)
        .sort((a, b) => b.maxMinisterScore - a.maxMinisterScore || a.timestamp - b.timestamp),
      CHILD: all.filter(record => record.maxChildScore > 0)
        .sort((a, b) => b.maxChildScore - a.maxChildScore || a.timestamp - b.timestamp),
      MONEY: all.filter(record => record.maxTreasury > 0)
        .sort((a, b) => b.maxTreasury - a.maxTreasury || a.timestamp - b.timestamp),
      CONSORT: all.filter(record => record.maxConsortCount > 0)
        .sort((a, b) => b.maxConsortCount - a.maxConsortCount || a.timestamp - b.timestamp),
      DESCENDANT: all.filter(record => record.maxDescendantCount > 0)
        .sort((a, b) => b.maxDescendantCount - a.maxDescendantCount || a.timestamp - b.timestamp),
      REIGN: all.filter(record => record.years > 0)
        .sort((a, b) => b.years - a.years || a.timestamp - b.timestamp)
    };
    const unique = new Map();
    Object.values(rankings).flatMap(items => items.slice(0, 20))
      .forEach(item => unique.set(item.gameId, item));
    const mine = {};
    const wantedId = String(playerGameId || '');
    if (wantedId) Object.keys(rankings).forEach(key => {
      const index = rankings[key].findIndex(item => String(item.gameId) === wantedId);
      if (index >= 0) mine[key] = { rank: index + 1, record: rankings[key][index] };
    });
    const publicMine = Object.fromEntries(Object.entries(mine).map(([key,item])=>[key,{...item,record:publicLeaderboardRecord_(item.record,'standard')}]));
    return { ok: true, data: [...unique.values()].map(record=>publicLeaderboardRecord_(record,'standard')), mine: publicMine };
  } catch (error) {
    console.error('getLeaderboard: ' + error);
    return { ok: false, error: String(error.message || error), data: [], mine: {} };
  }
}

function getChallengeLeaderboard_(playerGameId,requestedRulesVersion,requestedConsortVersion=0) {
  try{
    const sheet=getChallengeLeaderboardSheet_(),last=sheet.getLastRow();
    if(last<=1)return {ok:true,data:[],mine:{}};
    const values=sheet.getRange(2,1,last-1,QING_CHALLENGE_HEADERS.length).getValues();
    const rulesVersion=Number(requestedRulesVersion)===0?0:1;
    const all=collapseLeaderboardRecords_(values.map(challengeRowToObject_)).filter(record=>record.gameId&&
      record.campaignRulesVersion===rulesVersion).map(withChallengePerformance_);
    const pointsTie=(a,b)=>(b.challengePoints||0)-(a.challengePoints||0)||a.timestamp-b.timestamp;
    const worldYears=record=>record.campaignRulesVersion===1
      ?(record.dynastyWinYears>0?record.dynastyWinYears:9999)
      :(record.winYears>0?record.winYears:(record.years||9999));
    const rankings={
      MERIT:all.filter(record=>record.challengePoints>0&&record.challengeTotalScore>0).sort((a,b)=>
        b.challengeTotalScore-a.challengeTotalScore||b.challengeProgress-a.challengeProgress||
        b.challengeDevelopmentScore-a.challengeDevelopmentScore||b.challengePoints-a.challengePoints||
        a.years-b.years||a.timestamp-b.timestamp),
      WORLD:all.filter(record=>record.gameWon).sort((a,b)=>worldYears(a)-worldYears(b)||pointsTie(a,b)),
      MINISTER:all.filter(record=>record.maxMinisterScore>0).sort((a,b)=>b.maxMinisterScore-a.maxMinisterScore||pointsTie(a,b)),
      CHILD:all.filter(record=>record.maxChildScore>0).sort((a,b)=>b.maxChildScore-a.maxChildScore||pointsTie(a,b)),
      MONEY:all.filter(record=>record.maxTreasury>0).sort((a,b)=>b.maxTreasury-a.maxTreasury||pointsTie(a,b)),
      CONSORT:all.filter(record=>record.maxConsortCount>0).sort((a,b)=>b.maxConsortCount-a.maxConsortCount||pointsTie(a,b)),
      DESCENDANT:all.filter(record=>record.maxDescendantCount>0).sort((a,b)=>b.maxDescendantCount-a.maxDescendantCount||pointsTie(a,b)),
      REIGN:all.filter(record=>record.years>0).sort((a,b)=>b.years-a.years||pointsTie(a,b))
    };
    const unique=new Map();
    Object.values(rankings).flatMap(items=>items.slice(0,20)).forEach(item=>unique.set(item.gameId,item));
    const mine={},wantedId=String(playerGameId||'');
    if(wantedId)Object.keys(rankings).forEach(key=>{const index=rankings[key].findIndex(item=>String(item.gameId)===wantedId);if(index>=0)mine[key]={rank:index+1,record:rankings[key][index]};});
    const publicMine=Object.fromEntries(Object.entries(mine).map(([key,item])=>[key,{...item,record:publicLeaderboardRecord_(item.record,'challenge')}]));
    return {ok:true,data:[...unique.values()].map(record=>publicLeaderboardRecord_(record,'challenge')),mine:publicMine};
  }catch(error){
    console.error('getChallengeLeaderboard_: '+error);
    return {ok:false,error:String(error.message||error),data:[],mine:{}};
  }
}

/** 自訂頭像只在玩家展開排行榜詳情時讀取；主排行榜不回傳全部 Base64 圖片。 */
function getLeaderboardAvatar(gameId) {
  try {
    const id=String(gameId||'').trim();
    if(!/^run_[A-Za-z0-9_-]{1,80}$/.test(id))throw new Error('遊戲編號格式錯誤');
    const mode=arguments.length>1?arguments[1]:'standard';
    const rulesVersion=Number(arguments.length>2?arguments[2]:1)===0?0:1;
    const consortVersion=Number(arguments.length>3?arguments[3]:0)===1?1:0;
    const sheet=mode==='challenge'?getChallengeLeaderboardSheet_():getLeaderboardSheet_(),last=sheet.getLastRow();
    if(last<=1)return {ok:false,error:'找不到排行榜紀錄'};
    const width=mode==='challenge'?QING_CHALLENGE_HEADERS.length:QING_HEADERS.length;
    const rows=sheet.getRange(2,1,last-1,width).getValues();
    const candidates=rows.map(values=>mode==='challenge'?challengeRowToObject_(values):rowToObject_(values)).filter(record=>
      String(record.gameId)===id&&record.campaignRulesVersion===rulesVersion);
    if(!candidates.length)return {ok:false,error:'找不到排行榜紀錄'};
    const row=collapseLeaderboardRecords_(candidates)[0];
    if(row.avatarKind!=='custom')return {ok:true,kind:row.avatarKind,value:row.avatarValue||''};
    const avatar=normalizeLeaderboardAvatar_(row.avatarKind,row.avatarValue);
    return {ok:true,kind:avatar.avatarKind,value:avatar.avatarValue};
  }catch(error){
    console.error('getLeaderboardAvatar: '+error);
    return {ok:false,error:String(error.message||error)};
  }
}
