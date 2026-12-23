// Reconciles a generated (static) product, category or brand page with the CURRENT catalog publication, in the browser.
// The page carries the publication it was generated from (data-publication). If that is still live, nothing changes.
// If a newer publication is live, the page is re-rendered from it with the same components Discover and the product route use.
// A page is only called "removed" when the current catalog was read successfully and the item is not in it; a failed read never says that.
import { getPublication, loadIndex, getDeclaration, categoryLabel, watchPublication } from './catalog.js';
import { h, listingCard, hydrateImages, productUrl, sourceNote, publicationNote } from './ui.js';
import { displayName } from './slug.js';
import { scopeProducts, countLabel, alternativesFor, liveCategories, classify } from './reconcile.js';

const $ = (sel, root = document) => root.querySelector(sel);
let watching = false;
const watchOnce = (id) => { if (!watching) { watching = true; watchPublication(id); } };

async function check(pageId) {
  let live = null; let index = null;
  try { live = await getPublication(); } catch { return { state: 'unverified' }; }
  if (live.publication_id === pageId) return { state: 'current', live };
  try { index = await loadIndex(); } catch { return { state: 'unverified', live }; }
  const state = classify(pageId, index.publication, index);
  return { state, live: index.publication, index };
}

function setRobots(value) {
  let m = document.head.querySelector('meta[name="robots"]');
  if (!m) { m = document.createElement('meta'); m.setAttribute('name', 'robots'); document.head.append(m); }
  m.setAttribute('content', value);
}

/** Honest banner when the catalog could not be read: the page is shown, but not as current. */
function unverifiedBanner(root, retry) {
  $('[data-reconcile-note]')?.remove();
  const btn = h('button', { type: 'button', class: 'button button-quiet' }, 'Check again');
  btn.addEventListener('click', retry);
  root.prepend(h('div', { class: 'catalog-status reconcile-note', role: 'status', 'data-reconcile-note': true, 'data-kind': 'info' },
    'We could not check this page against the current catalog just now. It shows an earlier publication and may be out of date. ', btn));
}
const clearBanner = () => $('[data-reconcile-note]')?.remove();

function altLinks(products) {
  return h('p', {}, 'Browse the current catalog: ', h('a', { class: 'text-link', href: '/discover/' }, 'Discover'),
    liveCategories(products).flatMap((c) => [' · ', h('a', { class: 'text-link', href: `/discover/?category=${encodeURIComponent(c)}` }, categoryLabel(c))]));
}

// ---------------------------------------------------------------- category and brand listings
export async function reconcileListing(body) {
  const pageId = body.dataset.publication, scope = body.dataset.listing === 'brand' ? { brand: body.dataset.key } : { category: body.dataset.key };
  const grid = $('.product-grid', body), count = $('[data-count-line]'), lede = $('.catalog-lede');
  const run = async () => {
    const r = await check(pageId);
    if (r.state === 'unverified') { unverifiedBanner(body, run); return; }
    clearBanner();
    if (r.live) watchOnce(r.live.publication_id);
    if (r.state === 'current') return;
    const items = scopeProducts(r.index.products, scope);
    if (count) count.textContent = countLabel(items.length);
    if (items.length) {
      grid.replaceChildren(...items.map((p) => listingCard(p)));
      hydrateImages(grid, items);
      if (scope.brand && items.length < 3) setRobots('noindex, follow');
    } else {
      grid.replaceChildren();
      if (lede) lede.textContent = 'No products are currently published here. They may have been removed from the current selection.';
      grid.after(h('div', { class: 'catalog-status', 'data-reconcile-empty': true, 'data-kind': 'empty', role: 'status' }, h('p', {}, 'There are no products in the current catalog for this page.'), altLinks(r.index.products)));
      setRobots('noindex, follow');
    }
    const fine = $('.fine-print', body);
    if (fine) fine.before(h('p', { class: 'fine-print', 'data-reconcile-note': true }, `Updated from the current catalog. ${publicationNote(r.live, false)}`));
  };
  await run();
}

// ---------------------------------------------------------------- product pages
export async function reconcileProduct(page) {
  const id = page.dataset.productId, pageId = page.dataset.publication;
  const result = { state: 'current', live: null, product: null };
  const run = async () => {
    const r = await check(pageId);
    result.state = r.state; result.live = r.live || null;
    if (r.state === 'unverified') { unverifiedBanner(page, run); return; }
    clearBanner();
    if (r.live) watchOnce(r.live.publication_id);
    if (r.state === 'current') return;
    const p = r.index.products.find((x) => x.product_id === id);
    result.product = p || null;
    const article = $('article', page);
    if (!p) {                       // confirmed: the current catalog was read and this product is not in it
      result.state = 'removed';
      document.title = 'Product no longer in the catalog | DermaPrivate'; setRobots('noindex, follow');
      const similar = alternativesFor(r.index.products, { category: page.dataset.category, brand_id: page.dataset.brand });
      article.replaceChildren(
        h('h1', {}, 'This product is no longer in the published catalog'),
        h('p', {}, 'It may have been removed from the current selection. Its earlier ingredient list and retailer information are not shown here, because they may no longer be current.'),
        altLinks(r.index.products),
        ...(similar.length ? [h('section', { class: 'detail-block detail-wide', 'aria-labelledby': 'rel-h' }, h('h2', { id: 'rel-h' }, 'Similar products in the current catalog'), h('ul', { class: 'product-grid' }, similar.map((x) => listingCard(x))))] : []));
      hydrateImages(article, similar);
      return;
    }
    // Present: show the CURRENT details, read through the same components as the product route.
    const set = (sel, text) => { const el = $(sel, article); if (el) el.textContent = text; };
    set('h1', p.name);
    const brand = $('.product-brand a', article); if (brand) { brand.textContent = p.brand_name; brand.href = `/discover/?brand=${encodeURIComponent(p.brand_id)}`; }
    document.title = `${displayName(p)} ingredients | DermaPrivate`;
    const block = $('section[aria-labelledby="ing-h"]', article);
    try {
      const d = await getDeclaration(p.formulation_id);
      set('.product-meta', `${categoryLabel(p.category)}${d.sizes.length ? ` · ${[...new Set(d.sizes.map((s) => `${s.size_value} ${s.size_unit}`))].join(', ')}` : ''} · United States`);
      block.replaceChildren(h('h2', { id: 'ing-h' }, 'Ingredients'),
        ...(d.declaration ? [h('p', { class: 'declaration' }, d.declaration.declaration_text), d.ingredients.length ? h('ol', { class: 'ingredient-list' }, d.ingredients.map((i) => h('li', {}, i.raw_label))) : null, h('p', { class: 'fine-print' }, `${sourceNote(d)} Always check the label on the package you buy.`)]
          : [h('p', {}, 'The published ingredient declaration for this product is not available.')]).filter(Boolean));
    } catch {                      // the product is current but its ingredient list could not be read: say so, never present the old list as current
      block.prepend(h('p', { class: 'catalog-status', role: 'status', 'data-kind': 'info', 'data-reconcile-note': true }, 'The current ingredient list could not be loaded just now. The list below is from an earlier publication and may be out of date.'));
    }
    const rel = $('[aria-labelledby="rel-h"]', article);
    const fine = [...article.querySelectorAll('p.fine-print')].pop();
    const similar = alternativesFor(r.index.products, p);
    if (similar.length) {
      const sec = rel || h('section', { class: 'detail-block detail-wide', 'aria-labelledby': 'rel-h' });
      sec.replaceChildren(h('h2', { id: 'rel-h' }, 'More to explore'), h('ul', { class: 'product-grid' }, similar.map((x) => listingCard(x))));
      if (!rel) fine?.before(sec);
      hydrateImages(sec, similar);
    } else rel?.remove();
    if (fine) fine.textContent = `Cosmetic information, not a diagnosis or treatment. ${publicationNote(r.live, false)}`;
  };
  await run();
  return result;
}

export { productUrl };
