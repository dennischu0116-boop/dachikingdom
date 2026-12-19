import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, '.env.production.local');
assert.ok(fs.existsSync(file), '.env.production.local 尚未建立；請從 .env.production.example 複製並只在本機填值');

const values = Object.fromEntries(fs.readFileSync(file, 'utf8').split(/\r?\n/)
  .map(line => line.trim()).filter(line => line && !line.startsWith('#'))
  .map(line => { const split = line.indexOf('='); return [line.slice(0, split), line.slice(split + 1)]; }));
const required = ['VITE_FIREBASE_API_KEY','VITE_FIREBASE_AUTH_DOMAIN','VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET','VITE_FIREBASE_MESSAGING_SENDER_ID','VITE_FIREBASE_APP_ID','VITE_GLOBAL_API_BASE_URL'];

assert.equal(values.VITE_FIREBASE_ENVIRONMENT, 'production');
assert.equal(values.VITE_FIREBASE_PRODUCTION_PROJECT_ID, 'daqingkingdom-spa');
assert.equal(values.VITE_FIREBASE_PROJECT_ID, 'daqingkingdom-spa');
assert.equal(values.VITE_FIREBASE_USE_EMULATORS, 'false');
for (const key of required) {
  assert.ok(values[key], `${key} 尚未設定`);
  assert.doesNotMatch(values[key], /REPLACE_|\.invalid/i, `${key} 仍是占位符`);
}
const api = new URL(values.VITE_GLOBAL_API_BASE_URL);
assert.equal(api.protocol, 'https:');
assert.equal(api.pathname, '/');
assert.equal(api.search, '');
assert.equal(api.hash, '');
assert.ok(!/test|demo/i.test(values.VITE_FIREBASE_PROJECT_ID), '正式 Firebase 不可使用 test/demo project');

console.log('Phase 07 production env passed: required values are present, production project is isolated, emulators are disabled, and API origin is HTTPS.');
