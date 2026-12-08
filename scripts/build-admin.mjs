// Builds the Mizu Deals dashboard (Sanity Studio) into dist/admin, so it is served at
// mizudeals.com/admin. Runs after build-pages.mjs. Hostinger builds mizudeals.com from
// main with `npm run build`, so this is how the dashboard gets there.
// A failure here never breaks the website build: it just leaves /admin out.
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO = join(ROOT, 'studio');
const OUT = join(ROOT, 'dist', 'admin');
const BASE = '/admin';

// The GitHub Pages copy lives under /mizudeals/, where /admin would not work; mizudeals.com is
// the real site, so only build the dashboard there (and locally).
if (process.env.GITHUB_ACTIONS === 'true') {
  console.log('[admin] Skipped on GitHub Actions (the dashboard is served from mizudeals.com/admin).');
  process.exit(0);
}

const run = (args, env = {}) => spawnSync('npm', args, {
  cwd: STUDIO, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env },
});

try {
  if (!existsSync(join(STUDIO, 'node_modules', 'sanity'))) {
    console.log('[admin] Installing the Studio’s packages…');
    const install = run(['ci', '--no-audit', '--no-fund']);
    if (install.status !== 0) throw new Error('npm ci failed in studio/');
  }
  // The Sanity CLI reads SANITY_STUDIO_BASEPATH itself (don't also set basePath in sanity.config.js,
  // or the path doubles to /admin/admin).
  const build = run(['exec', '--', 'sanity', 'build', OUT, '--yes'], { SANITY_STUDIO_BASEPATH: BASE });
  if (build.status !== 0) throw new Error('sanity build failed');

  // Apache / LiteSpeed (Hostinger): send every dashboard path to its index.html so links like
  // /admin/structure/store still work after a refresh, and keep the dashboard out of Google.
  writeFileSync(join(OUT, '.htaccess'), `RewriteEngine On
RewriteBase ${BASE}/
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . ${BASE}/index.html [L]

<IfModule mod_headers.c>
  Header set X-Robots-Tag "noindex, nofollow"
</IfModule>
`);
  console.log(`[admin] Dashboard built into dist${BASE}`);
} catch (err) {
  console.warn(`[admin] ${err.message}: the website is fine, but /admin was not updated.`);
}
