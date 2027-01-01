import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectId = 'demo-dachikingdom-spa';
const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:18080';
const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:19099';
const [firestoreHost, firestorePortText] = firestoreEmulator.split(':');
const [authHost, authPortText] = authEmulator.split(':');
const firestorePort = Number(firestorePortText);
const authPort = Number(authPortText);
const emulatorViteEnv = {
  ...process.env,
  VITE_FIREBASE_ENVIRONMENT: 'test',
  VITE_FIREBASE_EXPECTED_TEST_PROJECT_ID: projectId,
  VITE_FIREBASE_PRODUCTION_PROJECT_ID: '',
  VITE_FIREBASE_USE_EMULATORS: 'true',
  VITE_FIREBASE_AUTH_EMULATOR_URL: `http://${authHost}:${authPort}`,
  VITE_FIRESTORE_EMULATOR_HOST: firestoreHost,
  VITE_FIRESTORE_EMULATOR_PORT: String(firestorePort),
  VITE_FIREBASE_API_KEY: 'demo-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: `${projectId}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: projectId,
  VITE_FIREBASE_STORAGE_BUCKET: `${projectId}.firebasestorage.app`,
  VITE_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
  VITE_FIREBASE_APP_ID: '1:000000000000:web:0000000000000000000000'
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const runNodeScript = relative => {
  const result = spawnSync(process.execPath, [path.join(root, relative)], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${relative} failed with exit code ${result.status}`);
};

let viteProcess = null;
let viteExitCode = null;
const testPort = Number(process.env.SPA_TEST_PORT || 4175);
const baseUrl = process.env.SPA_TEST_BASE_URL || `http://127.0.0.1:${testPort}`;
if (!process.env.SPA_TEST_BASE_URL) {
  runNodeScript('scripts/generate-game.mjs');
  runNodeScript('scripts/prepare-spa-assets.mjs');
  viteProcess = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--mode', 'test',
    '--host', '127.0.0.1', '--port', String(testPort), '--strictPort'], {
    cwd: root, env: emulatorViteEnv, stdio: ['ignore', 'pipe', 'pipe']
  });
  viteProcess.stdout.on('data', chunk => process.stdout.write(`[vite] ${chunk}`));
  viteProcess.stderr.on('data', chunk => process.stderr.write(`[vite] ${chunk}`));
  viteProcess.on('exit', code => { viteExitCode = code ?? 0; });
}

async function waitForServer() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (viteProcess && viteExitCode !== null) throw new Error(`Vite test server exited early (${viteExitCode})`);
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Vite test server did not start: ${baseUrl}`);
}

async function resetEmulatorData() {
  const responses = await Promise.all([
    fetch(`http://${firestoreHost}:${firestorePort}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' }),
    fetch(`http://${authHost}:${authPort}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' })
  ]);
  assert(responses.every(response => response.ok), 'Unable to reset Firebase Emulator test data');
}

async function grantAdmin(uid) {
  const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  const environment = await initializeTestEnvironment({
    projectId,
    firestore: { host: firestoreHost, port: firestorePort, rules }
  });
  try {
    await environment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'admins', uid), { enabled: true, testOnly: true });
    });
  } finally {
    await environment.cleanup();
  }
}

async function bridgeCall(page, method, args = [], timeoutMs = 12_000) {
  return page.evaluate(({ method, args, timeoutMs }) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Firebase bridge timeout: ${method}`)), timeoutMs);
    const finish = callback => value => { clearTimeout(timer); callback(value); };
    const runner = globalThis.google.script.run
      .withSuccessHandler(finish(resolve))
      .withFailureHandler(finish(error => reject(new Error(error?.message || String(error)))));
    runner[method](...args);
  }), { method, args, timeoutMs });
}

async function closeTutorialIfVisible(page) {
  const button = page.getByRole('button', { name: '朕知道了', exact: true });
  if (await button.isVisible().catch(() => false)) await button.click();
}

async function finishOpeningIfVisible(page) {
  const skip = page.getByRole('button', { name: '跳過動畫', exact: true });
  const enter = page.getByRole('button', { name: '進入遊戲', exact: true });
  const gameReady = page.getByRole('button', { name: /結束本年/ });
  await Promise.race([
    skip.waitFor({ timeout: 12_000 }),
    enter.waitFor({ timeout: 12_000 }),
    gameReady.waitFor({ timeout: 12_000 })
  ]).catch(() => null);
  if (await skip.isVisible().catch(() => false)) await skip.click();
  if (await enter.isVisible().catch(() => false)) await enter.click();
}

async function resolveAnnualDialogs(page) {
  const labels = ['妃嬪病危御前裁決', '後宮重要結果請旨', '後宮危急待聖裁', '後宮宮鬥事件'];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let handled = false;
    for (const label of labels) {
      const dialog = page.getByRole('dialog', { name: label });
      if (!await dialog.isVisible().catch(() => false)) continue;
      const button = dialog.locator('button:visible:not(:disabled)').last();
      if (await button.count()) await button.click();
      handled = true;
      await page.waitForTimeout(50);
      break;
    }
    if (!handled) return;
  }
  const active = await page.locator('[role="dialog"]:visible').evaluateAll(items => items.map(item => item.getAttribute('aria-label')));
  throw new Error(`Annual settlement left too many unresolved blocking dialogs: ${active.join(', ')}`);
}

const candidates = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);
const executablePath = candidates.find(candidate => fs.existsSync(candidate));
const browser = await chromium.launch({ headless: true, executablePath });

try {
  await waitForServer();
  await resetEmulatorData();

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await desktop.newPage();
  const browserErrors = [];
  page.on('pageerror', error => browserErrors.push(String(error?.stack || error).slice(0, 2000)));
  await page.addInitScript(() => {
    let seed = 173;
    Math.random = () => ((seed = seed * 48271 % 2147483647) - 1) / 2147483646;
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  try { await page.getByRole('button', { name: '登基大典（開始新遊戲）', exact: true }).waitFor(); }
  catch (error) {
    const diagnostic = await page.evaluate(() => ({ text:document.body.innerText.slice(0, 3000), html:document.body.innerHTML.slice(0, 1000) }));
    throw new Error(`SPA start screen did not render: ${JSON.stringify({ browserErrors, diagnostic })}`, { cause:error });
  }
  const ads = await page.evaluate(() => ({
    contentSite: globalThis.QING_WEB_CONTENT_SITE,
    live: globalThis.QING_ADSENSE_LIVE,
    preview: globalThis.QING_DISPLAY_AD_PREVIEW_MODE,
    scriptCount: document.querySelectorAll('script[data-qing-adsense]').length
  }));
  assert(ads.contentSite === true && ads.live === false && ads.preview === false && ads.scriptCount === 0,
    `Default SPA build must expose public navigation without loading AdSense: ${JSON.stringify(ads)}`);
  assert(await page.getByRole('navigation', { name: '網站內容導覽' }).count() === 1,
    'SPA public-content navigation was not rendered');
  const bridge = await page.evaluate(() => ({
    configured: globalThis.qingFirebase?.configured,
    environment: globalThis.qingFirebase?.environment,
    usingEmulators: globalThis.qingFirebase?.usingEmulators
  }));
  assert(bridge.configured && bridge.environment === 'test' && bridge.usingEmulators,
    `SPA did not connect to isolated emulators: ${JSON.stringify(bridge)}`);

  await page.getByRole('button', { name: /Google 登入／雲端存檔/ }).click();
  await page.getByRole('dialog', { name: /存檔管理|Google 帳號與五槽雲端存檔/ }).waitFor();
  await page.getByRole('button', { name: '使用 Google 帳號登入' }).click();
  await page.getByText('Emulator 測試玩家', { exact: true }).waitFor();
  assert(await page.getByText('空白槽位', { exact: true }).count() === 5, 'Cloud save panel did not show five slots');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Google 登入／雲端存檔/ }).waitFor();
  await page.getByRole('button', { name: /Google 登入／雲端存檔/ }).click();
  await page.getByText('Emulator 測試玩家', { exact: true }).waitFor();
  const restoredAuth = await page.evaluate(() => globalThis.qingFirebase.getEmulatorAuthState());
  assert(restoredAuth && !restoredAuth.anonymous, 'Firebase login persistence was not restored after reload');
  await page.getByRole('dialog', { name: /存檔管理|Google 帳號與五槽雲端存檔/ })
    .getByRole('button', { name: '關閉', exact: true }).click();

  await page.locator('input[placeholder="例如：康熙"]').fill('測試');
  await page.locator('input[placeholder="例如：愛新覺羅·玄燁"]').fill('測試皇帝');
  await page.getByRole('button', { name: '登基大典（開始新遊戲）', exact: true }).click();
  await finishOpeningIfVisible(page);
  const newPlayerGuide=page.locator('[data-new-player-guide]');
  await newPlayerGuide.waitFor();
  for(const target of ['resources','court','end-year','settings']){
    assert(await newPlayerGuide.getAttribute('data-new-player-guide')===target,`New player guide missed ${target}`);
    assert(String(await page.locator(`[data-new-player-target="${target}"]`).getAttribute('class')).includes('ring-4'),
      `New player guide did not highlight ${target}`);
    await newPlayerGuide.getByRole('button',{name:target==='settings'?'開始治理':'下一步'}).click();
  }
  assert(await newPlayerGuide.count()===0,'New player guide did not close');
  assert(await page.evaluate(()=>localStorage.getItem('qing_new_player_guide_v1'))==='complete',
    'New player guide completion was not saved');
  await page.getByTestId('game-settings').click();
  await page.getByRole('button',{name:'重播新手引導'}).click();
  await newPlayerGuide.waitFor();
  await newPlayerGuide.getByRole('button',{name:'跳過引導'}).click();
  assert(await newPlayerGuide.count()===0,'Skipped new player guide stayed open');

  await page.locator('[data-new-player-target="court"]').click();
  const pageTip=page.getByRole('dialog',{name:'頁面快速提示'});
  await pageTip.waitFor();
  assert(await pageTip.getByText('上朝政務',{exact:true}).count()===1,'First court visit did not show its short tip');
  await pageTip.getByRole('button',{name:'知道了'}).click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('qing_page_guides_v1')||'[]').includes('COURT'));
  await page.evaluate(()=>localStorage.removeItem('qing_new_player_guide_v1'));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:/結束本年/}).waitFor();
  assert(await newPlayerGuide.count()===0,'Loading an existing save started the opening guide');
  await page.locator('[data-new-player-target="court"]').click();
  assert(await pageTip.count()===0,'Viewed court page tip reappeared after reload');
  await page.getByTestId('game-settings').click();
  await page.getByRole('button',{name:'重設頁面提示'}).click();
  await pageTip.waitFor();
  await pageTip.getByRole('button',{name:'略過'}).click();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:/結束本年/}).waitFor();
  try {
    await page.getByRole('button', { name: /結束本年/ }).waitFor({ timeout: 12_000 });
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({ save: localStorage.getItem('qing_saveData'), text: document.body.innerText.slice(-5000) }));
    throw new Error(`Normal game did not reach throne UI: ${JSON.stringify(diagnostic)}`, { cause: error });
  }
  const firstSave = await page.evaluate(() => JSON.parse(localStorage.getItem('qing_saveData')));
  assert(firstSave?.gameState?.gameMode === 'standard', 'Standard game did not create a local save');

  const firstYear = Number(firstSave.gameState.year);
  await page.getByRole('button', { name: /結束本年/ }).click();
  try {
    await page.waitForFunction(year => {
      try { return Number(JSON.parse(localStorage.getItem('qing_saveData'))?.gameState?.year) > year; }
      catch { return false; }
    }, firstYear, { timeout: 20_000 });
  } catch (error) {
    const diagnostic=await page.evaluate(() => ({year:JSON.parse(localStorage.getItem('qing_saveData'))?.gameState?.year,
      text:document.body.innerText.slice(-2500)}));
    throw new Error(`Annual settlement did not advance: ${JSON.stringify({diagnostic,browserErrors})}`,{cause:error});
  }
  await resolveAnnualDialogs(page);
  const closeYearReport = page.getByRole('button', { name: '關閉年度財報' });
  if (await closeYearReport.isVisible().catch(() => false)) await closeYearReport.click();
  const newYearAlert = page.getByRole('alertdialog');
  if (await newYearAlert.isVisible().catch(() => false)) {
    await newYearAlert.getByRole('button', { name: /朕知道了/ }).click();
  }

  const currentSave = await page.evaluate(() => JSON.parse(localStorage.getItem('qing_saveData')));
  const legacySave = structuredClone(currentSave);
  legacySave.version = 1;
  delete legacySave.gameState.nationalPolicies;
  delete legacySave.gameState.emperorAvatar;
  await page.getByRole('button', { name: /系統設定/ }).click();
  await page.getByRole('tab', { name: '存檔與遊戲' }).click();
  await page.getByRole('button', { name: /導入存檔/ }).click();
  await page.getByPlaceholder('貼上完整的存檔代碼...').fill(JSON.stringify(legacySave));
  await page.getByRole('button', { name: '檢查備份', exact: true }).click();
  await page.getByRole('button', { name: '載入備份並進入遊戲', exact: true }).click();
  await page.getByRole('button', { name: '載入備份並進入遊戲', exact: true }).click();
  await page.getByText(/已載入.+原網頁進度可在存檔管理復原。/).waitFor();
  await page.getByRole('button', { name: /結束本年/ }).waitFor();

  const payload = await page.evaluate(() => JSON.parse(localStorage.getItem('qing_saveData')));
  const gameId = payload.gameState.gameId;
  const created = await bridgeCall(page, 'saveCloudGame', ['', 2, 'Phase03 測試槽位', payload, 0, '', '', 'phase03-browser']);
  assert(created.ok && created.revision === 1 && created.slot === 2, 'Cloud save creation failed');
  const loaded = await bridgeCall(page, 'loadCloudSave', ['', 2, 1, created.slotIdentity]);
  assert(loaded.ok && loaded.payload.gameState.gameId === gameId, 'Cloud save load failed');
  const changedPayload = structuredClone(payload);
  changedPayload.gameState.year = Number(changedPayload.gameState.year) + 1;
  const overwritten = await bridgeCall(page, 'saveCloudGame',
    ['', 2, 'Phase03 測試槽位', changedPayload, 1, gameId, created.slotIdentity, '', false]);
  assert(overwritten.ok && overwritten.revision === 2, 'Cloud save overwrite failed');
  const renamed = await bridgeCall(page, 'renameCloudSave', ['', 2, 'Phase03 已改名', 2, created.slotIdentity]);
  assert(renamed.ok && renamed.revision === 3 && renamed.name === 'Phase03 已改名', 'Cloud save rename failed');
  const conflict = await bridgeCall(page, 'renameCloudSave', ['', 2, '過期版本', 2, created.slotIdentity]);
  assert(conflict.ok === false && conflict.conflict === true, 'Cloud revision conflict was not protected');
  const slots = await bridgeCall(page, 'listCloudSaves');
  assert(slots.slots.some(slot => slot.slot === 2 && slot.name === 'Phase03 已改名'), 'Cloud save list is missing renamed slot');
  const deleted = await bridgeCall(page, 'deleteCloudSave', ['', 2, 3, created.slotIdentity]);
  assert(deleted.ok, 'Cloud save deletion failed');

  const rankGameId = 'run_phase03_browser';
  const dynastyId = 'dynasty_phase03_browser';
  let legacyRankWriteBlocked = false;
  try { await bridgeCall(page, 'submitLeaderboardScore', [{
    gameId: rankGameId, dynastyId, name: '測試皇帝', eraName: '測試', gameMode: 'challenge',
    campaignRulesVersion: 1, specialConsortRulesVersion: 0, avatarValue: '', challengePoints: 3,
    challengeProgress: 4, challengeMaxPopulation: 4000, challengeMaxArmy: 80, challengeMaxStability: 75,
    challengeMaxTechCount: 3, years: 5, maxTreasury: 8000, maxMinisterScore: 90, maxChildScore: 80,
    maxConsortCount: 2, maxDescendantCount: 3
  }]); } catch (error) { legacyRankWriteBlocked = /可信任排行榜驗證/.test(String(error)); }
  assert(legacyRankWriteBlocked, 'Firebase Bridge allowed an unverified legacy leaderboard write');
  let dynastyRankWriteBlocked = false;
  try { await bridgeCall(page, 'submitDynastyLeaderboardScore', [{
    dynastyId, gameId: rankGameId, mode: 'challenge', dynastyName: 'Phase03 王朝', emperorName: '測試皇帝',
    eraName: '測試', emperorNames: ['測試皇帝'], dynastyYears: 8, challengePoints: 3,
    firstUnification: { value: 8, at: 1 }, treasury: { value: 9000, at: 2 },
    minister: { value: 90, at: 3 }, child: { value: 80, at: 4 }, reign: { value: 8, at: 5 },
    foreign: { countries: ['測試國'], stages: ['T-1'], at: 6 }, endless: { value: 4, at: 7 },
    merit: { A: 10, B: 30, C: 5, at: 8 }, challenge: { totalStages: 25, progress: 4,
      population: 4000, army: 80, stability: 75, tech: 3 }, avatarValue: '', snapshotAt: Date.now()
  }]); } catch (error) { dynastyRankWriteBlocked = /可信任排行榜驗證/.test(String(error)); }
  assert(dynastyRankWriteBlocked, 'Firebase Bridge allowed an unverified dynasty leaderboard write');
  let importRankWriteBlocked = false;
  try { await bridgeCall(page, 'importExistingLeaderboardScores', [[{ gameId: rankGameId }]]); }
  catch (error) { importRankWriteBlocked = /可信任排行榜驗證/.test(String(error)); }
  assert(importRankWriteBlocked, 'Firebase Bridge allowed legacy leaderboard import');

  const permissionBefore = await bridgeCall(page, 'canManageAnnouncements');
  assert(permissionBefore.allowed === false, 'Ordinary player unexpectedly has announcement admin permission');
  let deniedAnnouncement = false;
  try {
    await bridgeCall(page, 'saveAnnouncement', ['', { id: 'phase03-denied', title: '不應成功', body: '拒絕測試' }]);
  } catch { deniedAnnouncement = true; }
  assert(deniedAnnouncement, 'Ordinary player was able to write announcements');
  const authState = await page.evaluate(() => globalThis.qingFirebase.getEmulatorAuthState());
  await grantAdmin(authState.uid);
  const permissionAfter = await bridgeCall(page, 'canManageAnnouncements');
  assert(permissionAfter.allowed === true, 'Seeded test admin permission was not recognized');
  const announcement = await bridgeCall(page, 'saveAnnouncement', ['', {
    id: 'phase03-browser', title: 'Phase03 測試公告', body: '僅存在 Emulator', status: 'published', pinned: true
  }]);
  assert(announcement.ok, 'Admin announcement creation failed');
  const publicAnnouncements = await bridgeCall(page, 'getAnnouncements');
  assert(publicAnnouncements.announcements.some(item => item.id === 'phase03-browser'), 'Published announcement was not readable');
  const adminAnnouncements = await bridgeCall(page, 'listAnnouncementAdmin');
  assert(adminAnnouncements.announcements.some(item => item.id === 'phase03-browser'), 'Admin announcement list failed');
  await bridgeCall(page, 'deleteAnnouncement', ['', 'phase03-browser']);

  await resolveAnnualDialogs(page);
  await page.evaluate(() => globalThis.qingFirebase.setEmulatorNetworkEnabled(false));
  const beforeOfflineSave = await page.evaluate(() => Number(JSON.parse(localStorage.getItem('qing_saveData')).savedAt));
  await page.getByRole('button', { name: /強徵稅賦/ }).click();
  await page.waitForFunction(previous => Number(JSON.parse(localStorage.getItem('qing_saveData')).savedAt) >= previous,
    beforeOfflineSave, { timeout: 5_000 });
  let offlineWriteFailed = false;
  try {
    await bridgeCall(page, 'saveCloudGame', ['', 3, '離線不得寫入', payload, 0, '', '', 'offline-test'], 5_000);
  } catch { offlineWriteFailed = true; }
  assert(offlineWriteFailed, 'Cloud write unexpectedly succeeded while Firestore network was disabled');
  await page.evaluate(() => globalThis.qingFirebase.setEmulatorNetworkEnabled(true));

  await page.locator('button').filter({ hasText: '☁' }).last().click();
  const cloudDialog = page.getByRole('dialog', { name: /存檔管理|Google 帳號與五槽雲端存檔/ });
  await cloudDialog.getByRole('button', { name: '登出', exact: true }).click();
  await page.getByRole('button', { name: '確定', exact: true }).click();
  await page.waitForFunction(async () => (await globalThis.qingFirebase.getEmulatorAuthState())?.anonymous === true);
  let anonymousRankBlocked = false;
  try { await bridgeCall(page, 'submitLeaderboardScore', [{
    gameId: 'run_phase03_anonymous', name: '匿名測試玩家', avatarValue: '', gameMode: 'standard',
    campaignRulesVersion: 1, specialConsortRulesVersion: 0, years: 1, maxTreasury: 100
  }]); } catch (error) { anonymousRankBlocked = /可信任排行榜驗證/.test(String(error)); }
  assert(anonymousRankBlocked, 'Anonymous player bypassed unverified leaderboard protection');
  await desktop.close();

  const challengeContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const challengePage = await challengeContext.newPage();
  await challengePage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await challengePage.getByRole('button', { name: /挑戰模式/ }).click();
  await challengePage.locator('.start-challenge-grid > div').first().getByRole('button').nth(1).click();
  await challengePage.locator('input[placeholder="例如：康熙"]').fill('挑戰');
  await challengePage.locator('input[placeholder="例如：愛新覺羅·玄燁"]').fill('挑戰皇帝');
  await challengePage.getByRole('button', { name: /開始.*挑戰/ }).click();
  await finishOpeningIfVisible(challengePage);
  await closeTutorialIfVisible(challengePage);
  await challengePage.getByRole('button', { name: /結束本年/ }).waitFor();
  const challengeSave = await challengePage.evaluate(() => JSON.parse(localStorage.getItem('qing_saveData')));
  assert(challengeSave.gameState.gameMode === 'challenge' && challengeSave.gameState.challengePoints > 0,
    'Challenge mode did not start with locked challenge settings');
  await challengeContext.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await mobilePage.getByRole('button', { name: '登基大典（開始新遊戲）', exact: true }).waitFor();
  await mobilePage.getByRole('button', { name: /系統設定／存檔/ }).click();
  await mobilePage.getByRole('dialog', { name: '系統設定' }).waitFor();
  const mobileOverflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(mobileOverflow <= 2, `Mobile layout has horizontal overflow: ${mobileOverflow}px`);
  await mobilePage.getByRole('dialog',{name:'系統設定'}).getByRole('button',{name:'關閉'}).click();
  await mobilePage.locator('input[placeholder="例如：康熙"]').fill('手機測試');
  await mobilePage.locator('input[placeholder="例如：愛新覺羅·玄燁"]').fill('手機皇帝');
  await mobilePage.getByRole('button',{name:'登基大典（開始新遊戲）',exact:true}).click();
  await finishOpeningIfVisible(mobilePage);
  const mobileGuide=mobilePage.locator('[data-new-player-guide]');
  await mobileGuide.waitFor();
  for(const target of ['resources','court','end-year','settings']){
    await mobilePage.waitForFunction(value=>{
      const element=document.querySelector(`[data-new-player-target="${value}"]`);
      const guide=document.querySelector('[data-new-player-guide]');
      if(!element||!guide)return false;
      const rectangle=element.getBoundingClientRect();
      return rectangle.bottom>0&&rectangle.top<guide.getBoundingClientRect().top;
    },target,{timeout:4000});
    await mobileGuide.getByRole('button',{name:target==='settings'?'開始治理':'下一步'}).click();
  }
  assert(await mobileGuide.count()===0,'Mobile guide did not finish');
  await mobile.close();

  console.log('SPA browser integration passed: startup, simulated auth, persistence, local/legacy saves, annual settlement, cloud CRUD/conflicts, unverified ranking blocks, announcements, offline handling, and desktop/mobile flows.');
} finally {
  await browser.close();
  if (viteProcess && !viteProcess.killed) viteProcess.kill('SIGTERM');
}
