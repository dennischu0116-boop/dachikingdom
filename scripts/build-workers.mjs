import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = path.join(root, 'workers', '.dist');
await fs.mkdir(outputDirectory, { recursive: true });
await build({
  entryPoints: [path.join(root, 'workers', 'src', 'index.ts')],
  outfile: path.join(outputDirectory, 'index.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  sourcemap: true,
  logLevel: 'warning'
});
console.log('Workers local bundle created (no remote deployment).');
