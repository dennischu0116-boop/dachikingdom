import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.join(projectRoot, 'crazygames'),
  envDir: projectRoot,
  base: './',
  plugins: [react()],
  publicDir: path.join(projectRoot, '.spa-public'),
  build: {
    outDir: path.join(projectRoot, 'dist-crazygames'),
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 2500
  }
});
