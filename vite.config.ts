import { defineConfig } from 'vite';

// GitHub Pages serves the site from /primordial-game/; dev stays at /.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/primordial-game/' : '/',
}));
