import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    define: {
      global: 'globalThis',
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Redirect mobile-rn env config to current origin during web preview so
      // API calls and card assets load directly from this applet's Express server.
      {
        name: 'rn-preview-env-redirect',
        enforce: 'pre',
        resolveId(source: string, importer?: string) {
          if (
            importer &&
            importer.replace(/\\/g, '/').includes('/mobile-rn/') &&
            source.endsWith('/config/env')
          ) {
            return path.resolve(__dirname, 'src/rnPreviewEnv.ts');
          }
          return null;
        },
      },
    ],
    resolve: {
      // Single React copy across the root app + mobile-rn (react-native-web) tree.
      // Without this Vite picks mobile-rn/node_modules/react for RN files while the
      // renderer uses the root React — hooks then crash with a null dispatcher.
      dedupe: ['react', 'react-dom', 'react-native-web'],
      alias: {
        '@': path.resolve(__dirname, '.'),
        'react-native': 'react-native-web',
      },
      extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
