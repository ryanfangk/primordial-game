import { defineConfig } from 'vite';

// GitHub Pages serves the site from /primordial-game/, so the build and `vite preview` of it use
// that path; the dev server stays at /.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/primordial-game/' : '/',
}));
