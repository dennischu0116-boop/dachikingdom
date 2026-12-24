import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const readGameVersion = () => {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('package.json must contain a three-part game release version');
  }
  return `v${version}`;
};

export const generateGameVersionFragment = () => {
  const fragment = `      // Generated from package.json by scripts/game-version.mjs.\n      const APP_VERSION = ${JSON.stringify(readGameVersion())};\n`;
  const filename = path.join(root, 'ClientVersion.html');
  if (!fs.existsSync(filename) || fs.readFileSync(filename, 'utf8') !== fragment) {
    fs.writeFileSync(filename, fragment);
  }
  return fragment;
};
