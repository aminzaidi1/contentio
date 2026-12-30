import { defineConfig, type Plugin } from 'vite';

/** Load the bundle as a plain deferred script, so the build also runs inside sandboxed frames that refuse module scripts. */
const classicScript: Plugin = {
  name: 'classic-script',
  enforce: 'post',
  transformIndexHtml: (html) => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"'),
};

export default defineConfig({
  base: './',
  plugins: [classicScript],
  build: {
    modulePreload: false,
    rollupOptions: {
      output: { format: 'iife', entryFileNames: 'app.js', assetFileNames: 'app.[ext]' },
    },
  },
});
