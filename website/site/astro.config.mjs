// Margin's website: static pages. SITE_URL says where it stands when that isn't margin.style; canonical links, the sitemap and the share picture use it.
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: process.env.SITE_URL || 'https://margin.style',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'always' },
  vite: { server: { fs: { allow: ['../..'] } }, build: { assetsInlineLimit: 0 } }, // (the themes' names and pictures are the app's own, above this folder)
});
