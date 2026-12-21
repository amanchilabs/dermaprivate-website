import { getProducts, getDeclaration, getPublication, loadStaticIds, isUuid, categoryLabel } from './catalog.js';
import { displayName, productPath } from './slug.js';
import { hydrateWhereToBuy } from './where-to-buy.js';
import { h, setStatus, errorMessage, publicationNote, compareStore, MAX_COMPARE, compareGuidance, productMedia, hydrateImages, appNote } from './ui.js';

const $ = (id) => document.getElementById(id);
const status = $('status'), body = $('product');

function setMeta(name, value, attr = 'name') {
  let m = document.head.querySelector(`meta[${attr}="${name}"]`);
  if (!m) { m = document.createElement('meta'); m.setAttribute(attr, name); document.head.append(m); }
  m.setAttribute('content', value);
}

async function start() {
  const id = new URLSearchParams(location.search).get('id');
  if (!isUuid(id)) { setStatus(status, 'This product link is not valid. Browse Discover to find a product.', 'empty'); return; }
  setStatus(status, 'Loading product…', 'loading');
  try {
    const [[p], publication] = await Promise.all([getProducts([id]), getPublication().catch(() => null)]);
    if (!p) { setStatus(status, 'We could not find that product in the published catalog. It may have been removed.', 'empty'); return; }
    const d = await getDeclaration(p.formulation_id);
    const title = `${displayName(p)} — ingredients | DermaPrivate`;
    document.title = title;
    const desc = `${p.brand_name} ${p.name}: the published ingredient declaration for this ${categoryLabel(p.category).toLowerCase()}, as a reviewed transcription.`;
    setMeta('description', desc); setMeta('og:title', title, 'property'); setMeta('og:description', desc, 'property');
    const staticIds = publication ? await loadStaticIds(publication.publication_id) : null;
    const canon = staticIds && staticIds.has(p.product_id) ? `https://www.dermaprivate.app${productPath(p)}` : `https://www.dermaprivate.app/product/?id=${p.product_id}`;
    document.head.querySelector('link[rel="canonical"]').setAttribute('href', canon); setMeta('og:url', canon, 'property');
    $('crumb-name').textContent = p.name;

    const compare = compareStore();
    const addBtn = h('button', { type: 'button', class: 'button button-quiet' }, compare.has(p.product_id) ? 'Remove from compare' : 'Add to compare');
    const cNote = h('p', { id: 'compare-note', class: 'catalog-status', role: 'status', 'aria-live': 'polite' }, compareGuidance(compare.ids().length));
    const cLink = h('a', { id: 'compare-link', class: 'text-link', href: '/compare/', hidden: true }, 'Compare products');
    const syncC = () => { const n = compare.ids().length; cLink.hidden = n < 2; cLink.textContent = `Compare ${n} products`; cLink.href = `/compare/?ids=${compare.ids().join(',')}`; addBtn.textContent = compare.has(p.product_id) ? 'Remove from compare' : 'Add to compare'; };
    addBtn.addEventListener('click', () => {
      if (!compare.has(p.product_id) && compare.ids().length >= MAX_COMPARE) { cNote.textContent = `You can compare up to ${MAX_COMPARE} products.`; return; }
      const had = compare.has(p.product_id); compare.toggle(p.product_id); syncC();
      cNote.textContent = (had ? 'Removed from comparison. ' : 'Added to comparison. ') + compareGuidance(compare.ids().length);
    });
    syncC();

    const media = productMedia(p, { eager: true }); media.classList.add('product-media-lg');
    body.replaceChildren(
      media,
      h('p', { class: 'product-brand' }, p.brand_name),
      h('h1', {}, p.name),
      h('p', { class: 'product-meta' }, categoryLabel(p.category), d.sizes.length ? ` · ${[...new Set(d.sizes.map((s) => `${s.size_value} ${s.size_unit}`))].join(', ')}` : '', ' · United States'),
      h('div', { class: 'product-actions' }, addBtn, cLink), cNote,
      h('section', { class: 'detail-block', 'aria-labelledby': 'ing-h' },
        h('h2', { id: 'ing-h' }, 'Ingredients'),
        d.declaration ? [
          h('p', { class: 'declaration' }, d.declaration.declaration_text),
          d.ingredients.length ? h('ol', { class: 'ingredient-list' }, d.ingredients.map((i) => h('li', {}, i.raw_label))) : null,
          h('p', { class: 'fine-print' }, `Source: ${d.declaration.source_name || 'DermaPrivate reviewer verification'}${d.declaration.license_ref ? ` (${d.declaration.license_ref})` : ''}. Ingredient order is as declared. No verification date is shown because the catalog does not record one for this product.`),
        ] : h('p', {}, 'The published ingredient declaration for this product is not available.')),
      h('section', { class: 'detail-block', 'aria-labelledby': 'buy-h', id: 'where-to-buy' },
        h('h2', { id: 'buy-h' }, 'Where to buy'),
        h('div', { 'data-wtb-body': true }, h('p', {}, 'Retailer offers are not available yet. We show prices and retailer links only when they are current and approved, and we do not show them otherwise.'))),
      appNote('product'),
      h('p', { class: 'fine-print' }, publicationNote(publication, false), ' Cosmetic information, not a diagnosis or treatment. Always check the label on the package you buy.'));
    setStatus(status, '');
    hydrateImages(body, [p], { eager: true });
    if (publication) hydrateWhereToBuy(document.getElementById('where-to-buy'), p.product_id, publication.publication_id, p.category);
  } catch (e) { setStatus(status, errorMessage(e), 'error'); }
}
start();
