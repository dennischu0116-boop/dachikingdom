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
user:{systemInfo:{locale:'zh-TW',applicationType:'browser'},getUser:async()=>null,showAuthPrompt:async()=>null,getUserToken:async()=>'',addAuthListener:()=>{},removeAuthListener:()=>{}},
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
    try { await page.getByTestId('start-game').waitFor({ timeout: 10000 }); }
    catch (error) { throw new Error(`CrazyGames game screen missing: ${JSON.stringify({ errors: pageErrors, body: (await page.locator('body').innerHTML()).slice(0, 1500) })}`); }
    const result = await page.evaluate(() => {
      const tutorialText = document.querySelector('.whitespace-pre-line')?.textContent || '';
      return ({
      platform: globalThis.qingPlatform.id,
      firebase: Boolean(globalThis.qingFirebase),
      gameText: document.body.textContent?.includes('大清帝國'),
      englishText: document.body.textContent?.includes('The Qing Empire'),
      visibleHan: /\p{Script=Han}/u.test(document.body.innerText),
      renderedText: document.body.innerText.slice(0, 900),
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
      const chinesePersisted = localStorage.getItem('qing_language_v1') === 'zh-TW';
      const saveAfterChinese = localStorage.getItem('qing_saveData');
      globalThis.qingI18n.setPreference('auto');
      const automaticUsesSdkLocale = globalThis.qingI18n.locale === 'zh-TW' && document.body.textContent?.includes('大清帝國');
      globalThis.qingI18n.setPreference('en');
      return {
        chinese,
        chinesePersisted,
        automaticUsesSdkLocale,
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
      const settingsButton = page.getByTestId('start-settings');
      await settingsButton.click();
      await page.waitForTimeout(200);
      if (!await page.locator('[role="dialog"]').count()) throw new Error(`CrazyGames Settings did not open: ${JSON.stringify({errors:pageErrors,button:await settingsButton.textContent()})}`);
      await page.getByRole('dialog').filter({ hasText: 'Language' }).waitFor();
      if (!await page.getByText('Language', { exact: true }).count()) throw new Error('CrazyGames language selector is missing');
      if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2)) throw new Error('English Settings caused horizontal overflow');
      await page.getByRole('button', { name: 'Close' }).click();

      await page.getByTestId('start-game').click();
      const skipOpening = page.getByRole('button', { name: 'Skip Animations' });
      await skipOpening.waitFor();
      await skipOpening.click();
      const quickTutorial = page.locator('[data-cg-quick-tutorial]');
      await quickTutorial.waitFor();
      if ((await quickTutorial.getAttribute('data-cg-quick-tutorial')) !== 'resources') throw new Error('Quick Start did not begin at resources');
      if (!String(await page.locator('[data-cg-tutorial-target="resources"]').getAttribute('class')).includes('ring-4')) throw new Error('Quick Start did not highlight resources');
      await page.getByRole('button', { name: 'Next' }).click();
      if ((await quickTutorial.getAttribute('data-cg-quick-tutorial')) !== 'court') throw new Error('Quick Start did not advance to Court Affairs');
      if (!String(await page.locator('[data-cg-tutorial-target="court"]').getAttribute('class')).includes('ring-4')) throw new Error('Quick Start did not highlight Court Affairs');
      await page.getByRole('button', { name: 'Next' }).click();
      if ((await quickTutorial.getAttribute('data-cg-quick-tutorial')) !== 'end-year') throw new Error('Quick Start did not advance to End Year');
      if (!String(await page.locator('[data-cg-tutorial-target="end-year"]').getAttribute('class')).includes('ring-4')) throw new Error('Quick Start did not highlight End Year');
      await page.getByRole('button', { name: 'Start Ruling' }).click();
      if (await quickTutorial.count()) throw new Error('Quick Start did not close after completion');
      if ((await page.evaluate(() => localStorage.getItem('qing_crazygames_quick_tutorial_v1'))) !== 'complete') throw new Error('Quick Start completion was not persisted');

      await page.getByTestId('game-settings').click();
      await page.getByRole('button', { name: 'Replay Quick Start' }).click();
      await quickTutorial.waitFor();
      await page.getByRole('button', { name: 'Skip Tutorial' }).click();
      if (await quickTutorial.count()) throw new Error('Quick Start skip did not close the guide');
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForFunction(() => globalThis.qingPlatform?.id === 'crazygames');
      if (await quickTutorial.count()) throw new Error('Completed Quick Start reappeared after reload');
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
