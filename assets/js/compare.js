import { getProducts, getDeclaration, getPublication, isUuid, categoryLabel, watchPublication } from './catalog.js';
import { missingIds } from './reconcile.js';
import { compareName, h, setStatus, errorMessage, productUrl, compareStore, MAX_COMPARE, productMedia, hydrateImages, appNote } from './ui.js';
import { hydrateCompareBuy, DISCLOSURE } from './where-to-buy.js';
import { commercialEnabled } from './commercial.js';

const $ = (id) => document.getElementById(id);
const status = $('status'), out = $('compare');
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Names every selected product that has left the catalog; nothing is removed or substituted until the visitor chooses to. */
function removedNotice(missing, store) {
  const list = h('ul', { class: 'compare-removed-list' }, missing.map((id) => {
    const btn = h('button', { type: 'button', class: 'button button-quiet', 'aria-label': `Remove ${compareName(id) || `product ${id.slice(0, 8)}`} from the comparison` }, 'Remove from comparison');
    const li = h('li', {}, h('span', {}, `${compareName(id) || `Product ${id.slice(0, 8)}`}: no longer in the published catalog. `), btn);
    btn.addEventListener('click', () => {
      if (store.has(id)) store.toggle(id);
      const rest = (new URLSearchParams(location.search).get('ids') || '').split(',').filter((x) => x && x !== id);
      history.replaceState(null, '', rest.length ? `${location.pathname}?ids=${rest.join(',')}` : location.pathname);
      li.remove();
    });
    return li;
  }));
  return h('div', { class: 'catalog-status compare-removed', role: 'status', 'data-kind': 'info', 'data-removed-notice': true },
    h('p', {}, h('strong', {}, `${missing.length} selected product${missing.length === 1 ? ' is' : 's are'} no longer in the published catalog`), ' and cannot be compared. It may have been removed from the current selection. We have not replaced it with another product.'),
    list, h('p', {}, h('a', { class: 'text-link', href: '/discover/' }, 'Find products in the current catalog')));
}

async function start() {
  const fromUrl = (new URLSearchParams(location.search).get('ids') || '').split(',').filter(isUuid);
  const store = compareStore();
  const ids = [...new Set(fromUrl.length ? fromUrl : store.ids())].slice(0, MAX_COMPARE);
  if (ids.length < 2) { setStatus(status, 'Choose at least two products on Discover to compare their ingredient lists.', 'empty'); return; }
  setStatus(status, 'Loading comparison…', 'loading');
  try {
    const pubP = getPublication().catch(() => null);
    pubP.then((pub) => { if (pub) watchPublication(pub.publication_id); });
    const found = await getProducts(ids);
    const products = ids.map((id) => found.find((p) => p.product_id === id)).filter(Boolean);
    const missing = missingIds(ids, found);
    const notice = missing.length ? removedNotice(missing, store) : null;
    if (products.length < 2) { setStatus(status, 'There are not enough products left in the current catalog to compare.', 'empty'); out.replaceChildren(notice || ''); return; }
    const decls = await Promise.all(products.map((p) => getDeclaration(p.formulation_id)));
    const sets = decls.map((d) => new Set(d.ingredients.map((i) => norm(i.raw_label))));
    const inAll = new Set([...sets[0]].filter((x) => sets.every((s) => s.has(x))));
    out.replaceChildren(...[
      notice,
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
      h('p', { class: 'fine-print' }, 'Cosmetic information, not a diagnosis or treatment. No scores or claims are made about these products.')].filter(Boolean));
    hydrateImages(out, products);
    if (commercialEnabled()) pubP.then((pub) => { if (!pub) throw new Error('unavailable'); return Promise.all(products.map((p) => hydrateCompareBuy(out.querySelector(`[data-buy="${p.product_id}"]`), p, pub.publication_id))); }).then(() => { if (out.querySelector('.compare-buy a.button')) out.querySelector('[data-buy-note]').hidden = false; }).catch(() => {});
    setStatus(status, `Comparing ${products.length} products`, 'ok');
    document.getElementById('compare-clear').hidden = false;
    document.getElementById('compare-clear').addEventListener('click', () => { store.clear(); location.href = '/discover/'; });
  } catch (e) { setStatus(status, errorMessage(e), 'error'); }
}
start();
