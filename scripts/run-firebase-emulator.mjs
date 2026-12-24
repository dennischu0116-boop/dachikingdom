import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const executable = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'firebase.cmd' : 'firebase');
const configHome = path.join(os.tmpdir(), 'daqingkingdom-firebase-cli-config');
fs.mkdirSync(configHome, { recursive: true });

const result = spawnSync(executable, [
  'emulators:exec', '--project', 'demo-dachikingdom-spa', '--only', 'auth,firestore',
  'npm run test:emulator:inside'
], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, CI: 'true', FIREBASE_CLI_DISABLE_UPDATE_CHECK: 'true', XDG_CONFIG_HOME: configHome }
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
