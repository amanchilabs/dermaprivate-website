// Shared by the browser and scripts/generate-static.mjs so a product always maps to the same stable URL.
export const slugify = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '') || 'item';
/** Authoritative identity is the first 8 hex characters of the catalog UUID; the readable part may change, the id may not. */
export const idKey = (uuid) => String(uuid).replace(/-/g, '').slice(0, 8);
/** Brand and name for display; the brand is not repeated when the product name already starts with it. */
export const displayName = (p) => (String(p.name).toLowerCase().startsWith(String(p.brand_name).toLowerCase()) ? p.name : `${p.brand_name} ${p.name}`);
export const productPath = (p) => `/products/${slugify(displayName(p))}-${idKey(p.product_id)}/`;
export const brandPath = (b) => `/brands/${slugify(b.brand_name)}-${idKey(b.brand_id)}/`;
export const categoryPath = (c) => `/category/${slugify(c)}/`;
