import { h } from './ui.js';
import { preferredFirst } from './prefs.js';
import { commercialEnabled, loadOffers, loadDestinations, loadRetailerCounts, money, ago, isFresh, notExpired } from './commercial.js';
import { categoryLabel } from './catalog.js';
import { productPath } from './slug.js';

export const DISCLOSURE = 'Affiliate link: we may earn a commission if you buy, at no extra cost to you.';
const STATES = {
  empty: 'Retailer links for this product are not available right now. Check back soon.',
  stale: 'Retailer links for this product were last checked too long ago to show. They will appear again when they are refreshed.',
  error: 'Prices could not be loaded right now. Please try again later.',
};

/** Hydrates a Where to buy section. Does nothing (keeps the static honest text) unless commercial data is enabled. */
export async function hydrateWhereToBuy(section, productId, publicationId, category) {
  if (!commercialEnabled() || !section) return;
  const body = section.querySelector('[data-wtb-body]') || section;
  body.replaceChildren(h('p', { class: 'catalog-status', role: 'status' }, 'Checking current prices…'));
  let res;
  try { res = await loadOffers(productId, publicationId); } catch { body.replaceChildren(h('p', {}, STATES.error)); return; }
  if (res.state !== 'ok') { if (await categoryFallback(body, publicationId, category)) return; body.replaceChildren(h('p', {}, STATES[res.state] || STATES.empty)); return; }
  const cost = (o) => (o.sale ?? o.price ?? Infinity);
  const list = preferredFirst([...res.offers].sort((a, b) => cost(a) - cost(b) || a.retailer.localeCompare(b.retailer)), (o) => o.retailerId);
  const rows = list.map((o) => {
    const priced = o.price != null;
    const a = h('a', { class: 'button', href: o.url, target: '_blank', rel: 'sponsored nofollow noopener noreferrer', 'aria-label': `Shop at ${o.retailer}${priced ? ` for ${money(o.sale ?? o.price)}` : ''} (affiliate link, opens in a new tab)` }, priced ? 'View at retailer' : `Shop at ${o.retailer}`);
    const row = h('li', { class: 'offer-row' },
      h('span', { class: 'retailer-mark', 'aria-hidden': 'true' }, o.retailer.trim().charAt(0).toUpperCase()),
      h('span', { class: 'offer-main' }, h('strong', {}, o.retailer), h('span', { class: 'product-meta' }, (o.price != null ? `Price checked ${ago(o.observed)}${o.priceStale ? '. This price may be out of date.' : ''}` : 'Opens the retailer')), h('span', { class: 'product-meta affiliate-tag' }, 'Affiliate link')),
      priced ? h('span', { class: 'offer-price' }, o.sale ? [h('s', {}, money(o.price)), ' ', h('strong', {}, money(o.sale))] : h('strong', {}, money(o.price))) : h('span', { 'aria-hidden': 'true' }), a);
    // Click-time re-check: an expired offer loses its price and link together, so a page left open never keeps a stale price.
    a.addEventListener('click', (e) => {
      // A price past its own limit is removed on click even when the destination is still valid; the destination decides the link, not the price.
      if (o.price != null && Date.now() > o.priceUntil) { row.querySelector('.offer-price')?.remove(); row.querySelector('.offer-main .product-meta')?.replaceChildren('Opens the retailer'); }
      if (Date.now() > o.validUntil || !notExpired(o.expires)) { e.preventDefault(); row.replaceChildren(h('span', { class: 'fine-print', role: 'status' }, `The ${o.retailer} offer is out of date. Reload the page for current information.`)); }
    });
    return row;
  });
  body.replaceChildren(h('ul', { class: 'offer-list' }, rows), h('p', { class: 'fine-print' }, DISCLOSURE, ' Any price shown can change at the retailer. ', h('a', { href: '/affiliate-disclosure/' }, 'Affiliate disclosure')));
}

/** No product-level link: send the visitor to the retailer's page for this product's category through its published tracked link. */
async function categoryFallback(body, publicationId, category) {
  if (!category) return false;
  let dest, names = new Map(); try { dest = await loadDestinations(publicationId, category); const c = await loadRetailerCounts(publicationId, category); for (const r of c.rows) names.set(r.retailer_id, r.retailer_name); } catch { return false; }
  dest = new Map([...dest].filter(([id]) => names.has(id)));
  if (!dest.size) return false;
  const label = categoryLabel(category).toLowerCase();
  const rows = preferredFirst([...dest].map(([id, d]) => ({ id, d })), (r) => r.id).map(({ id, d }) => { const row = h('li', { class: 'offer-row' },
    h('span', { class: 'retailer-mark', 'aria-hidden': 'true' }, names.get(id).trim().charAt(0).toUpperCase()),
    h('span', { class: 'offer-main' }, h('strong', {}, names.get(id)), h('span', { class: 'product-meta affiliate-tag' }, 'Affiliate link')), h('span', { 'aria-hidden': 'true' }),
    h('a', { class: 'button', href: d.url, target: '_blank', rel: 'sponsored nofollow noopener noreferrer', 'aria-label': `Shop ${label} at ${names.get(id)} (affiliate link, opens in a new tab)` }, `Shop ${label}`));
    row.querySelector('a').addEventListener('click', (e) => { if (!isFresh(d.verified) || !notExpired(d.expires)) { e.preventDefault(); row.replaceChildren(h('span', { class: 'fine-print', role: 'status' }, `The ${names.get(id)} link is out of date. Reload the page for current information.`)); } });
    return row; });
  body.replaceChildren(h('p', { class: 'fine-print' }, `We do not have a direct link for this exact product. These retailers carry ${label}:`), h('ul', { class: 'offer-list' }, rows), h('p', { class: 'fine-print' }, DISCLOSURE, ' ', h('a', { href: '/affiliate-disclosure/' }, 'Affiliate disclosure')));
  return true;
}

/** One compact retailer call to action per product in a comparison. Same safeguards as the product page: a link only from a valid current destination, a price only while it is current and in stock; no offer means a plain link to the product page, which shows the labelled category fallback. */
export async function hydrateCompareBuy(el, product, publicationId) {
  if (!el) return;
  const toPage = (text) => el.replaceChildren(h('a', { class: 'text-link', href: `${productPath(product)}#where-to-buy` }, text, ' →'));
  let res;
  try { res = await loadOffers(product.product_id, publicationId); } catch { toPage('See where to buy'); return; }
  if (res.state !== 'ok' || !res.offers.length) { toPage('See where to buy'); return; }
  const cost = (o) => (o.sale ?? o.price ?? Infinity);
  const [o] = preferredFirst([...res.offers].sort((a, b) => cost(a) - cost(b) || a.retailer.localeCompare(b.retailer)), (x) => x.retailerId);
  const priced = o.price != null;
  const a = h('a', { class: 'button', href: o.url, target: '_blank', rel: 'sponsored nofollow noopener noreferrer', 'aria-label': `Shop ${product.name} at ${o.retailer}${priced ? ` for ${money(o.sale ?? o.price)}` : ''} (affiliate link, opens in a new tab)` }, priced ? `View at ${o.retailer} · ${money(o.sale ?? o.price)}` : `View at ${o.retailer}`);
  a.addEventListener('click', (e) => {
    if (o.price != null && Date.now() > o.priceUntil) { a.textContent = `View at ${o.retailer}`; a.setAttribute('aria-label', `Shop ${product.name} at ${o.retailer} (affiliate link, opens in a new tab)`); }
    if (Date.now() > o.validUntil || !notExpired(o.expires)) { e.preventDefault(); toPage('See where to buy'); }
  });
  el.replaceChildren(a, h('span', { class: 'product-meta affiliate-tag' }, priced ? `Affiliate link · price checked ${ago(o.observed)}` : 'Affiliate link'));
}
