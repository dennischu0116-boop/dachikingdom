/**
 * 大清帝國模擬器 v1.3.3 - OAuth2 授權碼登入及五槽雲端存檔
 * 玩家身分以 Google OAuth2 authorization-code flow 驗證；存檔仍由部署者 DriveApp 寫入。
 * Session token 僅存在前端 sessionStorage／記憶體及 GAS Script Properties（僅保存雜湊索引）。
 * 與世界排行榜欄位及 API 完全隔離。
 */
const QCS_PREFIX = 'QING_CLOUD_';
const QCS_SLOTS = 5;
const QCS_HEADERS = ['userId','slotId','name','fileId','revision','updatedAt','eraName','year','gameId',
  'emperorName','treasury','ministerCount','consortCount','descendantCount','unified'];
const QCS_OAUTH_STATE_PREFIX = 'QING_OAUTH_STATE_';
const QCS_SESSION_PREFIX = 'QING_SESSION_';
const QCS_HANDOFF_PREFIX = 'QING_OAUTH_HANDOFF_';
const QCS_HANDOFF_TTL_MS = 5 * 60 * 1000;
const QCS_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const QCS_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function qcsProperties_() { return PropertiesService.getScriptProperties(); }
function qcsClientId_() { return qcsProperties_().getProperty(QCS_PREFIX + 'CLIENT_ID') || ''; }
function qcsClientSecret_() { return qcsProperties_().getProperty('QING_OAUTH_CLIENT_SECRET') || ''; }
function qcsRedirectUri_() {
  const url = ScriptApp.getService().getUrl();
  if (!url) throw new Error('請先部署 GAS 網頁應用程式，再設定 OAuth 重新導向 URI');
  return url;
}
function qcsRandom_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); }
function qcsSha256_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8)).replace(/=+$/g, '');
}
function qcsSafeJsonForHtml_(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** 管理員首次設定後執行；建立 Drive 資料夾及玩家雲端存檔索引分頁。 */
function setupCloudSaves() {
  if (!qcsClientId_()) throw new Error('請在指令碼屬性設定 QING_CLOUD_CLIENT_ID');
  if (!qcsClientSecret_()) throw new Error('請在指令碼屬性設定 QING_OAUTH_CLIENT_SECRET');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const p = qcsProperties_();
    let folderId = p.getProperty(QCS_PREFIX + 'FOLDER_ID');
    if (!folderId) {
      folderId = DriveApp.createFolder('大清帝國_玩家雲端存檔').getId();
      p.setProperty(QCS_PREFIX + 'FOLDER_ID', folderId);
    } else {
      DriveApp.getFolderById(folderId).getName(); // 確認管理者仍可存取資料夾
    }
    qcsSheet_();
    const announcementAdminRegistered = qcsRegisterAnnouncementAdmin_();
    return { ok: true, folderId, spreadsheetId: QING_SPREADSHEET_ID, redirectUri: qcsRedirectUri_(), announcementAdminRegistered };
  } finally { lock.releaseLock(); }
}

/** 僅回傳非機密設定；Client Secret 絕不傳到瀏覽器。 */
function getCloudPublicConfig() {
  return { ok: true, oauthReady: !!(qcsClientId_() && qcsClientSecret_()), maxSlots: QCS_SLOTS };
}

/** 建立一次性 OAuth state，支援多個玩家同時開啟登入流程。 */
function getGoogleAuthUrl(mode) { return qcsGoogleAuthUrl_(mode, false); }
function qcsGoogleAuthUrl_(mode, fromPages) {
  try {
    const clientId = qcsClientId_();
    if (!clientId || !qcsClientSecret_()) throw new Error('管理員尚未設定 QING_CLOUD_CLIENT_ID／QING_OAUTH_CLIENT_SECRET');
    const state = qcsRandom_();
    const nonce = qcsRandom_();
    const loginMode = mode === 'same_tab' ? 'same_tab' : 'popup';
    qcsProperties_().setProperty(QCS_OAUTH_STATE_PREFIX + state, JSON.stringify({ nonce, loginMode, fromPages, createdAt: Date.now() }));
    const params = {
      client_id: clientId,
      redirect_uri: qcsRedirectUri_(),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      access_type: 'online',
      prompt: 'select_account'
    };
    const query = Object.keys(params).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
    return { ok: true, url: 'https://accounts.google.com/o/oauth2/v2/auth?' + query, state, loginMode };
  } catch (e) {
    console.error('getGoogleAuthUrl: ' + e);
    return { ok: false, error: String(e.message || e) };
  }
}

/**
 * OAuth 回呼：使用一次性 handoff，不依賴 window.opener / postMessage。
 * Google 登入頁可能因 Cross-Origin-Opener-Policy 切斷 popup opener，
 * 因此回呼只把短效 handoff 寫入 Script Properties，原遊戲分頁會自動輪詢兌換。
 */
function qcsOAuthCallback_(e) {
  const p = (e && e.parameter) || {};
  const state = String(p.state || '');
  let message = '';
  let success = false;
  let props = null;
  let stateData = null;
  let loginMode = 'popup';
  try {
    if (!/^[a-f0-9]{64}$/.test(state)) throw new Error('OAuth 回呼資料不完整，請重新登入');
    props = qcsProperties_();
    const stateKey = QCS_OAUTH_STATE_PREFIX + state;
    const rawState = props.getProperty(stateKey);
    if (!rawState) throw new Error('登入驗證已逾時或已使用，請重新登入');
    props.deleteProperty(stateKey);
    stateData = JSON.parse(rawState);
    loginMode = stateData.loginMode === 'same_tab' ? 'same_tab' : 'popup';
    if (!stateData.createdAt || Date.now() - Number(stateData.createdAt) > QCS_OAUTH_STATE_TTL_MS) {
      throw new Error('登入驗證已逾時，請重新登入');
    }
    if (p.error) throw new Error('Google 授權未完成：' + String(p.error).slice(0, 120));
    const code = String(p.code || '');
    if (!code) throw new Error('OAuth 回呼資料不完整，請重新登入');

    const tokenResponse = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post',
      payload: {
        code,
        client_id: qcsClientId_(),
        client_secret: qcsClientSecret_(),
        redirect_uri: qcsRedirectUri_(),
        grant_type: 'authorization_code'
      },
      muteHttpExceptions: true
    });
    if (tokenResponse.getResponseCode() !== 200) {
      console.error('OAuth token exchange failed: ' + tokenResponse.getContentText().slice(0, 1000));
      throw new Error('Google 授權碼交換失敗，請確認 Client ID、Client Secret 及重新導向 URI');
    }
    const tokenData = JSON.parse(tokenResponse.getContentText());
    if (!tokenData.id_token) throw new Error('Google 未回傳身分識別憑證');
    const verifyResponse = UrlFetchApp.fetch(
      'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(tokenData.id_token),
      { muteHttpExceptions: true }
    );
    if (verifyResponse.getResponseCode() !== 200) throw new Error('Google 身分憑證驗證失敗');
    const info = JSON.parse(verifyResponse.getContentText());
    if (info.aud !== qcsClientId_() ||
        !['accounts.google.com', 'https://accounts.google.com'].includes(info.iss) ||
        !info.sub || !/^\d+$/.test(String(info.sub)) ||
        Number(info.exp) * 1000 <= Date.now() ||
        info.nonce !== stateData.nonce || String(info.email_verified) !== 'true') {
      throw new Error('Google 帳號身分驗證未通過');
    }

    const sessionToken = qcsCreateSession_(
      String(info.sub), String(info.name || info.email || 'Google 玩家').slice(0, 60), String(info.email || '')
    );
    // handoff 只可兌換一次，5 分鐘後失效；Session Token 不放在 URL。
    props.setProperty(QCS_HANDOFF_PREFIX + state, JSON.stringify({
      sessionToken, createdAt: Date.now()
    }));
    success = true;
    if (loginMode === 'popup') message = 'Google 帳號授權成功，原本的遊戲分頁將自動完成登入。';
    else if (stateData.fromPages) message = 'Google 帳號授權成功，請點下方按鈕返回遊戲。';
    else message = 'Google 帳號授權成功，正在自動返回大清帝國。';
  } catch (err) {
    console.error('OAuth callback: ' + err);
    message = '登入未完成：' + String(err.message || err);
    if (props && stateData && /^[a-f0-9]{64}$/.test(state)) {
      props.setProperty(QCS_HANDOFF_PREFIX + state, JSON.stringify({
        error: String(err.message || err), createdAt: Date.now()
      }));
    }
  }

  const safeMessage = qcsHtmlEscape_(message);
  const closeButton = '<button onclick="window.close()" style="margin-top:14px;padding:10px 18px;border:0;border-radius:8px;background:#e7e5e4;color:#292524;font-weight:bold">關閉此登入視窗</button>';
  const pagesSameTab = loginMode === 'same_tab' && stateData?.fromPages === true;
  const pagesUrl = 'https://dachikingdom.pages.dev/';
  const returnUrl = qcsSafeJsonForHtml_(qcsRedirectUri_());
  const controls = pagesSameTab
    ? '<a href="' + pagesUrl + '" target="_top" style="display:inline-block;padding:10px 18px;background:#fef3c7;color:#78350f">返回大清帝國</a>'
    : closeButton;
  let automaticAction = '';
  if (!pagesSameTab && loginMode === 'same_tab') {
    automaticAction = '<script>setTimeout(function(){window.location.replace(' + returnUrl + ');},900);</script>';
  } else if (loginMode === 'popup' && success) {
    automaticAction = '<script>setTimeout(function(){window.close();},700);</script>';
  }
  return HtmlService.createHtmlOutput(
    '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>大清帝國 Google 登入</title></head>' +
    '<body style="font-family:Arial,sans-serif;padding:28px;text-align:center;background:#fffdf5;color:#292524">' +
    '<h2>' + (success ? 'Google 授權成功' : 'Google 登入未完成') + '</h2>' +
    '<p style="line-height:1.8">' + safeMessage + '</p>' + controls +
    '<p style="font-size:12px;color:#78716c;margin-top:22px">若瀏覽器未自動關閉或返回，可使用上方按鈕後回到遊戲。</p>' +
    automaticAction +
    '</body></html>'
  );
}

function qcsHtmlEscape_(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** 遊戲原分頁以 OAuth state 兌換一次性 handoff；Session Token 不放在網址。 */
function consumeCloudLoginHandoff(state) {
  try {
    const keyState = String(state || '');
    if (!/^[a-f0-9]{64}$/.test(keyState)) throw new Error('登入返回識別碼格式錯誤');
    const props = qcsProperties_();
    const key = QCS_HANDOFF_PREFIX + keyState;
    const raw = props.getProperty(key);
    if (!raw) return { ok: true, pending: true };
    props.deleteProperty(key);
    const handoff = JSON.parse(raw);
    if (handoff.error) throw new Error(String(handoff.error));
    if (!handoff.sessionToken || !handoff.createdAt ||
        Date.now() - Number(handoff.createdAt) > QCS_HANDOFF_TTL_MS) {
      throw new Error('登入結果已逾時，請重新登入');
    }
    return { ok: true, sessionToken: String(handoff.sessionToken) };
  } catch (err) {
    console.error('consumeCloudLoginHandoff: ' + err);
    return { ok: false, error: String(err.message || err) };
  }
}

function qcsCreateSession_(userId, name, email) {
  const token = qcsRandom_() + qcsRandom_();
  const now = Date.now();
  const value = { userId, name, email: String(email || '').toLowerCase(), createdAt: now, expiresAt: now + QCS_SESSION_TTL_MS };
  qcsProperties_().setProperty(QCS_SESSION_PREFIX + qcsSha256_(token), JSON.stringify(value));
  qcsCleanupSessions_();
  return token;
}
function qcsCleanupSessions_() {
  const p = qcsProperties_();
  const now = Date.now();
  const last = Number(p.getProperty('QING_SESSION_CLEANUP_AT') || 0);
  if (now - last < 24 * 60 * 60 * 1000) return;
  const all = p.getProperties();
  Object.keys(all).forEach(key => {
    if (key.indexOf(QCS_SESSION_PREFIX) === 0) {
      try { if (Number(JSON.parse(all[key]).expiresAt || 0) <= now) p.deleteProperty(key); }
      catch (e) { p.deleteProperty(key); }
    } else if (key.indexOf(QCS_OAUTH_STATE_PREFIX) === 0 || key.indexOf(QCS_HANDOFF_PREFIX) === 0) {
      try {
        const item = JSON.parse(all[key]);
        const ttl = key.indexOf(QCS_HANDOFF_PREFIX) === 0 ? QCS_HANDOFF_TTL_MS : QCS_OAUTH_STATE_TTL_MS;
        if (now - Number(item.createdAt || 0) > ttl) p.deleteProperty(key);
      } catch (e) { p.deleteProperty(key); }
    }
  });
  p.setProperty('QING_SESSION_CLEANUP_AT', String(now));
}
function qcsUser_(sessionToken) {
  if (typeof sessionToken !== 'string' || sessionToken.length < 80 || sessionToken.length > 200) throw new Error('登入狀態無效，請重新登入 Google 帳號');
  const key = QCS_SESSION_PREFIX + qcsSha256_(sessionToken);
  const raw = qcsProperties_().getProperty(key);
  if (!raw) throw new Error('登入已逾期或已登出，請重新登入');
  let session;
  try { session = JSON.parse(raw); } catch (e) { qcsProperties_().deleteProperty(key); throw new Error('登入狀態無效，請重新登入'); }
  if (!session.userId || Number(session.expiresAt) <= Date.now()) {
    qcsProperties_().deleteProperty(key);
    throw new Error('登入已逾期，請重新登入');
  }
  // 使用中的 Session 採滑動期限，最長每次延長 30 天。
  session.expiresAt = Date.now() + QCS_SESSION_TTL_MS;
  qcsProperties_().setProperty(key, JSON.stringify(session));
  return { id: String(session.userId), name: String(session.name || 'Google 玩家'), email: String(session.email || '') };
}
function logoutCloudSession(sessionToken) {
  try {
    if (typeof sessionToken === 'string' && sessionToken.length >= 80 && sessionToken.length <= 200) {
      qcsProperties_().deleteProperty(QCS_SESSION_PREFIX + qcsSha256_(sessionToken));
    }
    return { ok: true };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}

function qcsSheet_() {
  const book = SpreadsheetApp.openById(QING_SPREADSHEET_ID);
  let sheet = book.getSheetByName('玩家雲端存檔');
  if (!sheet) sheet = book.insertSheet('玩家雲端存檔');
  if (sheet.getMaxColumns() < QCS_HEADERS.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), QCS_HEADERS.length - sheet.getMaxColumns());
  if (!sheet.getLastRow()) {
    sheet.getRange(1, 1, 1, QCS_HEADERS.length).setValues([QCS_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, QCS_HEADERS.length).setFontWeight('bold').setBackground('#14532d').setFontColor('#ffffff');
  } else {
    const existingCount = Math.max(1, sheet.getLastColumn());
    const h = sheet.getRange(1, 1, 1, existingCount).getValues()[0].map(String);
    if (h.some((v, i) => v !== QCS_HEADERS[i])) throw new Error('玩家存檔索引欄位不符，已停止以保護資料');
    if (existingCount < QCS_HEADERS.length) {
      sheet.getRange(1, existingCount + 1, 1, QCS_HEADERS.length - existingCount).setValues([QCS_HEADERS.slice(existingCount)]);
    }
  }
  return sheet;
}
function qcsSlot_(slot) {
  const n = Number(slot);
  if (!Number.isInteger(n) || n < 1 || n > QCS_SLOTS) throw new Error('存檔槽必須為 1～5');
  return n;
}
function qcsName_(name) {
  let s = String(name || '未命名王朝').trim().slice(0, 50).replace(/[\u0000-\u001f\u007f]/g, '');
  if (!s) s = '未命名王朝';
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function qcsRows_(sheet, userId) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const rows = sheet.getRange(2, 1, last - 1, QCS_HEADERS.length).getValues().map((r, i) => ({
    row: i + 2, userId: String(r[0]), slot: Number(r[1]), name: String(r[2]), fileId: String(r[3]),
    revision: Number(r[4]) || 0, updatedAt: Number(r[5]) || 0, eraName: String(r[6]), year: Number(r[7]) || 0, gameId: String(r[8]),
    emperorName: String(r[9] || ''), treasury: Number(r[10]) || 0, ministerCount: Number(r[11]) || 0,
    consortCount: Number(r[12]) || 0, descendantCount: Number(r[13]) || 0,
    unified: r[14] === true || String(r[14]).toLowerCase() === 'true'
  }));
  const references = new Map();
  rows.forEach(row => references.set(row.fileId, (references.get(row.fileId) || 0) + 1));
  return rows.filter(row => row.userId === userId)
    .map(row => ({...row, fileReferences:references.get(row.fileId)}));
}
function qcsResult_(fn) {
  try { return fn(); }
  catch (e) { console.error('CloudSave: ' + e); return { ok: false, error: String(e.message || e), busy:e.busy===true }; }
}
function qcsLocked_(operation) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) {
    const error=new Error('雲端目前繁忙，存檔尚未寫入，請稍後重試。');
    error.busy=true;
    throw error;
  }
  try { return operation(); }
  finally { lock.releaseLock(); }
}
function qcsDynasty_(game) {
  return String(game.dynastyId || ('dynasty_' + game.gameId));
}
var QCS_CAMPAIGN_RULES_INTRODUCED_AT_ = 1795936543000;
function qcsCampaignRulesVersion_(game) {
  var firstReign = Array.isArray(game.emperorHistory) && game.emperorHistory.length ? game.emperorHistory[0] : null;
  var match = String(game.dynastyId || firstReign && firstReign.gameId || game.gameId || '').match(/(?:^|_)run_(\d{13})(?:_|$)/);
  var createdAt = match ? Number(match[1]) : 0;
  return createdAt > 0 && createdAt < QCS_CAMPAIGN_RULES_INTRODUCED_AT_
    ? 0 : (Number(game.campaignVersion) === 1 ? 1 : 0);
}
function qcsSummary_(g) {
  const campaign=qcsCampaignRulesVersion_(g)===1;
  const campaignProgress=g.campaignProgress&&typeof g.campaignProgress==='object'?g.campaignProgress:{};
  const domesticCleared=campaign
    ? Math.min(25,Object.values(campaignProgress).reduce((sum,entry)=>sum+(Array.isArray(entry?.cleared)?entry.cleared.length:0),0))
    : Math.min(10,new Set((Array.isArray(g.conqueredEnemies)?g.conqueredEnemies:[]).map(Number).filter(Number.isInteger)).size);
  const expeditionCountries=g.expedition?.A?.countries&&typeof g.expedition.A.countries==='object'
    ? Math.min(10,Object.values(g.expedition.A.countries).filter(entry=>entry?.completionClaimed).length):0;
  return {
    eraName: String(g.eraName || '').slice(0, 40), year: Number(g.year) || 0,
    gameId: String(g.gameId), dynastyId: qcsDynasty_(g),
    emperorName: String(g.playerName || '').slice(0, 80), treasury: Number(g.treasury) || 0,
    ministerCount: Array.isArray(g.ministers) ? g.ministers.length : 0,
    consortCount: Array.isArray(g.consorts) ? g.consorts.length : 0,
    descendantCount: Array.isArray(g.childrenList) ? g.childrenList.length : 0,
    unified: !!(g.gameWon || g.unificationGameId),
    dynastyYear: Math.max(1,Math.floor(Number(g.dynastyYear||g.year)||1)),
    army: Math.max(0,Math.floor(Number(g.army)||0)),
    provinceCount: Array.isArray(g.provinces)?g.provinces.length:null,
    domesticCleared,domesticTotal:campaign?25:10,
    expeditionCountries,expeditionCountryTotal:10,
    endlessHighest: Math.max(0,Math.floor(Number(g.expedition?.B?.highestCleared)||0)),
    gameMode: g.gameMode === 'challenge' ? 'challenge' : 'standard',
    challengePoints: g.gameMode === 'challenge' && Number.isInteger(Number(g.challengePoints)) &&
      Number(g.challengePoints) > 0 && Number(g.challengePoints) <= 27 ? Number(g.challengePoints) : null,
    campaignRulesVersion: qcsCampaignRulesVersion_(g),
    regionalWarVersion: Number(g.regionalWarVersion) === 2 ? 2 : 0
  };
}
function qcsSlotRows_(rows, slot) {
  return rows.filter(row => row.slot === slot);
}
function qcsNeedsReview_(slot, message) {
  return { slot, status: 'review', error: message || '檔案遺失、無法讀取或與槽位不符，請保留本機備份後重新核對。' };
}
function qcsConflict_(message) {
  return { ok: false, conflict: true, error: message };
}
function qcsRequirePayload_(payload) {
  if (!payload || typeof payload.gameState !== 'object' || !payload.gameState ||
      !Array.isArray(payload.logs) || !Array.isArray(payload.gameState.ministers) ||
      !Array.isArray(payload.gameState.provinces) || !String(payload.gameState.gameId || '').trim() ||
      String(payload.gameState.gameId).length > 120) throw new Error('遊戲存檔資料格式不正確');
  return payload.gameState;
}
function qcsFilePrefix_(userId, slot) {
  return 'save_' + qcsSha256_(userId).slice(0, 12) + '_' + slot;
}
function qcsFileReview_(code, playerMessage) {
  const error = new Error(playerMessage);
  error.reviewCode = code;
  return error;
}
function qcsInSaveFolder_(file) {
  const folderId = qcsProperties_().getProperty(QCS_PREFIX + 'FOLDER_ID');
  if (!folderId) return false;
  try {
    const parents = file.getParents();
    while (parents.hasNext()) {
      if (parents.next().getId() === folderId) return true;
    }
  } catch (error) {
    throw qcsFileReview_('unavailable', '存檔服務目前無法核對原檔的資料夾。');
  }
  return false;
}
function qcsReadFile_(row, includePayload) {
  if (!row.fileId || !row.gameId || row.revision < 1) throw qcsFileReview_('index', '存檔索引不完整，已保留此槽位。');
  if (row.fileReferences !== 1) throw qcsFileReview_('shared_index', '這份檔案有不止一筆槽位索引，無法確認歸屬。');
  let file, filename, trashed;
  try {
    file = DriveApp.getFileById(row.fileId);
    trashed = file.isTrashed();
    filename = trashed ? '' : file.getName();
  } catch (error) {
    throw qcsFileReview_('unavailable', '找不到雲端檔案，或存檔服務目前無法讀取。');
  }
  if (trashed) throw qcsFileReview_('trashed', '原檔目前在 Google Drive 垃圾桶。');
  const legacyName = filename === qcsFilePrefix_(row.userId, row.slot) + '.json';
  // 只快取使用標準檔名的結果；舊檔改名時每次重新核對資料夾及檔案內容。
  let cache, key;
  if (legacyName || filename.startsWith(qcsFilePrefix_(row.userId, row.slot) + '_')) {
    try {
      cache = CacheService.getScriptCache();
      key = 'cloud-v175-progress-' + qcsSha256_(JSON.stringify([row.userId,row.slot,row.fileId,row.gameId,row.revision,
        row.name,row.updatedAt,file.getLastUpdated().getTime(),filename]));
      if (!includePayload) {
        const cached = cache.get(key);
        if (cached) return JSON.parse(cached);
      }
    } catch (error) { cache = null; }
  }
  let raw;
  try { raw = file.getBlob().getDataAsString('UTF-8'); }
  catch (error) { throw qcsFileReview_('unavailable', '存檔服務目前無法讀取檔案內容。'); }
  let stored, payload, game;
  try {
    stored = JSON.parse(raw);
    if (stored?.cloudSaveFormat != null && stored.cloudSaveFormat !== 1) throw new Error('unsupported version');
    payload = stored?.cloudSaveFormat === 1 ? stored.payload : stored;
    // 舊版匯出可能沒有起居注；遊戲原本會以空白起居注載入。
    if (stored?.cloudSaveFormat == null && payload?.gameState && payload.logs == null) payload = {...payload, logs:[]};
    game = qcsRequirePayload_(payload);
  } catch (error) {
    throw qcsFileReview_('invalid_file', '檔案內容不完整，或存檔格式無法讀取。');
  }
  const summary = qcsSummary_(game);
  const sameGame = summary.gameId === row.gameId;
  let slotIdentity = row.fileId;
  let creationId = '';
  if (stored?.cloudSaveFormat === 1) {
    if (stored.userId !== row.userId || stored.slot !== row.slot || !stored.slotIdentity ||
        stored.dynastyId !== summary.dynastyId) throw qcsFileReview_('ownership', '檔案與目前帳號或槽位不符。');
    if (!Number.isInteger(stored.fileRevision) || stored.fileRevision < 1 || stored.fileRevision > row.revision) {
      throw qcsFileReview_('revision', '檔案版本與槽位索引不符，請保留原槽位。');
    }
    slotIdentity = stored.slotIdentity;
    creationId = stored.creationId || '';
  } else if (!legacyName && (/^save_[A-Za-z0-9_-]{12}_[1-5](?:_|\.json$)/.test(filename) ||
      !sameGame || !qcsInSaveFolder_(file))) {
    throw qcsFileReview_('ownership', '無法確認這份舊檔屬於目前帳號與槽位。');
  }
  if (!sameGame && !(Array.isArray(game.emperorHistory) &&
      game.emperorHistory.some(reign => String(reign?.gameId || '') === row.gameId &&
        String(reign?.successorId || '') && String(game.dynastyId || '')))) {
    throw qcsFileReview_('game_id', '檔案的遊戲編號與槽位不同，且找不到可核對的承繼紀錄。');
  }
  const record = { slot:row.slot, name:row.name, revision:row.revision, updatedAt:row.updatedAt,
    contentSavedAt:file.getLastUpdated().getTime(),slotIdentity, ...summary };
  if (!sameGame) {
    record.status = 'recoverable';
    record.error = '找到同一王朝的承繼進度。可以恢復到本機，雲端原檔會保留。';
  }
  if (cache && key) {
    try { cache.put(key, JSON.stringify({record, creationId}), 300); } catch (error) { /* 快取非必要。 */ }
  }
  return { record, creationId, payload };
}
function listCloudSaves(sessionToken) {
  return qcsResult_(() => {
    const user = qcsUser_(sessionToken);
    const sheet=qcsSheet_();
    for(let attempt=0;attempt<2;attempt++){
      const rows = qcsRows_(sheet, user.id);
      const slots = [];
      for (let slot = 1; slot <= QCS_SLOTS; slot++) {
        const matches = qcsSlotRows_(rows, slot);
        if (!matches.length) continue;
        if (matches.length !== 1) {
          slots.push(qcsNeedsReview_(slot, '此槽位有重複索引，請保留本機備份並聯絡管理員。'));
          continue;
        }
        try { slots.push(qcsReadFile_(matches[0], false).record); }
        catch (error) { slots.push(qcsNeedsReview_(slot, error.reviewCode ? error.message : undefined)); }
      }
      const after=qcsRows_(sheet,user.id);
      const signature=items=>items.map(row=>`${row.slot}:${row.revision}:${row.fileId}:${row.fileReferences}`).sort().join('|');
      if(signature(rows)===signature(after))
        return { ok:true, user:{id:user.id, name:user.name, email:user.email}, slots, serverNow:Date.now() };
    }
    const error=new Error('雲端槽位正在更新，請稍後重試。');error.busy=true;throw error;
  });
}
function loadCloudSave(sessionToken, slot, expectedRevision, expectedIdentity, recoverLocal) {
  return qcsResult_(() => {
    const user = qcsUser_(sessionToken), n = qcsSlot_(slot);
    const sheet=qcsSheet_();
    const read = () => {
      const matches = qcsSlotRows_(qcsRows_(sheet, user.id), n);
      if (matches.length !== 1) return qcsConflict_('雲端槽位已變更或需要核對，請重新整理。');
      if (expectedRevision != null && matches[0].revision !== Number(expectedRevision)) return qcsConflict_('存檔已變更，請核對清單後再讀取。');
      let current;
      try { current = qcsReadFile_(matches[0], true); }
      catch (error) { return qcsConflict_(error.reviewCode ? error.message : '雲端檔案需要核對，未讀取此槽位。'); }
      if (expectedIdentity && current.record.slotIdentity !== expectedIdentity) return qcsConflict_('存檔已變更，請核對清單後再讀取。');
      if ((current.record.status === 'recoverable') !== (recoverLocal === true) ||
          (recoverLocal === true && (!expectedIdentity || expectedRevision == null))) {
        return qcsConflict_('槽位的復原狀態已變更，請重新整理後再操作。');
      }
      // 讀取期間寫入者可能已換檔；僅交付讀取前後索引一致的完整版本。
      const after=qcsSlotRows_(qcsRows_(sheet,user.id),n);
      if(after.length!==1||after[0].revision!==matches[0].revision||after[0].fileId!==matches[0].fileId||
          after[0].fileReferences!==matches[0].fileReferences)
        return qcsConflict_('讀取期間雲端存檔已更新，請重新整理後再讀取。');
      return { ok:true, userId:user.id, ...current.record, payload:current.payload, serverNow:Date.now() };
    };
    return read();
  });
}
/** 只交付目前帳號、單一槽位索引所指向的原檔；不要求遊戲資料可解析。 */
function downloadRawCloudSave(sessionToken, slot) {
  return qcsResult_(() => {
    const user = qcsUser_(sessionToken), n = qcsSlot_(slot), sheet = qcsSheet_();
    const matches = qcsSlotRows_(qcsRows_(sheet, user.id), n);
    if (matches.length !== 1) throw new Error('槽位索引不唯一，無法安全下載原檔。');
    const row = matches[0];
    if (!row.fileId || row.fileReferences !== 1) throw new Error('槽位檔案歸屬不明，無法安全下載原檔。');
    let file, name, raw;
    try {
      file = DriveApp.getFileById(row.fileId);
      if (file.isTrashed()) throw new Error('trashed');
      name = file.getName();
      const prefix = qcsFilePrefix_(user.id, n);
      if ((name !== prefix + '.json' && !(name.startsWith(prefix + '_') && name.endsWith('.json'))) ||
          !qcsInSaveFolder_(file)) throw new Error('ownership');
      raw = file.getBlob().getDataAsString('UTF-8');
      // 可辨識的新格式若明確宣告其他帳號或槽位，不交付其內容。
      let stored = null;
      try { stored = JSON.parse(raw); } catch (error) { /* 損壞原檔仍可下載。 */ }
      if (stored && stored.cloudSaveFormat === 1 &&
          (String(stored.userId) !== user.id || Number(stored.slot) !== n)) throw new Error('ownership');
    } catch (error) {
      if (error.reviewCode) throw error;
      throw new Error('無法確認或讀取此帳號槽位的原始檔案。');
    }
    const after = qcsSlotRows_(qcsRows_(sheet, user.id), n);
    if (after.length !== 1 || after[0].fileId !== row.fileId || after[0].revision !== row.revision ||
        after[0].fileReferences !== 1) throw new Error('下載期間槽位已變更，請重新整理後再試。');
    return { ok:true, slot:n, revision:row.revision, raw, empty:raw.length === 0 };
  });
}
function qcsSaveReply_(record, userId) {
  return { ok:true, userId, ...record, summary:record, serverNow:Date.now() };
}
function saveCloudGame(sessionToken, slot, name, payload, expectedRevision, expectedGameId, expectedIdentity, creationId, replaceExisting) {
  return qcsResult_(() => {
    const user = qcsUser_(sessionToken), n = qcsSlot_(slot), label = qcsName_(name);
    const game = qcsRequirePayload_(payload), summary = qcsSummary_(game);
    if (JSON.stringify(payload).length > 7000000) throw new Error('存檔過大，超過 7MB 限制');
    const expected = Number(expectedRevision);
    if (!Number.isInteger(expected) || expected < 0) throw new Error('存檔版本無效');
    const replace = replaceExisting === true;
    const requestId = expected === 0 || replace ? String(creationId || summary.gameId) : '';
    if (requestId.length > 160) throw new Error('建立識別無效');
    return qcsLocked_(() => {
      const sheet = qcsSheet_(), rows = qcsRows_(sheet, user.id), matches = qcsSlotRows_(rows, n);
      if (matches.length > 1) return qcsConflict_('槽位有重複索引，無法安全寫入。');
      const old = matches[0];
      const current = old ? qcsReadFile_(old, false) : null;
      if (current?.record.status === 'recoverable') return qcsConflict_('此槽位只能恢復到本機，原檔已保留。');
      if (replace && (!old || expected < 1 || !expectedIdentity)) return qcsConflict_('找不到可安全取代的原槽位，請重新整理。');
      if (current && expected === 0 && current.creationId === requestId && current.record.dynastyId === summary.dynastyId) {
        return {...qcsSaveReply_(current.record, user.id), payload:qcsReadFile_(old, true).payload};
      }
      if (replace && current && current.creationId === requestId && current.record.dynastyId === summary.dynastyId && current.record.gameId === summary.gameId) {
        return {...qcsSaveReply_(current.record, user.id), payload:qcsReadFile_(old, true).payload};
      }
      if ((old && old.revision !== expected) || (!old && expected !== 0)) return qcsConflict_('雲端槽位已變更，請重新整理或讀取最新存檔。');
      if (replace && (current.record.slotIdentity !== expectedIdentity ||
          (expectedGameId && current.record.gameId !== String(expectedGameId)))) return qcsConflict_('原槽位識別或版本已變更，已停止取代。');
      if (!replace && current && (current.record.dynastyId !== summary.dynastyId ||
          (expectedGameId && current.record.gameId !== String(expectedGameId)) ||
          (expectedIdentity && current.record.slotIdentity !== expectedIdentity))) return qcsConflict_('此槽位屬於另一份存檔，已停止覆蓋。');
      if (!old || replace) {
        for (const row of rows) {
          if (old && row.row === old.row) continue;
          if (row.gameId === summary.gameId) return qcsConflict_('此遊戲已存在於另一個雲端槽位。');
          let other;
          try { other = qcsReadFile_(row, false); } catch (error) { continue; }
          if (other.record.dynastyId === summary.dynastyId) return qcsConflict_('此王朝已存在於另一個雲端槽位。');
        }
      }
      const folderId = qcsProperties_().getProperty(QCS_PREFIX + 'FOLDER_ID');
      if (!folderId) throw new Error('管理員尚未執行 setupCloudSaves');
      const folder = DriveApp.getFolderById(folderId), revision = expected + 1, updatedAt = Date.now();
      let slotIdentity = current?.record.slotIdentity;
      const envelope = {cloudSaveFormat:1, userId:user.id, slot:n, dynastyId:summary.dynastyId,
        fileRevision:revision, creationId:replace ? requestId : current?.creationId || requestId, payload};
      // 若索引寫入結果不明，重試可沿用相同的待提交檔案。
      const filename = qcsFilePrefix_(user.id, n) + '_' + qcsSha256_(JSON.stringify({...envelope, slotIdentity})) + '.json';
      const candidates = folder.getFilesByName(filename);
      let file;
      while (candidates.hasNext()) {
        const candidate = candidates.next();
        if (candidate.isTrashed()) continue;
        const raw = candidate.getBlob().getDataAsString('UTF-8');
        let candidateIdentity;
        try { candidateIdentity = JSON.parse(raw).slotIdentity; } catch (error) { continue; }
        if (candidateIdentity && (!slotIdentity || candidateIdentity === slotIdentity) &&
            raw === JSON.stringify({...envelope, slotIdentity:candidateIdentity})) {
          slotIdentity = candidateIdentity;
          file = candidate;
          break;
        }
      }
      if (!file) {
        slotIdentity = slotIdentity || qcsRandom_();
        const stored = JSON.stringify({...envelope, slotIdentity});
        file = folder.createFile(Utilities.newBlob(stored, 'application/json', filename));
      }
      const values = [user.id, n, label, file.getId(), revision, updatedAt, summary.eraName, summary.year,
        summary.gameId, summary.emperorName, summary.treasury, summary.ministerCount,
        summary.consortCount, summary.descendantCount, summary.unified];
      if (old) sheet.getRange(old.row, 1, 1, QCS_HEADERS.length).setValues([values]);
      else sheet.appendRow(values);
      SpreadsheetApp.flush();
      if (old && old.fileId !== file.getId() && !rows.some(row => row.row !== old.row && row.fileId === old.fileId)) {
        try { DriveApp.getFileById(old.fileId).setTrashed(true); } catch (error) { console.warn('舊版存檔清理失敗'); }
      }
      return qcsSaveReply_({slot:n, name:label, revision, updatedAt,
        contentSavedAt:file.getLastUpdated().getTime(),slotIdentity, ...summary}, user.id);
    });
  });
}
function renameCloudSave(sessionToken, slot, name, expectedRevision, expectedIdentity) {
  return qcsResult_(() => {
    const user = qcsUser_(sessionToken), n = qcsSlot_(slot);
    return qcsLocked_(() => {
      const sheet = qcsSheet_(), matches = qcsSlotRows_(qcsRows_(sheet, user.id), n);
      if (matches.length !== 1) return qcsConflict_('槽位已變更或需要核對。');
      const row = matches[0], {record} = qcsReadFile_(row, false);
      if (record.status === 'recoverable') return qcsConflict_('此槽位只能恢復到本機，原檔已保留。');
      if (row.revision !== Number(expectedRevision) || (expectedIdentity && record.slotIdentity !== expectedIdentity)) return qcsConflict_('雲端版本已變更，請重新整理。');
      const label = qcsName_(name), revision = row.revision + 1, updatedAt = Date.now();
      sheet.getRange(row.row, 3, 1, 4).setValues([[label, row.fileId, revision, updatedAt]]);
      SpreadsheetApp.flush();
      return { ok:true, ...record, name:label, revision, updatedAt };
    });
  });
}
function deleteCloudSave(sessionToken, slot, expectedRevision, expectedIdentity) {
  return qcsResult_(() => {
    const user = qcsUser_(sessionToken), n = qcsSlot_(slot);
    return qcsLocked_(() => {
      const sheet = qcsSheet_(), rows = qcsRows_(sheet, user.id), matches = qcsSlotRows_(rows, n);
      if (matches.length !== 1) return qcsConflict_('槽位已變更或需要核對。');
      const row = matches[0], {record} = qcsReadFile_(row, false);
      if (record.status === 'recoverable') return qcsConflict_('此槽位只能恢復到本機，原檔已保留。');
      if (row.revision !== Number(expectedRevision) || (expectedIdentity && record.slotIdentity !== expectedIdentity)) return qcsConflict_('雲端版本已變更，請重新整理。');
      sheet.deleteRow(row.row);
      SpreadsheetApp.flush();
      if (!rows.some(other => other.row !== row.row && other.fileId === row.fileId)) {
        try { DriveApp.getFileById(row.fileId).setTrashed(true); } catch (error) { console.warn('舊版存檔清理失敗'); }
      }
      return { ok:true };
    });
  });
}

// 玩家獎勵與存檔槽分開管理。帳號識別碼與廣告交易識別碼只保存雜湊。
const QPR_SHEET = '玩家廣告獎勵';
const QPR_HEADERS = ['account', 'claim', 'expiresAt', 'lastAttemptAt', 'transaction', 'unlockedAt'];
const QPR_CLAIM_TTL_MS = 24 * 60 * 60 * 1000;
const QPR_RETRY_MS = 30 * 1000;

function qprPublicAdConfig_() {
  const properties = qcsProperties_();
  const adUnit = properties.getProperty('QING_REWARD_GPT_UNIT') || '';
  const verifier = properties.getProperty('QING_REWARD_VERIFIER_SECRET') || '';
  const enabled = properties.getProperty('QING_REWARD_ADS_ENABLED') === 'true' &&
    /^\/\d+(?:,\d+)?\/[A-Za-z0-9_/-]{1,180}$/.test(adUnit) && verifier.length >= 43 &&
    verifier !== properties.getProperty('QING_PAGES_API_SECRET');
  return { enabled, adUnit: enabled ? adUnit : '' };
}

function qprSheet_(create) {
  const book = SpreadsheetApp.openById(QING_SPREADSHEET_ID);
  let sheet = book.getSheetByName(QPR_SHEET);
  if (!sheet && create) {
    sheet = book.insertSheet(QPR_SHEET);
    sheet.appendRow(QPR_HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function qprFind_(sheet, column, value) {
  const last = sheet?.getLastRow() || 0;
  if (last < 2) return 0;
  const hit = sheet.getRange(2, column, last - 1, 1).createTextFinder(value)
    .matchEntireCell(true).matchCase(true).findNext();
  return hit ? hit.getRow() : 0;
}

function qprStatus_(sessionToken) {
  const account = qcsSha256_('reward:' + qcsUser_(sessionToken).id);
  const sheet = qprSheet_(false);
  const row = qprFind_(sheet, 1, account);
  const unlocked = !!(row && sheet.getRange(row, 6).getValue());
  return { ok: true, unlocked };
}

function qprBegin_(sessionToken) {
  if (!qprPublicAdConfig_().enabled) return { ok: false, error: '獎勵廣告目前未開放。' };
  const account = qcsSha256_('reward:' + qcsUser_(sessionToken).id);
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const sheet = qprSheet_(true);
    const row = qprFind_(sheet, 1, account);
    const previous = row ? sheet.getRange(row, 1, 1, QPR_HEADERS.length).getValues()[0] : [];
    if (previous[5]) return { ok: true, unlocked: true };

    const now = Date.now();
    if (now - Number(previous[3] || 0) < QPR_RETRY_MS) {
      return { ok: false, error: '請等候 30 秒後再嘗試觀看。' };
    }
    const validClaim = Number(previous[2]) > now;
    const claimId = validClaim ? String(previous[1]) : 'reward_' + qcsRandom_();
    const expiresAt = validClaim ? Number(previous[2]) : now + QPR_CLAIM_TTL_MS;
    const values = [account, claimId, expiresAt, now, '', ''];
    if (row) sheet.getRange(row, 1, 1, values.length).setValues([values]);
    else sheet.appendRow(values);
    SpreadsheetApp.flush();
    return { ok: true, unlocked: false, claimId };
  } finally {
    lock.releaseLock();
  }
}

// 只由已驗證廣告平台通知的伺服器呼叫；瀏覽器傳輸方法清單沒有這個入口。
function qprComplete_(claimId, transactionId) {
  if (typeof claimId !== 'string' || !/^reward_[a-f0-9]{64}$/.test(claimId) ||
      typeof transactionId !== 'string' || !transactionId.trim() || transactionId.length > 256) {
    return { ok: false, error: '廣告驗證資料格式無效。' };
  }
  const transaction = qcsSha256_('transaction:' + transactionId);
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const sheet = qprSheet_(false);
    const row = qprFind_(sheet, 2, claimId);
    const used = qprFind_(sheet, 5, transaction);
    if (used) return used === row && row
      ? { ok: true, unlocked: true } : { ok: false, error: '交易已結算。' };
    if (!row) return { ok: false, error: '找不到獎勵請求。' };
    const values = sheet.getRange(row, 1, 1, QPR_HEADERS.length).getValues()[0];
    if (values[5]) return { ok: false, error: '此帳號已發放獎勵。' };
    const now = Date.now();
    if (Number(values[2]) < now) return { ok: false, error: '獎勵請求已逾時。' };
    sheet.getRange(row, 5, 1, 2).setValues([[transaction, now]]);
    SpreadsheetApp.flush();
    return { ok: true, unlocked: true };
  } finally {
    lock.releaseLock();
  }
}

// 遊戲公告獨立存放在 Script Properties，不與玩家存檔或排行榜資料混用。
const QCS_ANNOUNCEMENT_PREFIX = 'QING_ANNOUNCEMENT_ITEM_';
const QCS_ANNOUNCEMENT_ADMINS_PROPERTY = 'QING_ANNOUNCEMENT_ADMIN_EMAILS';
function qcsAnnouncementAdmin_(sessionToken) {
  const user = qcsUser_(sessionToken);
  const allowed = qcsAnnouncementAdminEmails_();
  if (!user.email || !allowed.includes(user.email.toLowerCase())) throw new Error('此 Google 帳號沒有公告管理權限');
  return user;
}
function qcsAnnouncementAdminEmails_() {
  const configured = String(qcsProperties_().getProperty(QCS_ANNOUNCEMENT_ADMINS_PROPERTY) || '')
    .split(/[\s,;]+/).map(value => value.trim().toLowerCase()).filter(Boolean);
  // Web App 設定為 USER_DEPLOYING 時，部署者本人自動擁有管理權；屬性可額外加入共同管理者。
  try {
    const owner = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
    if (owner) configured.push(owner);
  } catch (error) { console.warn('無法取得 GAS 部署者 email；公告管理仍可使用明確白名單'); }
  return [...new Set(configured)];
}
function qcsRegisterAnnouncementAdmin_() {
  // 僅由 Apps Script 編輯器執行 setupCloudSaves() 時將執行帳號加入白名單。
  // 網頁端不可直接呼叫此底線函式，玩家不能自行授予公告管理權。
  let email = '';
  try { email = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase(); }
  catch (error) { console.warn('此執行環境無法取得 GAS 管理者 email'); }
  if (!email) return false;
  const props = qcsProperties_();
  const allowed = String(props.getProperty(QCS_ANNOUNCEMENT_ADMINS_PROPERTY) || '')
    .split(/[\s,;]+/).map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(email)) allowed.push(email);
  props.setProperty(QCS_ANNOUNCEMENT_ADMINS_PROPERTY, [...new Set(allowed)].join(', '));
  return true;
}
function qcsAnnouncementCleanText_(value, maxLength, fallback) {
  const text = String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (!text && fallback) return fallback;
  if (text.length > maxLength) throw new Error('公告欄位超過字數限制');
  return text;
}
function qcsAnnouncementRows_() {
  const properties = qcsProperties_().getProperties();
  return Object.keys(properties).filter(key => key.indexOf(QCS_ANNOUNCEMENT_PREFIX) === 0).map(key => {
    try { return JSON.parse(properties[key]); } catch (error) { return null; }
  }).filter(Boolean).sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
}
function getAnnouncements() {
  return qcsResult_(() => {
    const now = Date.now();
    const announcements = qcsAnnouncementRows_().filter(item => item.status === 'published' &&
      (!Number(item.startAt) || Number(item.startAt) <= now) && (!Number(item.endAt) || Number(item.endAt) >= now))
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
      .slice(0, 50).map(({ id, title, body, pinned, createdAt, updatedAt, startAt, endAt }) =>
        ({ id, title, body, pinned, createdAt, updatedAt, startAt, endAt }));
    return { ok: true, announcements };
  });
}
function listAnnouncementAdmin(sessionToken) {
  return qcsResult_(() => {
    qcsAnnouncementAdmin_(sessionToken);
    return { ok: true, announcements: qcsAnnouncementRows_().slice(0, 100) };
  });
}
function saveAnnouncement(sessionToken, input) {
  return qcsResult_(() => qcsLocked_(() => {
    const admin = qcsAnnouncementAdmin_(sessionToken);
    const data = input && typeof input === 'object' ? input : {};
    const id = String(data.id || Utilities.getUuid()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    if (!id) throw new Error('公告識別碼無效');
    const props = qcsProperties_(), key = QCS_ANNOUNCEMENT_PREFIX + id;
    const oldRaw = props.getProperty(key);
    const old = oldRaw ? JSON.parse(oldRaw) : null;
    if (!old && qcsAnnouncementRows_().length >= 50) throw new Error('公告數量已達上限，請先封存或刪除舊公告');
    const title = qcsAnnouncementCleanText_(data.title, 100, '');
    const body = qcsAnnouncementCleanText_(data.body, 1500, '');
    if (!title || !body) throw new Error('請填寫公告標題與內容');
    const status = ['draft', 'published', 'archived'].includes(data.status) ? data.status : 'draft';
    const startAt = Math.max(0, Number(data.startAt) || 0), endAt = Math.max(0, Number(data.endAt) || 0);
    if (startAt && endAt && endAt < startAt) throw new Error('下架時間不可早於發布時間');
    const item = { id, title, body, status, pinned: !!data.pinned, startAt, endAt,
      createdAt: old ? Number(old.createdAt) || Date.now() : Date.now(), updatedAt: Date.now(),
      updatedBy: admin.email };
    props.setProperty(key, JSON.stringify(item));
    return { ok: true, announcement: item };
  }));
}
function deleteAnnouncement(sessionToken, id) {
  return qcsResult_(() => qcsLocked_(() => {
    qcsAnnouncementAdmin_(sessionToken);
    const safeId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    if (!safeId) throw new Error('公告識別碼無效');
    qcsProperties_().deleteProperty(QCS_ANNOUNCEMENT_PREFIX + safeId);
    return { ok: true };
  }));
}
function canManageAnnouncements(sessionToken) {
  return qcsResult_(() => {
    const user = qcsUser_(sessionToken);
    const allowed = qcsAnnouncementAdminEmails_();
    return { ok: true, allowed: !!user.email && allowed.includes(user.email.toLowerCase()) };
  });
}
