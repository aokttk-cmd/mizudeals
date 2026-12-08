// Loads site content from Sanity (edited by staff in Mizu Deals Studio).
// Sample data is only used when Sanity isn't configured (e.g. a fresh local checkout).
import * as sample from './data.js';

// Public settings — the project ID is not a secret (the dataset is read-only to the public).
export const SANITY = {
  projectId: 'flsjgqi9',
  dataset: 'production',
  apiVersion: 'v2025-02-19',
};

const QUERY = `{
  "stores": *[_type == "store" && defined(slug.current)] | order(order asc, name asc) {
    "id": slug.current, name, "cat": category, color, website,
    "featured": featured != false,
    "logo": logo.asset->url,
    "coupons": count(*[_type == "coupon" && references(^._id) && (!defined(expiresAt) || expiresAt > now())])
  },
  "coupons": *[_type == "coupon" && trending != false && defined(store) && (!defined(expiresAt) || expiresAt > now())]
    | order(order asc, usedCount desc) {
      "id": _id, "store": store->slug.current, title, type, code, url,
      "used": coalesce(usedCount, 0), "cat": store->category
    },
  "guides": *[_type == "guide"] | order(publishedAt desc)[0...8] {
    tag, title, "date": publishedAt, "hue": color, "slug": slug.current
  },
  "faqs": *[_type == "faq"] | order(order asc) { "q": question, "a": answer }
}`;

// Everything the generated store pages need (scripts/build-pages.mjs). Includes coupons that
// expired in the last 90 days, for the "Recently expired" list.
const SITE_QUERY = `{
  "stores": *[_type == "store" && defined(slug.current)] | order(name asc) {
    "id": slug.current, name, "cat": category, color, website, affiliateUrl, subIdParam,
    "featured": featured != false, "logo": logo.asset->url,
    intro, about, howToUse, shipping, seoTitle, metaDescription,
    "faqs": faqs[]{ "q": question, "a": answer },
    "related": relatedStores[]->slug.current,
    "author": author->{ name, role, bio, "photo": photo.asset->url },
    "updated": _updatedAt
  },
  "coupons": *[_type == "coupon" && defined(store->slug.current)
      && (!defined(expiresAt) || dateTime(expiresAt) > dateTime(now()) - 60*60*24*90)]
    | order(order asc, usedCount desc) {
      "id": _id, "store": store->slug.current, title, type, code, url,
      "used": coalesce(usedCount, 0), expiresAt, verifiedAt, terms,
      "exclusive": exclusive == true, "updated": _updatedAt
    },
  "faqs": *[_type == "faq"] | order(order asc) { "q": question, "a": answer },
  "authors": *[_type == "author"] | order(name asc) { name, role, bio, "photo": photo.asset->url }
}`;

const fmtDate = (d) => {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d || '';
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

function fromSample() {
  return {
    source: 'sample',
    stores: sample.stores.map((s) => ({ ...s, featured: true })),
    coupons: sample.coupons,
    guides: sample.guides,
    faqs: sample.faqs,
  };
}

const CACHE_KEY = 'mizudeals:content:v1';

function normalise(result) {
  if (!result?.stores?.length) throw new Error('No stores published yet');
  const ids = new Set(result.stores.map((s) => s.id));
  return {
    stores: result.stores.map((s) => ({ ...s, color: s.color || '#2b8cff' })),
    coupons: result.coupons.filter((c) => ids.has(c.store) && (c.type !== 'code' || c.code)),
    guides: result.guides.map((g) => ({ ...g, hue: g.hue || '#8a2be2', date: fmtDate(g.date) })),
    faqs: result.faqs,
  };
}

export const fetchFrom = async (host, timeoutMs) => normalise(await query(QUERY, host, timeoutMs));

/** Full content for the generated store pages (build time only). */
export async function fetchSiteData(host, timeoutMs) {
  const result = await query(SITE_QUERY, host, timeoutMs);
  if (!result?.stores?.length) throw new Error('No stores published yet');
  return result;
}

async function query(groq, host, timeoutMs) {
  const { projectId, dataset, apiVersion } = SANITY;
  const url = `https://${projectId}.${host}/${apiVersion}/data/query/${dataset}` +
    `?query=${encodeURIComponent(groq)}&perspective=published`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`${host} responded ${res.status}`);
    const { result } = await res.json();
    return result;
  } catch (err) {
    throw new Error(`${host}: ${err.name === 'AbortError' ? `timed out after ${timeoutMs / 1000}s` : err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; } };
const writeCache = (data) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data })); } catch { /* storage blocked */ } };

// Copy of the Sanity content published with the site (see scripts/snapshot.mjs). It comes
// from GitHub Pages itself, so it works even when a visitor's browser can't reach sanity.io.
async function fetchSnapshot() {
  const res = await fetch(`./content.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`content.json responded ${res.status}`);
  const snap = await res.json();
  if (!snap?.data?.stores?.length) throw new Error('content.json is empty');
  return snap;
}

/**
 * Order of preference: Sanity CDN → Sanity API (uncached) → site snapshot (content.json) →
 * last good copy saved in this browser → empty "couldn't load" state.
 * Sample data is only used when Sanity isn't configured. `source` and `errors` say which one was used and why.
 */
export async function loadContent({ timeoutMs = 5000 } = {}) {
  const { projectId } = SANITY;
  if (!projectId || projectId === 'REPLACE_ME') return { source: 'sample', errors: ['Sanity not configured'], ...fromSample() };

  // Start loading the snapshot straight away so a blocked Sanity doesn't add extra waiting.
  const snapshot = fetchSnapshot();
  snapshot.catch(() => {});

  const errors = [];
  for (const host of ['apicdn.sanity.io', 'api.sanity.io']) {
    try {
      const data = await fetchFrom(host, timeoutMs);
      writeCache(data);
      return { source: host.startsWith('apicdn') ? 'sanity-cdn' : 'sanity-api', errors, ...data };
    } catch (err) {
      errors.push(err.message);
    }
  }
  console.warn('[Mizu Deals] Could not load from Sanity:', errors.join(' | '));
  try {
    const snap = await snapshot;
    return { source: 'site-snapshot', cachedAt: snap.at, errors, ...snap.data };
  } catch (err) {
    errors.push(err.message);
  }
  const cached = readCache();
  if (cached?.data) return { source: 'browser-cache', cachedAt: cached.at, errors, ...cached.data };
  // Never show the made-up sample coupons on the live site: they'd look like real deals
  // that staff already removed. Show an empty "couldn't load" state instead.
  return { source: 'offline', errors, stores: [], coupons: [], guides: [], faqs: sample.faqs };
}
