// Behaviour for the generated pages (store, category, directory and info pages).
// The pages are plain HTML written by scripts/build-pages.mjs, so they work and rank without
// JavaScript; this file only adds the code reveal, filters and the mobile menu.
import './style.css';
import './pages.css';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------------- Mobile menu ---------------- */
const nav = $('.nav');
$('.nav__burger')?.addEventListener('click', () => {
  const open = nav.classList.toggle('is-open');
  $('.nav__burger').setAttribute('aria-expanded', open);
});

/* ---------------- Hide offers that expired after the page was built ---------------- */
const now = Date.now();
$$('[data-expires]').forEach((el) => {
  if (Date.parse(el.dataset.expires) <= now) el.remove();
});

/* ---------------- Toast ---------------- */
let toastTimer;
function toast(msg) {
  const t = $('.toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-show'), 2600);
}

/* ---------------- Code modal ---------------- */
const modal = $('.modal');
let lastFocus;
function openModal(btn) {
  if (!modal) return;
  const { code, title, store, color, initials } = btn.dataset;
  lastFocus = document.activeElement;
  $('.modal__logo').textContent = initials;
  $('.modal__logo').style.background = color;
  $('#modal-title').textContent = `${store}: ${title}`;
  $('.modal__code span').textContent = code;
  const shop = $('.modal__shop');
  shop.href = btn.href;
  shop.textContent = `Shop at ${store} →`;
  shop.hidden = false;
  modal.hidden = false;
  $('.modal__code .btn').focus();
}
function closeModal() {
  modal.hidden = true;
  lastFocus?.focus();
}
if (modal) {
  $$('[data-close]', modal).forEach((el) => el.addEventListener('click', closeModal));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });
  $('.modal__code .btn').addEventListener('click', async () => {
    const code = $('.modal__code span').textContent;
    try { await navigator.clipboard.writeText(code); } catch { /* clipboard blocked: still show feedback */ }
    toast(`Copied “${code}”, paste it at checkout`);
  });
}

// "Get code" is a real link to /go/… with target=_blank: the store opens in a new tab (that
// click is what the affiliate network counts) while this tab shows the code to copy.
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-reveal]');
  if (!btn) return;
  if (btn.dataset.code) openModal(btn);
  else toast(`Opening ${btn.dataset.store}, deal applied ✦`);
});

// Shared links like …/coupons/?show=<id> open straight to that code (without opening the store).
const show = new URLSearchParams(location.search).get('show');
if (show) {
  const btn = $$('[data-reveal]').find((b) => b.dataset.id === show);
  if (btn?.dataset.code) { btn.closest('.sp-coupon')?.scrollIntoView({ block: 'center' }); openModal(btn); }
}

/* ---------------- Codes / deals filter ---------------- */
const tabs = $$('.sp-tabs button');
tabs.forEach((tab) => tab.addEventListener('click', () => {
  tabs.forEach((t) => t.setAttribute('aria-pressed', t === tab));
  const type = tab.dataset.type;
  $$('.sp-list .sp-coupon').forEach((c) => { c.hidden = type !== 'all' && c.dataset.type !== type; });
}));

const year = $('.year');
if (year) year.textContent = new Date().getFullYear();
