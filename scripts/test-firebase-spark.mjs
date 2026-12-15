import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env.test.local');
const expectedProjectId = 'daqingkingdom-spa-test';

function readEnv(file) {
  return Object.fromEntries(fs.readFileSync(file, 'utf8').split(/\r?\n/)
    .filter(line => line && !line.startsWith('#'))
    .map(line => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator), line.slice(separator + 1)];
    }));
}

const env = readEnv(envPath);
if (env.VITE_FIREBASE_ENVIRONMENT !== 'test' ||
    env.VITE_FIREBASE_EXPECTED_TEST_PROJECT_ID !== expectedProjectId ||
    env.VITE_FIREBASE_PROJECT_ID !== expectedProjectId ||
    env.VITE_FIREBASE_USE_EMULATORS !== 'false') {
  throw new Error('Refusing real Firebase test: isolated Spark project guards do not match.');
}
const requiredConfig = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID'
];
if (requiredConfig.some(key => !env[key] || env[key].includes('REPLACE_WITH_'))) {
  throw new Error('Refusing real Firebase test: Web App Config is incomplete.');
}

const apiKey = env.VITE_FIREBASE_API_KEY;
const identityUrl = operation =>
  `https://identitytoolkit.googleapis.com/v1/accounts:${operation}?key=${encodeURIComponent(apiKey)}`;
const firestoreRunQueryUrl =
  `https://firestore.googleapis.com/v1/projects/${expectedProjectId}` +
  `/databases/(default)/documents:runQuery?key=${encodeURIComponent(apiKey)}`;
const requestJson = async (url, init) => {
  const args = ['--silent', '--show-error', '--write-out', '\n%{http_code}',
    '--request', init.method || 'GET'];
  for (const [name, value] of Object.entries(init.headers || {})) {
    args.push('--header', `${name}: ${value}`);
  }
  if (init.body !== undefined) args.push('--data-binary', init.body);
  args.push(url);
  const result = spawnSync('curl', args, { encoding: 'utf8', maxBuffer: 1024 * 1024 });
  if (result.status !== 0) throw new Error('Firebase REST transport failed through the configured proxy.');
  const split = result.stdout.lastIndexOf('\n');
  const status = Number(result.stdout.slice(split + 1));
  const body = JSON.parse(result.stdout.slice(0, split) || '{}');
  return { response: { ok: status >= 200 && status < 300, status }, body };
};

const signup = await requestJson(identityUrl('signUp'), {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ returnSecureToken: true })
});
if (!signup.response.ok) {
  const code = signup.body?.error?.message || `HTTP_${signup.response.status}`;
  throw new Error(`Anonymous Auth is unavailable: ${code}`);
}

const { idToken, localId: uid } = signup.body;
let saveDenied = false;
try {
  const documentUrl =
    `https://firestore.googleapis.com/v1/projects/${expectedProjectId}` +
    `/databases/(default)/documents/users/${encodeURIComponent(uid)}/saves/1` +
    '?currentDocument.exists=false';
  const save = await requestJson(documentUrl, {
    method: 'PATCH',
    headers: {
      authorization: `Bearer ${idToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      fields: {
        ownerUid: { stringValue: uid },
        slot: { integerValue: '1' },
        revision: { integerValue: '1' },
        slotIdentity: { stringValue: 'phase04-anonymous-test' },
        name: { stringValue: 'Phase04 Anonymous Test' }
      }
    })
  });
  saveDenied = save.response.status === 403 &&
    String(save.body?.error?.status || '').includes('PERMISSION_DENIED');
  if (!saveDenied) {
    throw new Error(`Anonymous cloud save was not denied as expected (HTTP ${save.response.status}).`);
  }
} finally {
  const removal = await requestJson(identityUrl('delete'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken })
  });
  if (!removal.response.ok) {
    throw new Error(`Could not remove fictional anonymous test user (HTTP ${removal.response.status}).`);
  }
}

console.log('Anonymous Auth enabled: fictional user created and removed.');
console.log('Firestore Rules enforced: anonymous cloud-save create denied.');

async function publicCollectionCount(collectionId, where) {
  const structuredQuery = {
    from: [{ collectionId }],
    limit: 20
  };
  if (where) structuredQuery.where = where;
  const result = await requestJson(firestoreRunQueryUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ structuredQuery })
  });
  if (!result.response.ok) {
    throw new Error(`Public ${collectionId} query failed (HTTP ${result.response.status}).`);
  }
  return Array.isArray(result.body) ? result.body.filter(item => item.document).length : 0;
}

const dynastyRecords = await publicCollectionCount('dynastyLeaderboards');
const publishedAnnouncements = await publicCollectionCount('announcements', {
  fieldFilter: {
    field: { fieldPath: 'status' },
    op: 'EQUAL',
    value: { stringValue: 'published' }
  }
});
console.log(`Public Firestore reads passed: dynasty leaderboard ${dynastyRecords}, published announcements ${publishedAnnouncements}.`);
