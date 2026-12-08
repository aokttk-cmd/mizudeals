# Mizu Deals 水

A water-themed coupon & deals website with motion graphics: liquid wave canvas, split-text intro, scroll-driven scenes, 3D-tilt store cards, animated coupon filtering and a code-reveal modal.

**Stack:** [Vite](https://vite.dev) · [GSAP](https://gsap.com) (ScrollTrigger, Flip) · [Lenis](https://lenis.darkroom.engineering) smooth scroll · vanilla JS/CSS.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs to dist/
npm run preview  # serve the production build
```

## Project layout

| Path | What it is |
| --- | --- |
| `index.html` | Page structure and sections |
| `src/style.css` | Design tokens, layout, responsive rules |
| `src/main.js` | Rendering, GSAP animations, search, filters, modal |
| `src/waves.js` | Interactive hero wave + bubble canvas |
| `src/data.js` | Sample stores, coupons, guides, FAQ (fictional — swap for a real API/CMS) |

## Editing content (staff)

Coupons, stores, guides and FAQs are managed in **Mizu Deals Studio**: https://mizudeals.sanity.studio

- Sign in, edit, press **Publish** — the website shows the change within seconds (no redeploy).
- Coupons with an **Expires** date disappear from the site automatically after that time.
- Untick **Show in “Trending right now”** to hide a coupon without deleting it.
- Invite staff at https://www.sanity.io/manage/project/flsjgqi9 → **Members** (Editor role is enough).

How it works: `src/cms.js` fetches published content from Sanity's CDN (project `flsjgqi9`, dataset `production`, public read-only).
If Sanity can't be reached, the site falls back to the sample content in `src/data.js`.

### Store pages and affiliate links

`npm run build` also runs `scripts/build-pages.mjs`, which writes plain HTML pages that Google can rank:

| Page | What it is |
| --- | --- |
| `stores/<slug>/coupons/` | One page per store: offers, how-to, FAQ, expired offers, similar stores |
| `stores/` and `categories/<slug>/` | A–Z directory and one page per category |
| `go/<slug>/` | Click-out: sends shoppers through the store’s **Affiliate link** (not indexed) |
| `about/`, `how-we-verify/`, `affiliate-disclosure/` | Trust pages. Edit their text in `scripts/build-pages.mjs` so it matches how you really work |
| `sitemap.xml`, `robots.txt`, `site-data.json` | For Google, and the fallback copy used if Sanity is down during a deploy |

To earn from a store, fill its **Affiliate** tab in the Studio: the affiliate link from your network, and optionally the network’s **Sub-ID parameter** (Awin `clickref`, Impact `subId1`, CJ `sid`) so its reports show which page and offer each sale came from. The **Store page** tab holds the intro, about text, shipping, FAQs and the team member who checks the codes (add people under **Team member**).

Store pages are rebuilt by the scheduled deploy within about 10 minutes of a change in the Studio. To preview them locally: `npm run build` then `npm run preview`. Canonical links, the sitemap and robots.txt use `https://mizudeals.com` (the main address, also served from Hostinger). The repository variable `SITE_URL` can override it.

### Dashboard at mizudeals.com/admin

`npm run build` also builds the Studio into `dist/admin` (`scripts/build-admin.mjs`), so Hostinger serves the dashboard at **https://mizudeals.com/admin** after every push to `main`. Sign in with your own Sanity account (Google, GitHub or email); invite staff under **Members** in sanity.io/manage. Sign-in works because `https://mizudeals.com` and `https://www.mizudeals.com` are allowed origins (with credentials) in the Sanity project's CORS settings. It is skipped in GitHub Actions, and `/admin/` is blocked in robots.txt.

### Studio development

```bash
cd studio
npm install
npm run dev      # local Studio at http://localhost:3333
npm run deploy   # publish schema/Studio changes to mizudeals.sanity.studio
```

Schemas live in `studio/schemaTypes/`. On Windows PowerShell, use `npx.cmd` instead of `npx` if scripts are blocked.

## Deploy

Every push and pull request to `main` runs the build as a check (`.github/workflows/deploy.yml`).

Deploying to **GitHub Pages** is off by default because this repo is private (Pages on private repos needs a paid GitHub plan). To turn it on:
1. **Settings → Pages → Source** → **GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables** → add `DEPLOY_PAGES` = `true`.

Alternatively, import the repo into Vercel or Netlify (build command `npm run build`, output `dist`) — both support private repos for free.

## Accessibility

All motion is disabled or reduced when the visitor has `prefers-reduced-motion` turned on. Search supports `/` to focus and arrow keys to navigate results.
