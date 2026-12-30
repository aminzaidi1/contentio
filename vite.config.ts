import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Load the bundle as a plain deferred script, so the build also runs inside sandboxed frames that refuse module scripts. */
const classicScript: Plugin = {
  name: 'classic-script',
  enforce: 'post',
  transformIndexHtml: (html) => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"'),
};

export default defineConfig({
  base: './',
  plugins: [classicScript],
  test: { include: ['tests/**/*.test.ts'] },
  build: {
    modulePreload: false,
    // The font goes inside the bundle, so the page never asks another site for anything.
    assetsInlineLimit: 100_000,
    rollupOptions: {
      output: { format: 'iife', entryFileNames: 'app.js', assetFileNames: 'app.[ext]' },
    },
  },
});
