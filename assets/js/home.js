import { loadIndex, loadStaticIds, categoryLabel, watchPublication } from './catalog.js';
import { h, productMedia, productHref, setStatus, hydrateImages } from './ui.js';
import { brandPath } from './slug.js';

// Homepage sections derived from the published catalog. If the catalog is unreachable the static homepage stands on its own.
const sel = document.getElementById('home-selection'), status = document.getElementById('selection-status'), brands = document.getElementById('brand-chips');
if (sel) {
  setStatus(status, 'Loading a selection…', 'loading');
  try {
    const idx = await loadIndex();
    const staticIds = await loadStaticIds(idx.publication.publication_id);
    if (!idx.stale) watchPublication(idx.publication.publication_id);
    // Deterministic per publication: one product from each of up to 6 categories, chosen by a stable hash, never by popularity or sales.
    const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const byCat = new Map();
    for (const p of idx.products) { if (!byCat.has(p.category)) byCat.set(p.category, []); byCat.get(p.category).push(p); }
    const picks = [...byCat.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 6)
      .map(([, list]) => [...list].sort((a, b) => hash(idx.publication.publication_id + a.product_id) - hash(idx.publication.publication_id + b.product_id))[0]);
    sel.replaceChildren(...picks.map((p) => h('li', { class: 'product-card' },
      productMedia(p), h('p', { class: 'product-brand' }, p.brand_name),
      h('h3', { class: 'product-name' }, h('a', { href: productHref(p, staticIds) }, p.name)), h('p', { class: 'product-meta' }, categoryLabel(p.category)))));
    setStatus(status, '');
    hydrateImages(sel, picks);
    if (brands) {
      const counts = new Map();
      for (const p of idx.products) { const b = counts.get(p.brand_id) || { brand_id: p.brand_id, brand_name: p.brand_name, n: 0 }; b.n++; counts.set(p.brand_id, b); }
      const top = [...counts.values()].sort((a, b) => b.n - a.n || a.brand_name.localeCompare(b.brand_name)).slice(0, 14).sort((a, b) => a.brand_name.localeCompare(b.brand_name));
      const known = staticIds ? (b) => brandPath(b) : (b) => `/discover/?brand=${encodeURIComponent(b.brand_id)}`;
      brands.prepend(...top.map((b) => h('li', {}, h('a', { class: 'chip-link', href: known(b) }, `${b.brand_name} (${b.n})`))));
    }
  } catch { setStatus(status, 'The catalog selection could not be loaded right now. Discover has the full catalog.', 'info'); }
}
