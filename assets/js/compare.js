import { getProducts, getDeclaration, getPublication, isUuid, categoryLabel } from './catalog.js';
import { h, setStatus, errorMessage, productUrl, compareStore, MAX_COMPARE, productMedia, hydrateImages, appNote } from './ui.js';
import { hydrateCompareBuy, DISCLOSURE } from './where-to-buy.js';
import { commercialEnabled } from './commercial.js';

const $ = (id) => document.getElementById(id);
const status = $('status'), out = $('compare');
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();

async function start() {
  const fromUrl = (new URLSearchParams(location.search).get('ids') || '').split(',').filter(isUuid);
  const store = compareStore();
  const ids = [...new Set(fromUrl.length ? fromUrl : store.ids())].slice(0, MAX_COMPARE);
  if (ids.length < 2) { setStatus(status, 'Choose at least two products on Discover to compare their ingredient lists.', 'empty'); return; }
  setStatus(status, 'Loading comparison…', 'loading');
  try {
    const found = await getProducts(ids);
    const products = ids.map((id) => found.find((p) => p.product_id === id)).filter(Boolean);
    if (products.length < 2) { setStatus(status, 'Some of these products are no longer in the published catalog.', 'empty'); return; }
    const decls = await Promise.all(products.map((p) => getDeclaration(p.formulation_id)));
    const sets = decls.map((d) => new Set(d.ingredients.map((i) => norm(i.raw_label))));
    const inAll = new Set([...sets[0]].filter((x) => sets.every((s) => s.has(x))));
    out.replaceChildren(
      h('p', { class: 'compare-legend' }, h('mark', {}, 'Highlighted'), ` ingredients appear in every list (${inAll.size}). A match means the label text is the same; it says nothing about quality or suitability.`),
      h('div', { class: 'compare-grid', style: `--cols:${products.length}` }, products.map((p, i) =>
        h('section', { class: 'compare-col', 'aria-labelledby': `c${i}` },
          productMedia(p),
          h('p', { class: 'product-brand' }, p.brand_name),
          h('h2', { id: `c${i}` }, h('a', { href: productUrl(p.product_id) }, p.name)),
          h('p', { class: 'product-meta' }, categoryLabel(p.category), decls[i].sizes.length ? ` · ${decls[i].sizes.map((s) => `${s.size_value} ${s.size_unit}`).join(', ')}` : ''),
          h('p', { class: 'fine-print' }, `${decls[i].ingredients.length} ingredients as declared`),
          commercialEnabled() ? h('div', { class: 'compare-buy', 'data-buy': p.product_id }) : null,
          decls[i].ingredients.length
            ? h('ol', { class: 'ingredient-list' }, decls[i].ingredients.map((g) => inAll.has(norm(g.raw_label)) ? h('li', {}, h('mark', {}, g.raw_label)) : h('li', {}, g.raw_label)))
            : h('p', {}, 'No published ingredient list.')))),
      commercialEnabled() ? h('p', { class: 'fine-print', 'data-buy-note': true, hidden: true }, DISCLOSURE, ' Any price shown can change at the retailer. ', h('a', { href: '/affiliate-disclosure/' }, 'Affiliate disclosure')) : null,
      appNote('compare'),
      h('p', { class: 'fine-print' }, 'Cosmetic information, not a diagnosis or treatment. No scores or claims are made about these products.'));
    hydrateImages(out, products);
    if (commercialEnabled()) getPublication().then((pub) => Promise.all(products.map((p) => hydrateCompareBuy(out.querySelector(`[data-buy="${p.product_id}"]`), p, pub.publication_id)))).then(() => { if (out.querySelector('.compare-buy a.button')) out.querySelector('[data-buy-note]').hidden = false; }).catch(() => {});
    setStatus(status, `Comparing ${products.length} products`, 'ok');
    document.getElementById('compare-clear').hidden = false;
    document.getElementById('compare-clear').addEventListener('click', () => { store.clear(); location.href = '/discover/'; });
  } catch (e) { setStatus(status, errorMessage(e), 'error'); }
}
start();
