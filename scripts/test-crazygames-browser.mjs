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
user:{getUser:async()=>null,showAuthPrompt:async()=>null,getUserToken:async()=>'',addAuthListener:()=>{},removeAuthListener:()=>{}},
game:{gameplayStart:()=>window.__cgEvents.push('start'),gameplayStop:()=>window.__cgEvents.push('stop')},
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
  for (const viewport of [{ width: 1365, height: 768 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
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
    await page.waitForFunction(() => globalThis.qingPlatform?.id === 'crazygames');
    const result = await page.evaluate(() => ({
      platform: globalThis.qingPlatform.id,
      firebase: Boolean(globalThis.qingFirebase),
      gameText: document.body.textContent?.includes('大清帝國'),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      localSave: globalThis.qingPlatform.save.describeLimits()
    }));
    if (result.platform !== 'crazygames' || result.firebase || !result.gameText || result.overflow) {
      throw new Error(`CrazyGames ${viewport.width}px smoke failed: ${JSON.stringify(result)}`);
    }
    if (result.localSave.cloudSlots !== 5) throw new Error('CrazyGames five-slot contract missing');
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
