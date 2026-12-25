import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from '@babel/core';
import { generateSharedRulesFragment } from './shared-rules-generator.mjs';
import { generateI18nFragment } from './i18n-runtime-generator.mjs';
import i18nDisplayPlugin from './i18n-babel-plugin.mjs';
import { generateGameVersionFragment } from './game-version.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..');
const outputDir = path.join(root, 'src', 'generated');
generateSharedRulesFragment();
generateI18nFragment();
generateGameVersionFragment();
const fragments = [
  'ClientSharedRules',
  'ClientI18n',
  'ClientVersion',
  'ClientCore',
  'ClientPolicies',
  'ClientForeignNations',
  'ClientExpedition',
  'ClientContent',
  'ClientExpeditionC',
  'ClientDynastyLeaderboard',
  'ClientPlatform',
  'ClientShell',
  'ClientRules',
  'ClientCourt',
  'ImageBeta',
  'ClientCityImages',
  'ClientPreferences',
  'ClientRewardAds',
  'ClientCinematics',
  'AppState',
  'AppModals',
  'AppGovernment',
  'AppRoyal',
  'AppExpedition',
  'AppWarAndMain'
];

const prelude = `// @ts-nocheck
/* 此檔由 scripts/generate-game.mjs 產生，請編輯根目錄的遊戲片段。 */
import React from 'react';
import * as ReactDOM from 'react-dom/client';
import '../base.css';
import './game.css';
import { installFirebaseBridge } from '../firebase/bridge';
import { installGlobalApiBridge } from '../global-api/client';

globalThis.QING_IMAGE_BETA_ASSET_BASE = '/assets/characters/';
globalThis.QING_AUDIO_ASSET_BASE = '/assets/audio/';
globalThis.QING_CINEMATIC_ASSET_BASE = '/assets/cinematics/';
globalThis.QING_CITY_ASSET_BASE = '/assets/cities/';
globalThis.QING_FOREIGN_ASSET_BASE = '/assets/foreign/';
globalThis.QING_ITEM_ASSET_BASE = '/assets/items/';
globalThis.QING_PLATFORM_KIND = 'web';
installFirebaseBridge();
installGlobalApiBridge();
`;

const crazyGamesPrelude = `// @ts-nocheck
/* 此檔由 scripts/generate-game.mjs 產生，請編輯根目錄的遊戲片段。 */
import React from 'react';
import * as ReactDOM from 'react-dom/client';
import '../base.css';
import './crazygames-game.css';

globalThis.QING_IMAGE_BETA_ASSET_BASE = './assets/characters/';
globalThis.QING_AUDIO_ASSET_BASE = './assets/audio/';
globalThis.QING_CINEMATIC_ASSET_BASE = './assets/cinematics/';
globalThis.QING_CITY_ASSET_BASE = './assets/cities/';
globalThis.QING_FOREIGN_ASSET_BASE = './assets/foreign/';
globalThis.QING_ITEM_ASSET_BASE = './assets/items/';
globalThis.QING_PLATFORM_KIND = 'crazygames';
const qingRewardAdsEnabled = false;
const qingRewardTestMode = false;
const qingEmptyReward = Object.freeze({unlocked:false,busy:false,notice:'',confirming:false,testMode:false,
  start:async()=>{},open:()=>{},cancel:()=>{},reset:()=>{}});
const useQingReward = () => qingEmptyReward;
const useQingRewardTest = () => qingEmptyReward;
const useQingDisplayAdsAllowed = () => false;
const useQingDisplayAdEpoch = () => 0;
const QingDisplayAd = () => null;
const QingRewardPanel = () => null;
const QingRewardConsent = () => null;
`;

const fragmentSource = name => {
  const filename = path.join(root, `${name}.html`);
  if (!fs.existsSync(filename)) throw new Error(`缺少遊戲片段：${name}.html`);
  return `\n/* ===== ${name}.html ===== */\n${fs.readFileSync(filename, 'utf8')}\n`;
};
const source = fragments.map(fragmentSource).join('');
const translateDisplayLayer = value => transformSync(value, {
  plugins: [i18nDisplayPlugin],
  parserOpts: { plugins: ['jsx', 'typescript'] },
  generatorOpts: { retainLines: true },
  babelrc: false, configFile: false, sourceType: 'module'
}).code;

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, 'Game.tsx'), translateDisplayLayer(prelude + source));
const crazyGamesSource = fragments.filter(name => name !== 'ClientRewardAds').map(fragmentSource).join('').replace(
  /\/\* QING_GAS_TRANSPORT_START:[\s\S]*?\/\* QING_GAS_TRANSPORT_END \*\//,
  `const qingGasMethodNames=new Set();\nconst qingGasTransport=async()=>{throw new Error('CrazyGames 產物未包含 GAS transport。');};`
);
if (crazyGamesSource.includes('google.script.run')) throw new Error('CrazyGames source still contains GAS transport');
fs.writeFileSync(path.join(outputDir, 'CrazyGamesGame.tsx'), translateDisplayLayer(crazyGamesPrelude + crazyGamesSource));
fs.copyFileSync(path.join(root, 'Styles.html'), path.join(outputDir, 'game.css'));
const crazyGamesCss = fs.readFileSync(path.join(root, 'Styles.html'), 'utf8').replaceAll(
  'url("https://www.transparenttextures.com/patterns/cream-paper.png")',
  'radial-gradient(circle at 25% 25%, rgba(120,53,15,.045) 0 1px, transparent 1.5px)'
);
fs.writeFileSync(path.join(outputDir, 'crazygames-game.css'), crazyGamesCss);
console.log(`Generated ${fragments.length} React fragments for Web and CrazyGames.`);

