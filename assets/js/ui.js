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

export function setStatus(node, message, kind) {
  node.textContent = message || '';
  node.dataset.kind = kind || '';
}

/** Neutral typographic card: no imagery exists in the published contract yet (never hotlinked or invented). */
export function productCard(p, compare) {
  const selected = compare.has(p.product_id);
  const check = h('input', { type: 'checkbox', id: `cmp-${p.product_id}`, checked: selected });
  check.checked = selected;
  check.addEventListener('change', () => compare.toggle(p.product_id, check));
  return h('li', { class: 'product-card' },
    h('div', { class: 'product-mark', 'aria-hidden': 'true' }, (p.brand_name || '?').trim().charAt(0).toUpperCase()),
    h('p', { class: 'product-brand' }, p.brand_name),
    h('h3', { class: 'product-name' }, h('a', { href: productUrl(p.product_id) }, p.name)),
    h('p', { class: 'product-meta' }, categoryLabel(p.category)),
    h('label', { class: 'compare-check', for: check.id }, check, ' Compare'));
}

const KEY = 'dp-compare';
export const MAX_COMPARE = 4;
/** Compare selection lives in sessionStorage only: it is cleared when the tab closes and never sent anywhere. */
export function compareStore(onChange) {
  const read = () => { try { const v = JSON.parse(sessionStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.slice(0, MAX_COMPARE) : []; } catch { return []; } };
  let ids = read();
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* unavailable */ } onChange && onChange(ids); };
  return {
    ids: () => [...ids],
    has: (id) => ids.includes(id),
    toggle(id, box) {
      if (ids.includes(id)) ids = ids.filter((x) => x !== id);
      else if (ids.length >= MAX_COMPARE) { if (box) box.checked = false; onChange && onChange(ids, `You can compare up to ${MAX_COMPARE} products.`); return; }
      else ids = [...ids, id];
      save();
    },
    clear() { ids = []; save(); },
  };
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
