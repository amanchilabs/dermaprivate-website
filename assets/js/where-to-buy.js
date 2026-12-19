import { h } from './ui.js';
import { preferredFirst } from './prefs.js';
import { commercialEnabled, loadOffers, money, ago, isFresh, notExpired } from './commercial.js';

export const DISCLOSURE = 'Affiliate link: we may earn a commission if you buy, at no extra cost to you.';
const STATES = {
  empty: 'No retailer currently lists this product with a current price.',
  stale: 'Prices for this product were last checked too long ago to show. They will appear again when they are refreshed.',
  error: 'Prices could not be loaded right now. Please try again later.',
};

/** Hydrates a Where to buy section. Does nothing (keeps the static honest text) unless commercial data is enabled. */
export async function hydrateWhereToBuy(section, productId, publicationId) {
  if (!commercialEnabled() || !section) return;
  const body = section.querySelector('[data-wtb-body]') || section;
  body.replaceChildren(h('p', { class: 'catalog-status', role: 'status' }, 'Checking current prices…'));
  let res;
  try { res = await loadOffers(productId, publicationId); } catch { body.replaceChildren(h('p', {}, STATES.error)); return; }
  if (res.state !== 'ok') { body.replaceChildren(h('p', {}, STATES[res.state] || STATES.empty)); return; }
  const list = preferredFirst([...res.offers].sort((a, b) => (a.sale ?? a.price) - (b.sale ?? b.price) || a.retailer.localeCompare(b.retailer)), (o) => o.retailerId);
  const rows = list.map((o) => {
    const a = h('a', { class: 'button', href: o.url, target: '_blank', rel: 'sponsored nofollow noopener noreferrer', 'aria-label': `Buy at ${o.retailer} for ${money(o.sale ?? o.price)} (affiliate link, opens in a new tab)` }, 'View at retailer');
    a.addEventListener('click', (e) => { if (!isFresh(o.observed) || !notExpired(o.expires)) { e.preventDefault(); a.replaceWith(h('span', { class: 'fine-print' }, 'This price just went out of date.')); } });
    return h('li', { class: 'offer-row' },
      h('span', { class: 'retailer-mark', 'aria-hidden': 'true' }, o.retailer.trim().charAt(0).toUpperCase()),
      h('span', { class: 'offer-main' }, h('strong', {}, o.retailer), h('span', { class: 'product-meta' }, `Checked ${ago(o.observed)}`), h('span', { class: 'product-meta affiliate-tag' }, 'Affiliate link')),
      h('span', { class: 'offer-price' }, o.sale ? [h('s', {}, money(o.price)), ' ', h('strong', {}, money(o.sale))] : h('strong', {}, money(o.price))), a);
  });
  body.replaceChildren(h('ul', { class: 'offer-list' }, rows), h('p', { class: 'fine-print' }, DISCLOSURE, ' Prices and availability can change at the retailer. ', h('a', { href: '/affiliate-disclosure/' }, 'Affiliate disclosure')));
}
