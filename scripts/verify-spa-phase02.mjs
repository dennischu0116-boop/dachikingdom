import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const packageJson = JSON.parse(read('package.json'));
const gameVersion = `v${packageJson.version}`;
const clientVersion = read('ClientVersion.html').match(/const APP_VERSION\s*=\s*["']([^"']+)["']/)?.[1];
const appState = read('AppState.html');
const clientShell = read('ClientShell.html');
const clientPlatform = read('ClientPlatform.html');
const bridge = read('src/firebase/bridge.ts');
const envDefault = read('.env.example');
const envTest = read('.env.test.example');
const firebaseJson = JSON.parse(read('firebase.json'));
const browserTest = read('scripts/test-spa-browser.mjs');

assert(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(packageJson.version),
  'package.json version must be valid semver');
assert(clientVersion === gameVersion,
  `SPA game version ${clientVersion || '(missing)'} does not match package ${gameVersion}`);
assert(packageJson.scripts['verify:production'], 'existing GAS verification command was removed');
assert(packageJson.scripts['build:gas-production'], 'existing GAS production build command was removed');
assert(packageJson.scripts['verify:spa'] && packageJson.scripts['verify:all'], 'SPA verification commands are missing');
assert(!Object.keys(packageJson.scripts).some(name => name.startsWith('deploy:')),
  'phase 02 must not add a deployment command');

for (const method of ['getGoogleAuthUrl', 'consumeCloudLoginHandoff', 'listCloudSaves', 'saveCloudGame',
  'getAnnouncements', 'saveAnnouncement']) {
  assert(clientPlatform.includes(method), `GAS cloud interface was not preserved: ${method}`);
}
assert(appState.includes('globalThis.qingPlatform?.auth'),
  'Google login UI is not connected to the platform Auth interface');
assert(clientPlatform.includes('login:(...args)=>directLogin?directLogin(...args):adapter.requestLegacy(\'getGoogleAuthUrl\''),
  'GAS Google OAuth fallback was removed from the platform adapter');
assert(clientPlatform.includes("directLogin:(...args)=>globalThis.qingFirebase?.loginWithGoogle?.(...args)"),
  'Web Auth adapter is not connected to Firebase loginWithGoogle');
assert(clientShell.includes('globalThis.qingPlatform?.requestLegacy'),
  'qingCloudGas compatibility layer no longer delegates to the shared platform contract');
for (const gameFile of ['ClientShell.html', 'AppState.html', 'AppModals.html']) {
  assert(!read(gameFile).includes('google.script.run'),
    `game core still calls google.script.run directly: ${gameFile}`);
}
assert(!/qingCloudGas\s*\(/.test(appState),
  'AppState still bypasses the shared platform services through qingCloudGas');

assert(bridge.includes("VITE_FIREBASE_ENVIRONMENT || 'disabled'"), 'Firebase must default to disabled');
assert(bridge.includes('firebaseConfig.projectId === expectedTestProjectId'),
  'test Firebase Project ID confirmation guard is missing');
assert(bridge.includes('recognizableTestProject') && bridge.includes('firebaseConfig.projectId !== productionProjectId'),
  'test Firebase naming or production Project ID guard is missing');
assert(bridge.includes("firebaseEnvironment === 'production' && import.meta.env.DEV"),
  'local production Firebase guard is missing');
assert(bridge.includes('connectAuthEmulator') && bridge.includes('connectFirestoreEmulator'),
  'Firebase emulator integration is missing');
assert(envDefault.includes('VITE_FIREBASE_ENVIRONMENT=disabled'), 'default environment must be offline');
assert(envTest.includes('VITE_FIREBASE_EXPECTED_TEST_PROJECT_ID=demo-dachikingdom-spa'),
  'isolated test project confirmation example is missing');
assert(firebaseJson.emulators?.auth?.port === 19099 && firebaseJson.emulators?.firestore?.port === 18080,
  'Firebase Auth or Firestore emulator is not isolated');
assert(browserTest.includes("VITE_FIREBASE_PROJECT_ID: projectId") &&
  browserTest.includes("VITE_FIREBASE_USE_EMULATORS: 'true'") &&
  browserTest.includes('env: emulatorViteEnv'),
  'Emulator browser test must override .env.test.local and stay on the demo project');
assert(!firebaseJson.hosting, 'phase 02 must not configure a Firebase Hosting deployment target');

assert(/const QING_SAVE_KEY\s*=\s*'qing_saveData'/.test(clientShell), 'local save key changed');
assert(appState.includes('handleExportSave') && appState.includes('processImport'),
  'save import/export handlers are missing');
assert(appState.includes('normalizeRoyalState') && appState.includes('version:2'),
  'legacy save normalization or save schema version is missing');
const characterManifest = JSON.parse(read('assets/characters/manifest.json'));
assert(/^v\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(characterManifest.version) &&
  characterManifest.status === 'PRODUCTION',
  'SPA character assets must have a valid production asset version');

const codecStart = clientShell.indexOf('      const decodeSaveText =');
const codecEnd = clientShell.indexOf('      // 自動存檔：', codecStart);
assert(codecStart >= 0 && codecEnd > codecStart, 'save import/export codec cannot be located');
const codecContext = { TextEncoder, TextDecoder, btoa, atob };
vm.createContext(codecContext);
vm.runInContext(`${clientShell.slice(codecStart, codecEnd)}\n` +
  'globalThis.__saveCodec={encodeSaveText,decodeSaveText};', codecContext);
const sampleSave = { version: 2, savedAt: 1734250000000,
  gameState: { gameId: 'run_phase02', dynastyId: 'dynasty_phase02', playerName: '測試皇帝',
    ministers: [], provinces: [] }, logs: ['離線存檔相容測試'] };
const encodedSave = codecContext.__saveCodec.encodeSaveText(sampleSave);
assert(JSON.stringify(codecContext.__saveCodec.decodeSaveText(encodedSave)) === JSON.stringify(sampleSave),
  'Base64 save export/import round trip failed');
assert(JSON.stringify(codecContext.__saveCodec.decodeSaveText(JSON.stringify(sampleSave))) === JSON.stringify(sampleSave),
  'JSON save import compatibility failed');
const urlSafeSave = encodedSave.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
assert(JSON.stringify(codecContext.__saveCodec.decodeSaveText(`qing-save:${urlSafeSave}`)) === JSON.stringify(sampleSave),
  'legacy URL-safe save import compatibility failed');

for (const manifest of ['assets/characters/manifest.json', 'assets/audio/manifest.json',
  'assets/cities/manifest.json']) {
  assert(fs.existsSync(path.join(root, manifest)), `missing source asset manifest: ${manifest}`);
}

console.log('Verified phase 02 login wiring, Firebase isolation, GAS fallback, local saves, and game baseline.');
