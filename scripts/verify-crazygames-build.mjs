import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist-crazygames');
const files = [];
const visit = directory => {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) visit(absolute);
    else files.push(absolute);
  }
};
visit(output);

const totalBytes = files.reduce((total, filename) => total + fs.statSync(filename).size, 0);
const index = fs.readFileSync(path.join(output, 'index.html'), 'utf8');
const scripts = files.filter(filename => /\.(?:js|mjs)$/.test(filename)).map(filename => fs.readFileSync(filename, 'utf8')).join('\n');
const styles = files.filter(filename => filename.endsWith('.css')).map(filename => fs.readFileSync(filename, 'utf8')).join('\n');
const initialBytes = files.filter(filename => /\/assets\/[^/]+\.(?:js|css)$/.test(filename.replaceAll('\\', '/')))
  .reduce((total, filename) => total + fs.statSync(filename).size, 0);
const fail = message => { throw new Error(message); };
const gameVersion = `v${JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version}`;
if (!scripts.includes(gameVersion)) fail(`CrazyGames bundle must display ${gameVersion}`);

if (!index.includes('https://sdk.crazygames.com/crazygames-sdk-v3.js')) fail('CrazyGames SDK v3 script is missing');
if (!index.includes('<html lang="en">') || !index.includes('<title>The Qing Empire</title>')) fail('CrazyGames English bootstrap is missing');
if (!index.includes('--safe-area-inset-top')) fail('CrazyGames App safe-area variables are missing');
if (index.includes('firebase') || scripts.includes('installFirebaseBridge') || scripts.includes('firebaseapp.com')) fail('CrazyGames build includes Firebase bootstrap');
if (scripts.includes('google.script.run') || scripts.includes("fetch('/api/game'")) fail('CrazyGames build includes GAS/Pages transport');
if (index.includes('googlesyndication.com') || scripts.includes('adsbygoogle')) fail('CrazyGames build includes AdSense');
if (scripts.includes('使用 Google 帳號登入')) fail('CrazyGames build exposes the Firebase/Google login entry');
if (styles.includes('transparenttextures.com')) fail('CrazyGames build includes an unnecessary external texture dependency');
if (!scripts.includes('rankVerification') || !scripts.includes('CrazyGames')) fail('CrazyGames platform adapter is missing');
if (!scripts.includes('systemInfo') || !scripts.includes('muteAudio') || !scripts.includes('addSettingsChangeListener')) fail('CrazyGames locale or platform audio integration is missing');
if (!scripts.includes('qing_language_v1') || !scripts.includes('The Qing Empire')) fail('CrazyGames bilingual runtime is missing');
if (files.length > 1500) fail(`CrazyGames output has ${files.length} files (limit 1500)`);
if (totalBytes > 250 * 1024 * 1024) fail(`CrazyGames output is ${(totalBytes / 1024 / 1024).toFixed(2)} MB (limit 250 MB)`);
if (initialBytes > 50 * 1024 * 1024) fail(`Initial JS/CSS is ${(initialBytes / 1024 / 1024).toFixed(2)} MB (limit 50 MB)`);
if (/src=["']\/(?!\/)|href=["']\/(?!\/)/.test(index)) fail('CrazyGames HTML contains root-absolute assets');

console.log(JSON.stringify({ files: files.length, totalMiB: +(totalBytes / 1024 / 1024).toFixed(2),
  initialJsCssMiB: +(initialBytes / 1024 / 1024).toFixed(2), sdk: 'v3', firebaseBootstrap: false, gasTransport: false }, null, 2));
