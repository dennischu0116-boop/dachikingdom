import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.join(projectRoot, 'spa'),
  envDir: projectRoot,
  plugins: [react()],
  publicDir: path.join(projectRoot, '.spa-public'),
  build: {
    outDir: path.join(projectRoot, 'dist'),
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: true,
    chunkSizeWarningLimit: 2500
  }
});

