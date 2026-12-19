import { loadIndex, getPublication, categoryLabel } from './catalog.js';
import { h, setStatus, categoryIcon } from './ui.js';
import { preferredFirst } from './prefs.js';
import { toggleButton } from './retailer-ui.js';
import { commercialEnabled, loadRetailerCounts, loadDestinations, ago, isFresh, notExpired } from './commercial.js';
import { DISCLOSURE } from './where-to-buy.js';

const $ = (id) => document.getElementById(id);
const status = $('explore-status'), list = $('retailer-list'), sel = $('category');
const MSG = {
  off: 'Retailer shopping is not available yet. We do not show retailers, product counts or links until they are current and approved for this website.',
  empty: 'Current retailer information for this category is not available right now.',
  stale: 'Retailer information for this category was last checked too long ago to show. It will appear again when it is refreshed.',
  error: 'Retailer information could not be loaded right now. Please try again later.',
};

async function start() {
  if (!commercialEnabled()) { setStatus(status, MSG.off, 'info'); $('controls').hidden = true; return; }
  setStatus(status, 'Loading retailers…', 'loading');
  let pub, idx;
  try { [pub, idx] = await Promise.all([getPublication(), loadIndex()]); } catch { setStatus(status, MSG.error, 'error'); return; }
  const cats = [...new Set(idx.products.map((p) => p.category))].sort();
  sel.replaceChildren(...cats.map((c) => h('option', { value: c }, categoryLabel(c))));
  const want = new URLSearchParams(location.search).get('category'); if (cats.includes(want)) sel.value = want;
  const render = async () => {
    const cat = sel.value; list.replaceChildren(); setStatus(status, 'Loading retailers…', 'loading');
    let res, dest;
    try { [res, dest] = await Promise.all([loadRetailerCounts(pub.publication_id, cat), loadDestinations(pub.publication_id, cat)]); } catch { setStatus(status, MSG.error, 'error'); return; }
    if (res.state !== 'ok') { setStatus(status, MSG[res.state] || MSG.empty, res.state === 'stale' ? 'info' : 'empty'); return; }
    const curated = idx.products.filter((p) => p.category === cat).length;
    setStatus(status, `${res.rows.length} retailer${res.rows.length === 1 ? '' : 's'} for ${categoryLabel(cat).toLowerCase()}. Our catalog has ${curated} reviewed products in this category.`, 'ok');
    list.replaceChildren(...preferredFirst(res.rows, (r) => r.retailer_id).map((r) => {
      const d = dest.get(r.retailer_id);
      const link = d ? h('a', { class: 'button', href: d.url, target: '_blank', rel: 'sponsored nofollow noopener noreferrer', 'aria-label': `Shop ${categoryLabel(cat).toLowerCase()} at ${r.retailer_name} (affiliate link, opens in a new tab)` }, `Shop ${categoryLabel(cat).toLowerCase()}`) : h('span', { class: 'fine-print' }, 'Shopping link not available right now.');
      if (d) link.addEventListener('click', (e) => { if (!isFresh(r.link_verified_at) || !notExpired(r.link_expires_at) || !isFresh(d.verified)) { e.preventDefault(); link.replaceWith(h('span', { class: 'fine-print' }, 'This link just went out of date.')); } });
      return h('li', { class: 'retailer-card' },
        h('span', { class: 'retailer-mark', 'aria-hidden': 'true' }, r.retailer_name.trim().charAt(0).toUpperCase()),
        h('div', { class: 'retailer-main' }, h('h3', {}, r.retailer_name),
          h('p', { class: 'product-meta' }, `${r.product_count} ${categoryLabel(cat).toLowerCase()} products at this retailer. This includes products we have not reviewed for ingredients.`),
          h('p', { class: 'fine-print' }, `Checked ${ago(r.link_verified_at)}.`),
          h('p', { class: 'fine-print affiliate-tag' }, d ? 'Affiliate link: we may earn a commission at no extra cost to you.' : '')),
        h('div', { class: 'retailer-actions' }, link, toggleButton(r.retailer_id, r.retailer_name, render)));
    }));
  };
  sel.addEventListener('change', render); await render();
}
start();
