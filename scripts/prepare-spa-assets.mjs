import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(root, 'assets');
const publicRoot = path.join(root, '.spa-public');
const targetRoot = path.join(publicRoot, 'assets');
const runtimeAssetGroups = ['audio', 'characters', 'cinematics', 'cities', 'foreign', 'items'];

if (!fs.existsSync(sourceRoot)) throw new Error('找不到 GAS 正式版 assets/ 素材目錄。');
fs.rmSync(publicRoot, { recursive: true, force: true });
fs.mkdirSync(targetRoot, { recursive: true });

for (const group of runtimeAssetGroups) {
  const source = path.join(sourceRoot, group);
  if (!fs.existsSync(source)) throw new Error(`缺少 SPA 必要素材：assets/${group}`);
  fs.cpSync(source, path.join(targetRoot, group), {
    recursive: true,
    filter: item => !item.split(path.sep).includes('source')
  });
}

console.log(`Prepared ${runtimeAssetGroups.length} runtime asset groups from the GAS source tree.`);
