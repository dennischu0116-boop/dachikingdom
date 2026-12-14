import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const result = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' });
if (result.status !== 0) throw new Error(result.stderr || 'Unable to list tracked files');

const files = result.stdout.split('\0').filter(file => file && fs.existsSync(file));
const insensitivePaths = new Map();
const collisions = [];
for (const file of files) {
  const key = file.normalize('NFC').toLocaleLowerCase('en-US');
  const existing = insensitivePaths.get(key);
  if (existing && existing !== file) collisions.push([existing, file]);
  else insensitivePaths.set(key, file);
}

if (collisions.length) {
  throw new Error(`Case-insensitive path collisions:\n${collisions.map(pair => `- ${pair.join(' <> ')}`).join('\n')}`);
}

console.log(`Verified ${files.length} project paths: no case-insensitive collisions.`);
