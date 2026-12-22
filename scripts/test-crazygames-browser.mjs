import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import fs from 'node:fs';

const port = 4188;
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--config', 'vite.crazygames.config.ts', '--host', '127.0.0.1', '--port', String(port)], {
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverOutput = '';
server.stdout.on('data', chunk => { serverOutput += chunk; });
server.stderr.on('data', chunk => { serverOutput += chunk; });

const sdkFixture = `
window.__cgEvents=[];
window.CrazyGames={SDK:{environment:'local',init:async()=>{},data:{
getItem:key=>localStorage.getItem('cg:'+key),setItem:(key,value)=>localStorage.setItem('cg:'+key,value),removeItem:key=>localStorage.removeItem('cg:'+key)},
user:{systemInfo:{locale:'en-US',applicationType:'browser'},getUser:async()=>null,showAuthPrompt:async()=>null,getUserToken:async()=>'',addAuthListener:()=>{},removeAuthListener:()=>{}},
game:{settings:{muteAudio:false,disableChat:false},isOfflineMode:false,gameplayStart:()=>window.__cgEvents.push('start'),gameplayStop:()=>window.__cgEvents.push('stop'),loadingStart:()=>window.__cgEvents.push('loading-start'),loadingStop:()=>window.__cgEvents.push('loading-stop'),addSettingsChangeListener:listener=>window.__cgSettingsListener=listener,removeSettingsChangeListener:()=>{}},
ad:{requestAd:(_kind,callbacks)=>callbacks.adError()}}};`;

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { const response = await fetch(origin); if (response.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`CrazyGames preview did not start:\n${serverOutput}`);
}

let browser;
let localMetrics = null;
try {
  await waitForServer();
  const systemChromium = process.env.PLAYWRIGHT_CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  browser = await chromium.launch({ headless: true, executablePath: systemChromium });
  for (const viewport of [
    { width: 1365, height: 768 },
    { width: 1216, height: 684 },
    { width: 907, height: 510 },
    { width: 800, height: 450 },
    { width: 390, height: 844 }
  ]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') pageErrors.push(message.text()); });
    const unexpectedOrigins = new Set();
    page.on('request', request => {
      const url = request.url();
      if (!url.startsWith(origin) && url !== 'https://sdk.crazygames.com/crazygames-sdk-v3.js' &&
          !url.startsWith('https://daqingkingdom-api.dennischu0116.workers.dev/')) unexpectedOrigins.add(new URL(url).origin);
    });
    await page.route('https://sdk.crazygames.com/crazygames-sdk-v3.js', route => route.fulfill({
      status: 200, contentType: 'application/javascript', body: sdkFixture
    }));
    await page.route('https://daqingkingdom-api.dennischu0116.workers.dev/**', route => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: [], meta: {} })
    }));
    await page.goto(origin, { waitUntil: 'networkidle' });
    try { await page.waitForFunction(() => globalThis.qingPlatform?.id === 'crazygames'); }
    catch (error) { throw new Error(`CrazyGames bootstrap failed: ${pageErrors.join(' | ') || error.message}`); }
    const result = await page.evaluate(() => {
      const tutorialText = document.querySelector('.whitespace-pre-line')?.textContent || '';
      return ({
      platform: globalThis.qingPlatform.id,
      firebase: Boolean(globalThis.qingFirebase),
      gameText: document.body.textContent?.includes('大清帝國'),
      englishText: document.body.textContent?.includes('The Qing Empire'),
      visibleHan: /\p{Script=Han}/u.test(document.body.innerText),
      hanSnippets: [...document.body.innerText.split('\n').filter(line => /\p{Script=Han}/u.test(line)).slice(0, 8)],
      displaySamples: [globalThis.qingDisplay?.('歡迎登基！'), globalThis.qingDisplay?.('🏆 遊戲目標：【征服天下】，消滅所有敵對勢力！'), globalThis.qingDisplay?.('天命1年')],
      tutorialTranslationHasHan: /\p{Script=Han}/u.test(globalThis.qingDisplay?.(tutorialText) || ''),
      locale: globalThis.qingI18n?.locale,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      localSave: globalThis.qingPlatform.save.describeLimits()
    }); });
    if (result.platform !== 'crazygames' || result.firebase || !result.englishText || result.visibleHan || result.locale !== 'en' || result.overflow) {
      throw new Error(`CrazyGames ${viewport.width}px smoke failed: ${JSON.stringify(result)}`);
    }
    if (result.localSave.cloudSlots !== 5) throw new Error('CrazyGames five-slot contract missing');
    if (!await page.evaluate(() => window.__cgEvents.includes('loading-start') && window.__cgEvents.includes('loading-stop'))) throw new Error('CrazyGames loading lifecycle missing');
    const languageSwitch = await page.evaluate(() => {
      localStorage.setItem('qing_saveData', '{"languageSwitchSentinel":true}');
      globalThis.qingI18n.setPreference('zh-TW');
      const chinese = document.body.textContent?.includes('大清帝國');
      const saveAfterChinese = localStorage.getItem('qing_saveData');
      globalThis.qingI18n.setPreference('en');
      return {
        chinese,
        english: document.body.textContent?.includes('The Qing Empire'),
        persisted: localStorage.getItem('qing_language_v1') === 'en',
        saveUnchanged: saveAfterChinese === '{"languageSwitchSentinel":true}' && localStorage.getItem('qing_saveData') === saveAfterChinese
      };
    });
    if (!Object.values(languageSwitch).every(Boolean)) throw new Error(`CrazyGames language switch failed: ${JSON.stringify(languageSwitch)}`);
    const safeArea = await page.evaluate(() => {
      document.documentElement.style.setProperty('--safe-area-inset-top', '12px');
      return getComputedStyle(document.body).paddingTop;
    });
    if (safeArea !== '12px') throw new Error(`CrazyGames safe-area variable was not applied: ${safeArea}`);
    if (viewport.width === 1365) {
      const settingsButton = page.getByRole('button').filter({ hasText: 'Settings' }).first();
      if (!await settingsButton.count()) throw new Error('CrazyGames English Settings entry is missing');
      await settingsButton.click();
      await page.getByRole('dialog', { name: 'Settings' }).waitFor();
      if (!await page.getByText('Language', { exact: true }).count()) throw new Error('CrazyGames language selector is missing');
      if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2)) throw new Error('English Settings caused horizontal overflow');
      await page.getByRole('button', { name: 'Close' }).click();
    }
    if (unexpectedOrigins.size) throw new Error(`CrazyGames startup requested unexpected external origins: ${[...unexpectedOrigins].join(', ')}`);
    if (!localMetrics) localMetrics = await page.evaluate(() => {
      const navigation = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      return { loadEventMs: Math.round(navigation?.duration || 0), resourceCount: resources.length,
        transferBytes: Math.round(resources.reduce((total, entry) => total + (entry.transferSize || 0), 0)) };
    });
    await context.close();
  }

  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await context.newPage();
  await page.route('https://sdk.crazygames.com/crazygames-sdk-v3.js', route => route.fulfill({
    status: 200, contentType: 'application/javascript', body: sdkFixture
  }));
  await page.route('https://daqingkingdom-api.dennischu0116.workers.dev/**', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: [], meta: {} })
  }));
  await page.setContent(`<iframe title="game" src="${origin}" style="width:100%;height:700px;border:0"></iframe>`);
  const frame = page.frames().find(candidate => candidate.url().startsWith(origin));
  if (!frame) throw new Error('CrazyGames iframe did not load');
  await frame.waitForFunction(() => globalThis.qingPlatform?.id === 'crazygames');
  await context.close();
  console.log(`CrazyGames dedicated build passed desktop, mobile and iframe browser smoke tests: ${JSON.stringify(localMetrics)} (local preview only).`);
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
