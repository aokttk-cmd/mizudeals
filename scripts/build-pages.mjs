// Writes the pages Google can rank, as plain HTML, after `vite build`:
//   stores/<slug>/coupons/   one page per store (the pages that earn)
//   stores/                  A–Z directory of every store
//   categories/<slug>/       one page per category
//   go/<slug>/               click-out redirect through the store's affiliate link
//   about/, how-we-verify/, affiliate-disclosure/
//   sitemap.xml, robots.txt, site-data.json
// Content comes from Sanity. If Sanity can't be reached it reuses the live site's
// site-data.json, so a deploy never drops the store pages.
// Writes `changed=true|false` to $GITHUB_OUTPUT so scheduled runs only redeploy on edits.
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchSiteData } from '../src/cms.js';
import * as sample from '../src/data.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
// The public address of the site, for canonical links and the sitemap. The default matters:
// mizudeals.com (Hostinger) builds its own copy without our environment variables.
// SITE_URL overrides it (e.g. for a staging copy).
const SITE_URL = (process.env.SITE_URL || 'https://mizudeals.com').replace(/\/+$/, '');
const SITE_PATH = new URL(SITE_URL).pathname.replace(/\/+$/, '');
const BRAND = 'Mizu Deals';
const out = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);

/* ---------------- Helpers ---------------- */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const safeColor = (c) => (/^#[0-9a-fA-F]{3,8}$/.test(c || '') ? c : '#2b8cff');
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-');
const initials = (name) => String(name).split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const paragraphs = (text) => String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
const lines = (text) => String(text || '').split('\n').map((l) => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean);
const json = (data) => JSON.stringify(data).replace(/</g, '\\u003c');
const BUILT = new Date();
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
const MONTH_YEAR = BUILT.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const isLive = (c) => (!c.expiresAt || Date.parse(c.expiresAt) > BUILT.getTime()) && (c.type !== 'code' || c.code);
const logoUrl = (s, size) => (s.logo ? `${s.logo}?w=${size}&h=${size}&fit=max&auto=format` : '');
const logoHtml = (s, cls, size = 160) => `<div class="${cls}" style="--c:${safeColor(s.color)}">${s.logo
  ? `<img src="${esc(logoUrl(s, size))}" alt="${esc(s.name)} logo" loading="lazy" />` : esc(initials(s.name))}</div>`;

/** "20%" / "$30" / "Free" + caption, read from the offer title, for the badge. */
function badge(c) {
  const t = c.title || '';
  const pct = t.match(/(\d{1,2})\s*%/);
  if (pct) return [`${pct[1]}%`, 'off'];
  const money = t.match(/([$£€]|AED|SAR)\s?(\d[\d,]*)/i);
  if (money) return [`${money[1]}${money[2]}`, 'off'];
  if (/free (shipping|delivery)/i.test(t)) return ['Free', 'shipping'];
  if (/free/i.test(t)) return ['Free', 'gift'];
  return [c.type === 'code' ? 'Code' : 'Deal', c.type === 'code' ? 'promo' : 'sale'];
}

/** Short headline for titles: "Up to 30% Off", else the first offer's title. */
function bestOffer(live) {
  const pcts = live.map((c) => +((c.title || '').match(/(\d{1,2})\s*%/)?.[1] || 0));
  const max = Math.max(0, ...pcts);
  if (max) return `Up to ${max}% Off`;
  return live[0]?.title || '';
}

/* ---------------- Content ---------------- */
async function loadData() {
  for (const host of ['api.sanity.io', 'apicdn.sanity.io']) {
    try { return { data: await fetchSiteData(host, 20000), source: host }; } catch (err) { console.warn(`[pages] ${err.message}`); }
  }
  try {
    const r = await fetch(`${SITE_URL}/site-data.json?t=${Date.now()}`);
    if (r.ok) { const live = await r.json(); if (live?.data?.stores?.length) return { data: live.data, source: 'live site-data.json', live }; }
  } catch { /* first deploy */ }
  if (!process.env.CI) {
    console.warn('[pages] Sanity unreachable: using the sample stores (local preview only).');
    return {
      source: 'sample',
      data: {
        stores: sample.stores.map((s) => ({ ...s, featured: true })),
        coupons: sample.coupons.map((c, i) => ({ ...c, id: `sample-${i}` })),
        faqs: sample.faqs, authors: [],
      },
    };
  }
  throw new Error('No content: Sanity is unreachable and the live site has no site-data.json yet.');
}

const { data, source, live: liveFromFallback } = await loadData();
const stores = data.stores.map((s) => ({ ...s, color: safeColor(s.color) }));
const storeById = Object.fromEntries(stores.map((s) => [s.id, s]));
const coupons = data.coupons.filter((c) => storeById[c.store]);
for (const s of stores) {
  const mine = coupons.filter((c) => c.store === s.id);
  s.live = mine.filter(isLive);
  s.expired = mine.filter((c) => c.expiresAt && Date.parse(c.expiresAt) <= BUILT.getTime())
    .sort((a, b) => Date.parse(b.expiresAt) - Date.parse(a.expiresAt)).slice(0, 10);
  s.link = safeUrl(s.affiliateUrl) || safeUrl(s.website);
  const stamps = [s.updated, ...s.live.flatMap((c) => [c.verifiedAt, c.updated])].filter(Boolean).map((d) => Date.parse(d));
  s.lastUpdated = stamps.length ? new Date(Math.max(...stamps)) : BUILT;
}
const categories = [...new Set(stores.map((s) => s.cat).filter(Boolean))].sort();

/* ---------------- Shared page parts ---------------- */
const indexSrc = readFileSync(join(ROOT, 'index.html'), 'utf8');
const logoDefs = indexSrc.match(/<svg width="0"[\s\S]*?<\/svg>/)?.[0] || '';
const fontLinks = indexSrc.match(/<link rel="preconnect"[\s\S]*?rel="stylesheet" \/>/)?.[0] || '';
const manifest = JSON.parse(readFileSync(join(DIST, '.vite', 'manifest.json'), 'utf8'));
const entry = manifest['src/store-page.js'];
if (!entry) throw new Error('store-page bundle missing from the Vite manifest; run `vite build` first.');

const storePath = (id) => `stores/${id}/coupons/`;
const catPath = (cat) => `categories/${slugify(cat)}/`;
const goPath = (storeId, couponId, from) => `go/${storeId}/${couponId || from ? `?${[couponId && `c=${encodeURIComponent(couponId)}`, from && `from=${from}`].filter(Boolean).join('&')}` : ''}`;
const abs = (path) => `${SITE_URL}/${path}`;

function layout({ path, title, description, body, jsonld = [], robots }) {
  const root = '../'.repeat(path.split('/').filter(Boolean).length) || './';
  const r = (p) => `${root}${p}`;
  const ld = [{
    '@context': 'https://schema.org', '@type': 'Organization', name: BRAND, url: `${SITE_URL}/`,
    logo: `${SITE_URL}/favicon.svg`,
  }, ...jsonld];
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  ${robots ? `<meta name="robots" content="${robots}" />` : `<link rel="canonical" href="${esc(abs(path))}" />`}
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${BRAND}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(abs(path))}" />
  <link rel="icon" type="image/svg+xml" href="${r('favicon.svg')}" />
  ${fontLinks}
  ${[...(entry.css || [])].sort((a, b) => a.includes('store-page') - b.includes('store-page')).map((c) => `<link rel="stylesheet" href="${r(c)}" />`).join('\n  ')}
  <script type="module" src="${r(entry.file)}"></script>
  ${ld.map((d) => `<script type="application/ld+json">${json(d)}</script>`).join('\n  ')}
</head>
<body>
  ${logoDefs}
  <header class="nav">
    <a href="${r('')}" class="logo" aria-label="${BRAND} home">
      <svg class="logo__mark" viewBox="-32 0 284 166" aria-hidden="true">
        <g class="wing-l"><use href="#wing"/></g>
        <g class="wing-r"><use href="#wing" transform="translate(220,0) scale(-1,1)"/></g>
        <use href="#drop"/>
      </svg>
      <span class="logo__text"><b>Mizu</b><i>Deals</i></span>
    </a>
    <nav class="nav__links" aria-label="Main">
      <a href="${r('stores/')}">All stores</a>
      <a href="${r('#coupons')}">Trending</a>
      <a href="${r('#guides')}">Guides</a>
      <a href="${r('how-we-verify/')}">How we verify</a>
    </nav>
    <a href="${r('stores/')}" class="btn btn--small">Find a store</a>
    <button class="nav__burger" aria-label="Open menu" aria-expanded="false"><span></span><span></span></button>
  </header>
${body(r)}
  <footer class="footer footer--page">
    <svg class="footer__wave" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0,60 C240,120 480,0 720,60 C960,120 1200,0 1440,60 L1440,120 L0,120 Z" />
    </svg>
    <div class="footer__inner">
      <p class="footer__big">Never pay<br/><em>full price</em> again.</p>
      <ul class="footer__links">
        <li><a href="${r('')}">Home</a></li>
        <li><a href="${r('stores/')}">All stores</a></li>
        ${categories.slice(0, 6).map((c) => `<li><a href="${r(catPath(c))}">${esc(c)}</a></li>`).join('')}
        <li><a href="${r('about/')}">About us</a></li>
        <li><a href="${r('how-we-verify/')}">How we verify codes</a></li>
        <li><a href="${r('affiliate-disclosure/')}">Affiliate disclosure</a></li>
      </ul>
      <p class="footer__note">${BRAND} is free to use. When you shop through our links we may earn a commission from the store. It never changes your price. <a href="${r('affiliate-disclosure/')}">Learn more</a>.</p>
      <div class="footer__bottom">
        <span>© <span class="year">${BUILT.getUTCFullYear()}</span> ${BRAND}</span>
        <span>Savings that flow ✦ 水</span>
      </div>
    </div>
  </footer>
  <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" hidden>
    <div class="modal__backdrop" data-close></div>
    <div class="modal__card">
      <button class="modal__close" data-close aria-label="Close">×</button>
      <div class="modal__logo"></div>
      <h3 id="modal-title"></h3>
      <div class="modal__code"><span></span><button class="btn btn--small">Copy</button></div>
      <a class="modal__shop" target="_blank" rel="sponsored nofollow noopener" hidden></a>
      <p class="modal__hint">The store opened in a new tab. Paste the code at checkout there.</p>
    </div>
  </div>
  <div class="toast" role="status" aria-live="polite"></div>
</body>
</html>
`;
}

function couponCard(c, r, from, { showStore = false } = {}) {
  const s = storeById[c.store];
  const [big, small] = badge(c);
  const isCode = c.type === 'code';
  const meta = [
    c.used > 0 ? `Used ${Number(c.used).toLocaleString('en-US')} times` : '',
    c.expiresAt ? `Ends ${fmtDate(c.expiresAt)}` : 'No end date announced',
  ].filter(Boolean).join(' · ');
  return `
        <article class="sp-coupon" id="c-${esc(c.id)}" data-type="${isCode ? 'code' : 'deal'}"${c.expiresAt ? ` data-expires="${esc(c.expiresAt)}"` : ''} style="--c:${s.color}">
          <div class="sp-badge">${esc(big)}<small>${esc(small)}</small></div>
          <div>
            <div class="sp-tags">
              ${showStore ? `<a class="tag" href="${r(storePath(s.id))}">${esc(s.name)}</a>` : ''}
              <span class="tag${isCode ? ' tag--code' : ''}">${isCode ? 'Code' : 'Deal'}</span>
              ${c.exclusive ? '<span class="tag tag--ex">Exclusive</span>' : ''}
              ${c.verifiedAt ? `<span class="tag tag--ok">✓ Verified ${esc(fmtDate(c.verifiedAt))}</span>` : ''}
            </div>
            <h3>${esc(c.title)}</h3>
            <p class="sp-meta">${esc(meta)}</p>
            ${c.terms ? `<details><summary>Details</summary><p>${esc(c.terms)}</p></details>` : ''}
          </div>
          <a class="reveal-btn${isCode ? '' : ' reveal-btn--deal'}" href="${r(goPath(s.id, c.id, from))}" target="_blank" rel="sponsored nofollow noopener"
             data-reveal data-id="${esc(c.id)}" data-store="${esc(s.name)}" data-title="${esc(c.title)}" data-color="${s.color}" data-initials="${esc(initials(s.name))}"${isCode ? ` data-code="${esc(c.code)}"` : ''}>
            ${isCode ? `<span class="reveal-btn__code">${esc(String(c.code).slice(-3))}</span>` : ''}
            <span class="reveal-btn__face">${isCode ? 'GET CODE' : 'GET DEAL'}</span>
          </a>
        </article>`;
}

const miniStore = (s, r) => `<li><a href="${r(storePath(s.id))}">${logoHtml(s, 'mini-logo', 72)}<span>${esc(s.name)}</span><small>${plural(s.live.length, 'offer')}</small></a></li>`;
const crumbs = (r, items) => `<ol class="crumbs">${items.map(([name, p]) => `<li>${p != null ? `<a href="${r(p)}">${esc(name)}</a>` : `<span aria-current="page">${esc(name)}</span>`}</li>`).join('')}</ol>`;
const crumbLd = (items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(p != null ? { item: abs(p) } : {}) })),
});
const faqLd = (faqs) => ({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});

/* ---------------- Store pages ---------------- */
function storePage(s) {
  const path = storePath(s.id);
  const live = s.live;
  const codes = live.filter((c) => c.type === 'code').length;
  const deals = live.length - codes;
  const best = bestOffer(live);
  const updated = fmtDate(s.lastUpdated);
  const title = s.seoTitle || `${s.name} Promo Codes${best ? `: ${best}` : ''} – ${MONTH_YEAR}`;
  const description = s.metaDescription || (live.length
    ? `${plural(live.length, 'verified offer')} for ${s.name} this ${MONTH_YEAR.split(' ')[0]}${best ? `, including ${best.charAt(0).toLowerCase()}${best.slice(1)}` : ''}. Copy a ${s.name} promo code and save at checkout. Updated ${updated}.`
    : `The latest ${s.name} promo codes, coupons and deals, checked by the ${BRAND} team. Updated ${updated}.`);
  const related = (s.related || []).map((id) => storeById[id]).filter(Boolean);
  for (const o of [...stores].sort((a, b) => b.live.length - a.live.length)) {
    if (related.length >= 6) break;
    if (o.id !== s.id && o.cat === s.cat && !related.includes(o)) related.push(o);
  }
  const steps = lines(s.howToUse).length ? lines(s.howToUse) : [
    `Pick an offer above and click “Get code”. The code appears on this page and ${s.name} opens in a new tab.`,
    `Copy the code, then add what you want to your basket at ${s.name}.`,
    'At checkout, paste the code into the “promo code” or “discount code” box and apply it. The total should drop before you pay.',
    'If a code is refused, open its “Details” to check conditions such as a minimum spend or new customers only, then try the next one.',
  ];
  const faqs = [
    ...(s.faqs || []).filter((f) => f?.q && f?.a),
    { q: `How many ${s.name} promo codes are there right now?`, a: live.length
      ? `There ${live.length === 1 ? 'is' : 'are'} ${plural(codes, 'promo code')} and ${plural(deals, 'deal')} for ${s.name} on ${BRAND} today. This page was last updated on ${updated}.`
      : `There are no active ${s.name} offers right now. We check the store regularly, so come back soon.` },
    ...(live.length ? [{ q: `What is the best ${s.name} discount today?`, a: `The top offer right now is “${live[0].title}”${live[0].type === 'code' ? ', with a promo code' : ' (no code needed)'}.` }] : []),
    ...(live.some((c) => /free (shipping|delivery)/i.test(c.title))
      ? [{ q: `Does ${s.name} offer free shipping?`, a: `Yes. “${live.find((c) => /free (shipping|delivery)/i.test(c.title)).title}” is live today. Conditions may apply, so check the offer details.` }] : []),
    { q: `Are ${s.name} codes on ${BRAND} free to use?`, a: `Yes. Using a code costs nothing. If you buy after clicking our link, ${s.name} may pay us a small commission, and your price stays the same.` },
  ];
  const crumbItems = [['Home', ''], ['Stores', 'stores/'], ...(s.cat ? [[s.cat, catPath(s.cat)]] : []), [`${s.name} coupons`, null]];
  const author = s.author;
  const go = (r) => r(goPath(s.id, null, 'store'));

  return layout({
    path, title, description,
    jsonld: [crumbLd(crumbItems), faqLd(faqs), {
      '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: abs(path), description,
      dateModified: s.lastUpdated.toISOString(),
      about: { '@type': 'Organization', name: s.name, ...(safeUrl(s.website) ? { url: s.website } : {}) },
      ...(author ? { author: { '@type': 'Person', name: author.name, jobTitle: author.role } } : {}),
    }],
    body: (r) => `
  <main class="page">
    <div class="sp-head">
      <div class="sp-head__inner">
        ${crumbs(r, crumbItems)}
        <div class="sp-store">
          ${logoHtml(s, 'sp-logo')}
          <div class="sp-store__text">
            <h1>${esc(s.name)} Coupons &amp; Promo Codes</h1>
            ${s.intro ? `<p class="sp-sub">${esc(s.intro)}</p>` : ''}
            <ul class="sp-facts">
              <li><b>${live.length}</b> active ${live.length === 1 ? 'offer' : 'offers'}</li>
              <li><b>${codes}</b> ${codes === 1 ? 'code' : 'codes'}</li>
              ${best ? `<li>Best: <b>${esc(best)}</b></li>` : ''}
              <li>Updated <time datetime="${s.lastUpdated.toISOString()}">${esc(updated)}</time></li>
            </ul>
          </div>
          ${s.link ? `<a class="btn" href="${go(r)}" target="_blank" rel="sponsored nofollow noopener">Shop ${esc(s.name)} →</a>` : ''}
        </div>
        <p class="disclosure-note">We may earn a commission when you shop through links on this page. <a href="${r('affiliate-disclosure/')}">How we make money</a>.</p>
      </div>
    </div>

    <div class="sp-body">
      <div class="sp-grid">
        <div class="sp-main">
          <section aria-labelledby="offers">
            <h2 id="offers">Today’s ${esc(s.name)} offers</h2>
            ${live.length ? `
            <div class="sp-tabs" role="group" aria-label="Filter offers">
              <button type="button" data-type="all" aria-pressed="true">All (${live.length})</button>
              <button type="button" data-type="code" aria-pressed="false">Codes (${codes})</button>
              <button type="button" data-type="deal" aria-pressed="false">Deals (${deals})</button>
            </div>
            <div class="sp-list">${live.map((c) => couponCard(c, r, 'store')).join('')}
            </div>` : `<p class="sp-empty">No active ${esc(s.name)} offers right now. We check this store regularly, so come back soon${related.length ? ' or try a similar store' : ''}.</p>`}
          </section>

          ${paragraphs(s.about).length ? `
          <section class="prose" aria-labelledby="about-store">
            <h2 id="about-store">About ${esc(s.name)}</h2>
            ${paragraphs(s.about).map((p) => `<p>${esc(p)}</p>`).join('\n            ')}
          </section>` : ''}

          <section aria-labelledby="how-to">
            <h2 id="how-to">How to use a ${esc(s.name)} promo code</h2>
            <ol class="steps prose">${steps.map((st) => `<li><p>${esc(st)}</p></li>`).join('')}</ol>
          </section>

          ${paragraphs(s.shipping).length ? `
          <section class="prose" aria-labelledby="shipping">
            <h2 id="shipping">${esc(s.name)} shipping &amp; returns</h2>
            ${paragraphs(s.shipping).map((p) => `<p>${esc(p)}</p>`).join('\n            ')}
          </section>` : ''}

          <section class="sp-faq" aria-labelledby="faq">
            <h2 id="faq">${esc(s.name)} coupon FAQ</h2>
            ${faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n            ')}
          </section>

          ${s.expired.length ? `
          <section aria-labelledby="expired">
            <h2 id="expired">Recently expired ${esc(s.name)} offers</h2>
            <p class="sp-meta" style="margin-bottom:14px">These no longer work. They’re listed so you know what ${esc(s.name)} usually offers.</p>
            <ul class="sp-expired">${s.expired.map((c) => `<li><s>${esc(c.title)}</s><span>Expired ${esc(fmtDate(c.expiresAt))}</span></li>`).join('')}</ul>
          </section>` : ''}
        </div>

        <aside class="sp-aside">
          <div class="card">
            <h2>${esc(s.name)} at a glance</h2>
            <dl class="factlist">
              <dt>Active offers</dt><dd>${live.length}</dd>
              <dt>Promo codes</dt><dd>${codes}</dd>
              <dt>Deals</dt><dd>${deals}</dd>
              ${best ? `<dt>Best discount</dt><dd>${esc(best)}</dd>` : ''}
              ${s.cat ? `<dt>Category</dt><dd><a href="${r(catPath(s.cat))}">${esc(s.cat)}</a></dd>` : ''}
              <dt>Last updated</dt><dd>${esc(updated)}</dd>
            </dl>
            ${s.link ? `<a class="btn" href="${go(r)}" target="_blank" rel="sponsored nofollow noopener">Visit ${esc(s.name)}</a>` : ''}
          </div>
          <div class="card">
            ${author ? `
            <div class="author">
              <div class="author__pic">${author.photo ? `<img src="${esc(author.photo)}?w=104&h=104&fit=crop&auto=format" alt="" loading="lazy" />` : esc(initials(author.name))}</div>
              <div><b>Checked by ${esc(author.name)}</b>${author.role ? `<span>${esc(author.role)}</span>` : ''}</div>
            </div>
            ${author.bio ? `<p>${esc(author.bio)}</p>` : ''}` : `
            <h3>Checked by people, not bots</h3>
            <p>The ${BRAND} team tests offers by hand and removes them as soon as they expire.</p>`}
            <a class="more" href="${r('how-we-verify/')}">How we verify codes →</a>
          </div>
          ${related.length ? `
          <div class="card">
            <h2>Stores like ${esc(s.name)}</h2>
            <ul class="minis">${related.map((o) => miniStore(o, r)).join('')}</ul>
          </div>` : ''}
        </aside>
      </div>
    </div>
  </main>`,
  });
}

/* ---------------- Directory + categories ---------------- */
function directoryPage() {
  const groups = {};
  for (const s of [...stores].sort((a, b) => a.name.localeCompare(b.name))) {
    const letter = /^[a-z]/i.test(s.name) ? s.name[0].toUpperCase() : '#';
    (groups[letter] ||= []).push(s);
  }
  const letters = Object.keys(groups).sort();
  const crumbItems = [['Home', ''], ['All stores', null]];
  return layout({
    path: 'stores/',
    title: `All Stores A–Z: Coupons & Promo Codes – ${BRAND}`,
    description: `Browse ${plural(stores.length, 'store')} with verified coupons, promo codes and deals on ${BRAND}. Updated ${fmtDate(BUILT)}.`,
    jsonld: [crumbLd(crumbItems)],
    body: (r) => `
  <main class="page">
    <div class="sp-head"><div class="sp-head__inner">
      ${crumbs(r, crumbItems)}
      <h1>All stores <em>A–Z</em></h1>
      <p class="sp-sub">${plural(stores.length, 'store')} and ${plural(stores.reduce((n, s) => n + s.live.length, 0), 'active offer')}, checked by hand.</p>
    </div></div>
    <div class="sp-body"><div class="dir">
      <nav class="dir-cats" aria-label="Categories">${categories.map((c) => `<a href="${r(catPath(c))}">${esc(c)}</a>`).join('')}</nav>
      <nav class="az" aria-label="Jump to letter">${letters.map((l) => `<a href="#letter-${l === '#' ? 'num' : l}">${l}</a>`).join('')}</nav>
      ${letters.map((l) => `
      <section class="dir-group" id="letter-${l === '#' ? 'num' : l}">
        <h2>${l}</h2>
        <ul class="dir-stores">${groups[l].map((s) => miniStore(s, r)).join('')}</ul>
      </section>`).join('')}
    </div></div>
  </main>`,
  });
}

function categoryPage(cat) {
  const list = stores.filter((s) => s.cat === cat).sort((a, b) => b.live.length - a.live.length || a.name.localeCompare(b.name));
  const offers = list.flatMap((s) => s.live).slice(0, 12);
  const path = catPath(cat);
  const crumbItems = [['Home', ''], ['Stores', 'stores/'], [cat, null]];
  return layout({
    path,
    title: `${cat} Coupons & Promo Codes – ${MONTH_YEAR} – ${BRAND}`,
    description: `Verified ${cat.toLowerCase()} promo codes and deals from ${plural(list.length, 'store')}${list.length ? `, including ${list.slice(0, 3).map((s) => s.name).join(', ')}` : ''}. Updated ${fmtDate(BUILT)}.`,
    jsonld: [crumbLd(crumbItems)],
    body: (r) => `
  <main class="page">
    <div class="sp-head"><div class="sp-head__inner">
      ${crumbs(r, crumbItems)}
      <h1>${esc(cat)} <em>coupons</em></h1>
      <p class="sp-sub">${plural(list.length, 'store')} · ${plural(list.reduce((n, s) => n + s.live.length, 0), 'active offer')} · updated ${esc(fmtDate(BUILT))}</p>
    </div></div>
    <div class="sp-body"><div class="dir">
      <nav class="dir-cats" aria-label="Categories">${categories.map((c) => `<a href="${r(catPath(c))}"${c === cat ? ' aria-current="page"' : ''}>${esc(c)}</a>`).join('')}</nav>
      <ul class="dir-stores">${list.map((s) => miniStore(s, r)).join('')}</ul>
      ${offers.length ? `
      <h2 class="sec">Top ${esc(cat.toLowerCase())} offers today</h2>
      <div class="sp-list">${offers.map((c) => couponCard(c, r, 'cat', { showStore: true })).join('')}</div>` : ''}
    </div></div>
  </main>`,
  });
}

/* ---------------- Info pages ---------------- */
function infoPage(path, title, description, h1, html) {
  const crumbItems = [['Home', ''], [title, null]];
  return layout({
    path, title: `${title} – ${BRAND}`, description, jsonld: [crumbLd(crumbItems)],
    body: (r) => `
  <main class="page">
    <div class="sp-head"><div class="sp-head__inner">${crumbs(r, crumbItems)}<h1>${h1}</h1></div></div>
    <div class="sp-body"><div class="dir prose">${html(r)}</div></div>
  </main>`,
  });
}

// Edit these texts to match how your team really works: they must stay true.
const team = (data.authors || []).filter((a) => a?.name);
const infoPages = [
  ['about/', 'About us', `Who runs ${BRAND} and how we find coupons and deals.`, 'About <em>Mizu Deals</em>', (r) => `
      <p>${BRAND} collects promo codes and deals from online stores in one place, so you can check for a discount before you pay. Every store has its own page with its current offers, how to use them, and the conditions that apply.</p>
      <h2>How we find offers</h2>
      <p>We get offers from the stores’ own promotions, newsletters and affiliate programs, and from codes that stores create for us. Each one is added by a person on our team, not scraped automatically.</p>
      <h2>How we make money</h2>
      <p>${BRAND} is free. When you shop through our links, the store may pay us a commission. That never changes your price. <a href="${r('affiliate-disclosure/')}">Read our affiliate disclosure</a>.</p>
      ${team.length ? `<h2>The team</h2>${team.map((a) => `<div class="card" style="margin-bottom:12px"><div class="author"><div class="author__pic">${a.photo ? `<img src="${esc(a.photo)}?w=104&h=104&fit=crop&auto=format" alt="" loading="lazy" />` : esc(initials(a.name))}</div><div><b>${esc(a.name)}</b>${a.role ? `<span>${esc(a.role)}</span>` : ''}</div></div>${a.bio ? `<p>${esc(a.bio)}</p>` : ''}</div>`).join('')}` : ''}
      <p><a href="${r('stores/')}">Browse all stores →</a></p>`],
  ['how-we-verify/', 'How we verify codes', `How the ${BRAND} team checks coupon codes and removes expired offers.`, 'How we <em>verify</em> codes', (r) => `
      <p>A code that doesn’t work wastes your time, so every offer on ${BRAND} goes through the same steps.</p>
      <h2>1. A person adds it</h2>
      <p>Offers come from the store itself: its promotions, newsletters and affiliate program. Someone on our team reads the conditions (minimum spend, new customers only, excluded items) and writes them under “Details”.</p>
      <h2>2. We test it</h2>
      <p>When we can, we test the code at the store’s checkout. The “Verified” date on an offer is the last day we checked it.</p>
      <h2>3. Expired offers disappear</h2>
      <p>Every offer with an end date is removed from the site automatically when it expires. Recently expired offers are listed separately on each store page, clearly marked, so you can see what the store usually runs.</p>
      <h2>Found one that doesn’t work?</h2>
      <p>Codes can stop early if a store ends a promotion without notice. Try the next offer on the page, and check back: we update store pages regularly.</p>
      <p><a href="${r('stores/')}">Browse all stores →</a></p>`],
  ['affiliate-disclosure/', 'Affiliate disclosure', `How ${BRAND} earns money from affiliate links.`, 'Affiliate <em>disclosure</em>', (r) => `
      <p>${BRAND} is free to use. To keep it that way, many links on this site are affiliate links.</p>
      <h2>What that means</h2>
      <p>When you click a “Get code”, “Get deal” or “Shop” button, we send you to the store through a tracking link from the store or its affiliate network. If you then buy something, the store may pay us a commission.</p>
      <h2>What it doesn’t mean</h2>
      <p>You never pay more because you used our link, and commissions don’t decide which codes we list or whether we call them verified. A store that pays us gets no better treatment than one that doesn’t.</p>
      <h2>Questions</h2>
      <p>If anything here is unclear, read <a href="${r('how-we-verify/')}">how we verify codes</a> or <a href="${r('about/')}">about us</a>.</p>`],
];

/* ---------------- Click-out pages ---------------- */
function goPage(s) {
  const map = {
    base: s.link,
    sub: /^[A-Za-z0-9_]+$/.test(s.subIdParam || '') ? s.subIdParam : '',
    c: Object.fromEntries(s.live.map((c) => [c.id, safeUrl(c.url) || s.link]).filter(([, u]) => u)),
  };
  const back = `../../${storePath(s.id)}`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Taking you to ${esc(s.name)}… – ${BRAND}</title>
  ${s.link ? `<noscript><meta http-equiv="refresh" content="0;url=${esc(s.link)}" /></noscript>` : ''}
  <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050b2e;color:#f6f4ef;font:500 1.1rem/1.6 system-ui,sans-serif;text-align:center;padding:24px}a{color:#ffc414}</style>
</head>
<body>
  <main>
    ${s.link ? `<p>Taking you to <b>${esc(s.name)}</b>…</p>
    <p><a id="go" href="${esc(s.link)}" rel="sponsored nofollow">Continue to ${esc(s.name)}</a></p>` : `<p>We don’t have a link for <b>${esc(s.name)}</b> yet.</p>`}
    <p><a href="${back}">Back to ${esc(s.name)} coupons</a></p>
  </main>
  ${s.link ? `<script>
    (function () {
      var d = ${json(map)};
      var q = new URLSearchParams(location.search);
      var c = q.get('c');
      var url = (c && d.c[c]) || d.base;
      try {
        var u = new URL(url);
        // Click label for the network's reports: where the click came from + which offer.
        if (d.sub) u.searchParams.set(d.sub, [(q.get('from') || 'site').replace(/\\W/g, ''), (c || 'store').replace(/[^A-Za-z0-9]/g, '').slice(0, 12)].join('_'));
        url = u.toString();
      } catch (e) {}
      document.getElementById('go').href = url;
      location.replace(url);
    })();
  </script>` : ''}
</body>
</html>
`;
}

/* ---------------- Write everything ---------------- */
const write = (path, html) => {
  const file = join(DIST, path, path.endsWith('.xml') || path.endsWith('.txt') || path.endsWith('.json') ? '' : 'index.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
};

for (const s of stores) {
  write(storePath(s.id), storePage(s));
  write(`go/${s.id}/`, goPage(s));
}
write('stores/', directoryPage());
for (const c of categories) write(catPath(c), categoryPage(c));
for (const [path, title, description, h1, html] of infoPages) write(path, infoPage(path, title, description, h1, html));

// Homepage: canonical link + organisation/search data for Google.
const homePath = join(DIST, 'index.html');
const homeSrc = readFileSync(homePath, 'utf8');
// Skip if already added (the script was run again on the same build).
const home = homeSrc.includes('rel="canonical"') ? homeSrc : homeSrc.replace('</head>', `  <link rel="canonical" href="${esc(`${SITE_URL}/`)}" />
  <script type="application/ld+json">${json({ '@context': 'https://schema.org', '@type': 'WebSite', name: BRAND, url: `${SITE_URL}/` })}</script>
  <script type="application/ld+json">${json({ '@context': 'https://schema.org', '@type': 'Organization', name: BRAND, url: `${SITE_URL}/`, logo: `${SITE_URL}/favicon.svg` })}</script>
</head>`);
writeFileSync(homePath, home);

const urls = [
  ['', BUILT], ['stores/', BUILT],
  ...stores.map((s) => [storePath(s.id), s.lastUpdated]),
  ...categories.map((c) => [catPath(c), BUILT]),
  ...infoPages.map(([p]) => [p, null]),
];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([p, d]) => `  <url><loc>${esc(abs(p))}</loc>${d ? `<lastmod>${d.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`);
// Only read by Google when the site is at the root of a domain (not a github.io/<repo>/ path).
write('robots.txt', `User-agent: *
Disallow: ${SITE_PATH}/go/
Disallow: ${SITE_PATH}/admin/

Sitemap: ${SITE_URL}/sitemap.xml
`);

// Copy of the content these pages were built from: the fallback for the next build, and
// the "did anything change" check for scheduled deploys.
let live = liveFromFallback;
if (!live) {
  try { const r = await fetch(`${SITE_URL}/site-data.json?t=${Date.now()}`); if (r.ok) live = await r.json(); } catch { /* first deploy */ }
}
const changed = JSON.stringify(data) !== JSON.stringify(live?.data);
writeFileSync(join(DIST, 'site-data.json'), JSON.stringify({ at: changed || !live ? Date.now() : live.at, data }));
console.log(`[pages] ${source}: ${stores.length} store pages, ${categories.length} categories, ${coupons.length} offers · changed: ${changed}`);
out('changed', String(changed));
