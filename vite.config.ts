import { copyFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const htmlEntry = fileURLToPath(new URL('./monotapmain.html', import.meta.url));

function namedEntry(nativeBuild: boolean): Plugin {
  return {
    name: 'monotap-named-entry',
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        if (['/', '/admin', '/admin/'].includes(request.url?.split('?')[0] ?? '')) request.url = `/monotapmain.html${request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : ''}`;
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, _response, next) => {
        if (['/', '/admin', '/admin/'].includes(request.url?.split('?')[0] ?? '')) request.url = `/monotapmain.html${request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : ''}`;
        next();
      });
    },
    writeBundle(outputOptions) {
      // Capacitor expects index.html inside the packaged native web directory.
      // The public website keeps monotapmain.html as its only HTML entry.
      if (nativeBuild && outputOptions.dir) {
        copyFileSync(resolve(outputOptions.dir, 'monotapmain.html'), resolve(outputOptions.dir, 'index.html'));
      }
    },
  };
}

// A clean checkout has no packaged APK. Advertise it only when it is in the build.
function availableDownloads(nativeBuild: boolean): Plugin {
  const apkPath = fileURLToPath(new URL('./public/downloads/monotap-android.apk', import.meta.url));
  const metadata = () => JSON.stringify({ android: !nativeBuild && existsSync(apkPath) && statSync(apkPath).isFile() });
  return {
    name: 'monotap-available-downloads',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?')[0] !== '/downloads.json') return next();
        response.setHeader('Content-Type', 'application/json');
        response.setHeader('Cache-Control', 'no-cache');
        response.end(metadata());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'downloads.json', source: metadata() });
    },
    writeBundle(outputOptions) {
      // Vite copies public assets before writing the bundle. A native app must
      // not embed a previously built APK inside its own packaged web assets.
      if (nativeBuild && outputOptions.dir) {
        rmSync(resolve(outputOptions.dir, 'downloads/monotap-android.apk'), { force: true });
        rmSync(resolve(outputOptions.dir, 'videos'), { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), namedEntry(mode === 'native'), availableDownloads(mode === 'native'), VitePWA({
    registerType: 'prompt',
    includeAssets: ['icon.svg', 'icons/*.png'],
    manifest: {
      name: 'Monotap — Your trusted contact, one tap away',
      short_name: 'Monotap',
      description: 'A student emergency contact app with school accounts and two call accesses every 24 hours.',
      start_url: '/monotapmain.html#/app',
      scope: '/',
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#b62324',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      globIgnores: ['**/videos/**'],
      clientsClaim: true,
      navigateFallback: '/monotapmain.html',
      navigateFallbackAllowlist: [/^\/(?:monotapmain(?:\.html)?)?(?:\?.*)?$/],
      cleanupOutdatedCaches: true
    }
  })],
  build: { rollupOptions: { input: htmlEntry } },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true }
}));
