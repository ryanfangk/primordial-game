import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// GitHub Pages serves the site from /primordial-game/, so the build and `vite preview` of it use
// that path; the dev server stays at /. asset-viewer.html is a second page for looking at models.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/primordial-game/' : '/',
  build: { rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), viewer: resolve(import.meta.dirname, 'asset-viewer.html') } } },
}));
