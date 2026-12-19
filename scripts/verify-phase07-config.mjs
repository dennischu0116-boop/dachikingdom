import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const wrangler = read('workers/wrangler.toml');
const productionEnv = read('.env.production.example');
const firebaserc = JSON.parse(read('.firebaserc.example'));
const gitignore = read('.gitignore');
const worker = read('workers/src/index.ts');

assert.match(wrangler, /\[env\.production\][\s\S]*name = "daqingkingdom-api"/);
assert.match(wrangler, /database_name = "daqingkingdom-db"/);
assert.match(wrangler, /database_id = "REPLACE_WITH_CONFIRMED_D1_DATABASE_ID"/);
assert.match(wrangler, /ALLOWED_ORIGINS = "https:\/\/daqingkingdom\.pages\.dev"/);
assert.match(wrangler, /FIREBASE_PROJECT_IDS = "daqingkingdom-spa"/);
assert.match(wrangler, /\[env\.production\.vars\][\s\S]*RANKED_WRITES_ENABLED = "false"[\s\S]*MOCK_AUTH_ENABLED = "false"/);
assert.doesNotMatch(wrangler.match(/\[env\.production\][\s\S]*$/)?.[0] || '', /demo-dachikingdom|daqingkingdom-spa-test|FIREBASE_JWKS_JSON|MOCK_AUTH_SECRET/);
assert.match(productionEnv, /VITE_FIREBASE_ENVIRONMENT=production/);
assert.match(productionEnv, /VITE_FIREBASE_PRODUCTION_PROJECT_ID=daqingkingdom-spa/);
assert.match(productionEnv, /VITE_FIREBASE_PROJECT_ID=daqingkingdom-spa/);
assert.match(productionEnv, /VITE_FIREBASE_USE_EMULATORS=false/);
assert.match(productionEnv, /VITE_GLOBAL_API_BASE_URL=https:\/\/REPLACE_WITH_CONFIRMED_WORKERS_ORIGIN\.invalid/);
assert.equal(firebaserc.projects.production, 'daqingkingdom-spa');
assert.equal(firebaserc.projects.test, 'daqingkingdom-spa-test');
assert.match(gitignore, /^\.env\.\*\.local$/m);
assert.match(worker, /rankedWrites: false, rankedVerification: false/);

console.log('Phase 07 config passed: isolated production names, exact origin/project allowlists, disabled ranked writes, and ignored local secrets.');
