import { categoryLabel } from './catalog.js';

export function h(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') node.className = v; else if (k === 'text') node.textContent = v; else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return node;
}

export const productUrl = (id) => `/product/?id=${encodeURIComponent(id)}`;
/** Static page when the generated pages match the live publication, otherwise the runtime page. */
export const productHref = (p, staticIds) => (staticIds && staticIds.has(p.product_id) ? productPath(p) : productUrl(p.product_id));

export function setStatus(node, message, kind) {
  node.textContent = message || '';
  node.dataset.kind = kind || '';
}

/** Neutral typographic card: no imagery exists in the published contract yet (never hotlinked or invented). */
export function productCard(p, compare, staticIds) {
  const selected = compare.has(p.product_id);
  const check = h('input', { type: 'checkbox', id: `cmp-${p.product_id}`, checked: selected });
  check.checked = selected;
  check.addEventListener('change', () => compare.toggle(p.product_id, check, displayName(p)));
  return h('li', { class: 'product-card' },
    productMedia(p),
    h('p', { class: 'product-brand' }, p.brand_name),
    h('h3', { class: 'product-name' }, h('a', { href: productHref(p, staticIds) }, p.name)),
    h('p', { class: 'product-meta' }, categoryLabel(p.category)),
    h('label', { class: 'compare-check', for: check.id }, check, ' Compare'));
}

/** Plain listing card (no compare control) used where a generated page is refreshed from the current publication. */
export function listingCard(p) {
  return h('li', { class: 'product-card' },
    productMedia(p),
    h('p', { class: 'product-brand' }, p.brand_name),
    h('h3', { class: 'product-name' }, h('a', { href: productUrl(p.product_id) }, p.name)),
    h('p', { class: 'product-meta' }, categoryLabel(p.category)));
}

/** Source line under a declaration, identical on the runtime and the refreshed static product page. */
export const sourceNote = (d) => `Source: ${d.declaration.source_name || 'DermaPrivate reviewer verification'}${d.declaration.license_ref ? ` (${d.declaration.license_ref})` : ''}. Ingredient order is as declared. No verification date is shown because the catalog does not record one for this product.`;

const KEY = 'dp-compare', NAMES = 'dp-compare-names';
export const MAX_COMPARE = 4;
/** Name the visitor saw when they selected a product (same tab only), so a product that later leaves the catalog can still be named. */
export function compareName(id) { try { return JSON.parse(sessionStorage.getItem(NAMES) || '{}')[id] || null; } catch { return null; } }
function rememberName(id, name) { if (!name) return; try { const m = JSON.parse(sessionStorage.getItem(NAMES) || '{}'); m[id] = String(name).slice(0, 120); sessionStorage.setItem(NAMES, JSON.stringify(m)); } catch { /* unavailable */ } }
/** Compare selection lives in sessionStorage only: it is cleared when the tab closes and never sent anywhere. */
export function compareStore(onChange) {
  const read = () => { try { const v = JSON.parse(sessionStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.slice(0, MAX_COMPARE) : []; } catch { return []; } };
  let ids = read();
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* unavailable */ } onChange && onChange(ids); };
  return {
    ids: () => [...ids],
    has: (id) => ids.includes(id),
    toggle(id, box, name) {
      if (ids.includes(id)) ids = ids.filter((x) => x !== id);
      else if (ids.length >= MAX_COMPARE) { if (box) box.checked = false; onChange && onChange(ids, `You can compare up to ${MAX_COMPARE} products.`); return; }
      else { ids = [...ids, id]; rememberName(id, name); }
      save();
    },
    clear() { ids = []; save(); },
  };
}

/** Plain-language compare guidance shared by the product pages. */
export function compareGuidance(n) {
  if (n <= 0) return '';
  if (n === 1) return '1 product selected. Add at least one more product to compare.';
  return `${n} products selected. You can compare up to ${MAX_COMPARE}.`;
}

export function publicationNote(publication, stale) {
  const when = publication && publication.published_at ? new Date(publication.published_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : null;
  const base = when ? `Catalog published ${when}.` : 'Catalog publication unconfirmed.';
  return stale ? `${base} The catalog could not be checked for updates, so this may be out of date.` : base;
}

export function errorMessage(e) {
  if (e && e.code === 'busy') return 'The catalog is busy. Please try again in a moment.';
  if (e && e.code === 'notfound') return 'We could not find that product in the published catalog.';
  return 'The catalog could not be loaded right now. Please check your connection and try again.';
}

import { PREVIEW_ALLOW_HTTP } from './catalog-config.js';
import { safeImageUrl, getImages } from './catalog.js';
import { productPath, displayName } from './slug.js';
export { productPath };

const KNOWN = new Set(['cleanser', 'serum', 'moisturizer', 'sunscreen', 'toner', 'exfoliant', 'face_mask']);
export function categoryIcon(slug, cls) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', cls || 'cat-icon'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(ns, 'use'); use.setAttribute('href', `/assets/img/categories.svg#${KNOWN.has(slug) ? slug : 'generic'}`);
  svg.append(use); return svg;
}

/** An authorised product image URL (published with display rights), or null. Never builds URLs. */
export function imageOf(p) { return safeImageUrl(p && p.image_url, PREVIEW_ALLOW_HTTP); }

/** Image-ready media block: lazy authorised photo when one exists, otherwise a neutral category illustration. */
export function productMedia(p, { eager = false } = {}) {
  const box = h('div', { class: 'product-media', 'data-product-id': p.product_id }, categoryIcon(p.category, 'media-icon'));
  const src = imageOf(p);
  if (src) {
    const img = h('img', { src, alt: p.image_alt || (p.name.toLowerCase().startsWith(String(p.brand_name).toLowerCase()) ? p.name : `${p.brand_name} ${p.name}`), width: 400, height: 500, loading: eager ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.remove(), { once: true });
    box.prepend(img); box.classList.add('has-photo');
  }
  return box;
}

const altOf = (p) => (String(p.name).toLowerCase().startsWith(String(p.brand_name).toLowerCase()) ? p.name : `${p.brand_name} ${p.name}`);
/** Adds published photos to any product-media boxes under root that have none yet. Photos are shown exactly as supplied. */
export async function hydrateImages(root, products, { eager = false } = {}) {
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const boxes = [...root.querySelectorAll('.product-media[data-product-id]:not(.has-photo)')];
  if (!boxes.length) return;
  for (let i = 0; i < boxes.length; i += 25) await fill(boxes.slice(i, i + 25), byId, eager);
}
async function fill(boxes, byId, eager) {
  let found; try { found = await getImages(boxes.map((b) => b.dataset.productId)); } catch { return; }
  for (const box of boxes) {
    const hit = found.get(box.dataset.productId), p = byId.get(box.dataset.productId);
    if (!hit || !p || box.classList.contains('has-photo')) continue;
    const img = h('img', { src: hit.url, alt: altOf(p), width: 400, height: 500, loading: eager ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => { img.remove(); box.classList.remove('has-photo'); }, { once: true });
    box.prepend(img); box.classList.add('has-photo');
  }
}

/** Task-specific pointers to the mobile app. One quiet note per page, never a banner or popup; the app is described as in testing. */
export const APP_NOTES = {
  discover: { title: 'Remember your preferences in the app', body: 'The DermaPrivate app, currently in testing, is designed to remember the ingredients you avoid and check products against them as you browse.', links: [['What the app does', '/app/#work-title']] },
  product: { title: 'Keep it in your routine', body: 'In the DermaPrivate app, currently in testing, you can add products to your own skincare routine and goals, kept on your device.', links: [['What the app does', '/app/#work-title']] },
  compare: { title: 'Compare against your own preferences', body: 'The DermaPrivate app, currently in testing, adds a personal ingredient check to each product (“Your fit”) and optional AI explanations using your own provider key. AI is not part of this website, and any provider charges are separate from a DermaPrivate purchase.', links: [['Website and app compared', '/app/#cmp-title'], ['About optional AI', '/app/#ai-title']] },
};
export function appNote(kind) {
  const n = APP_NOTES[kind];
  return h('aside', { class: 'app-note', 'aria-label': 'About the DermaPrivate app' }, h('p', {}, h('strong', {}, n.title), ' ', n.body), h('p', { class: 'app-note-links' }, n.links.flatMap(([t, href], i) => [i ? ' · ' : '', h('a', { class: 'text-link', href }, t, ' →')])));
}
export function mountAppNotes(root = document) { for (const el of root.querySelectorAll('[data-app-note]')) el.replaceWith(appNote(el.dataset.appNote)); }
