import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { fetchFrom } from './src/cms.js';

// In `npm run dev` / `npm run preview`, serve ./content.json by fetching Sanity from Node.
// On the live site that file is written by scripts/snapshot.mjs during the deploy; locally it
// didn't exist, so a browser that couldn't reach sanity.io (ad blocker, an address Sanity's CORS
// list doesn't allow such as 127.0.0.1) fell straight to "We couldn't load today's deals".
const localSnapshot = () => {
  const handler = async (req, res, next) => {
    if (!req.url.startsWith('/content.json')) return next();
    let data;
    for (const host of ['apicdn.sanity.io', 'api.sanity.io']) {
      try { data = await fetchFrom(host, 15000); break; } catch (err) { console.warn(`[content.json] ${err.message}`); }
    }
    if (!data) return next(); // preview: falls through to dist/content.json if it exists
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ at: Date.now(), data }));
  };
  return {
    name: 'mizudeals-local-snapshot',
    configureServer: (server) => { server.middlewares.use(handler); },
    configurePreviewServer: (server) => { server.middlewares.use(handler); },
  };
};

// Relative base so the build works on GitHub Pages (/<repo>/) and any static host.
export default defineConfig({
  base: './',
  server: { port: 5173 },
  plugins: [localSnapshot()],
  build: {
    // scripts/build-pages.mjs reads the manifest to link the store-page bundle from the
    // generated pages (stores/, categories/, about/…).
    manifest: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        'store-page': fileURLToPath(new URL('./src/store-page.js', import.meta.url)),
      },
    },
  },
});
