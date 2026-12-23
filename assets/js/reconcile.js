// Pure helpers (no DOM, no network) used to reconcile a generated static page with the current catalog publication.
// A generated page is "current" only when the publication it was generated from is still the live publication.

/** Products of the current publication that belong on a category or brand listing, in catalog order. */
export function scopeProducts(products, { category, brand } = {}) {
  return products.filter((p) => (!category || p.category === category) && (!brand || p.brand_id === brand));
}

export const countLabel = (n) => `${n} product${n === 1 ? '' : 's'}`;

/** Other current products worth showing instead: same brand first, then same category, never the product itself. */
export function alternativesFor(products, product, limit = 6) {
  const seen = new Set([product && product.product_id]);
  const out = [];
  const take = (list) => { for (const p of list) { if (out.length >= limit) return; if (!seen.has(p.product_id)) { seen.add(p.product_id); out.push(p); } } };
  if (product && product.brand_id) take(products.filter((p) => p.brand_id === product.brand_id));
  if (product && product.category) take(products.filter((p) => p.category === product.category));
  return out;
}

/** Categories present in the current publication, sorted. */
export const liveCategories = (products) => [...new Set(products.map((p) => p.category))].sort();

/**
 * Note: an index served from the session cache is keyed by the publication id the live check just returned, and was stored only after a
 * complete read of that immutable publication, so it is a full, current index (index.stale is false only in that case).
 *
 * Outcome of comparing a static page with the live publication.
 *  current    – same publication: leave the page alone.
 *  changed    – a newer publication was read in full: the page can be reconciled and absence is confirmed.
 *  unverified – the catalog could not be read (or only a cached copy was available): absence is NOT confirmed.
 */
export function classify(pageId, live, index) {
  if (!pageId || !live) return 'unverified';
  if (live.publication_id === pageId) return 'current';
  if (!index || index.stale || !index.publication || !Array.isArray(index.products)) return 'unverified';
  return 'changed';
}

/** The ids a compare view could not find, in the order selected. */
export const missingIds = (ids, found) => ids.filter((id) => !found.some((p) => p.product_id === id));
