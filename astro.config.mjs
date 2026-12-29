import { defineConfig } from 'astro/config';
import { localCmsPlugin } from './scripts/dev-cms-plugin.mjs';

export default defineConfig({
  site: process.env.ASTRO_SITE || 'https://x3068503628-lang.github.io',
  base: process.env.ASTRO_BASE || '/',
  vite: {
    plugins: [localCmsPlugin()],
  },
  markdown: {
    shikiConfig: {
      themes: {
        light: 'min-light',
        dark: 'vitesse-dark',
      },
      wrap: true,
    },
  },
});
