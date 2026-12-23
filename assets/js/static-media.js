// Adds published product photos to the pre-generated pages. Names for alt text are read from the page itself.
// Category and brand pages are first reconciled with the current publication (see static-reconcile.js).
import { hydrateImages } from './ui.js';
import { reconcileListing } from './static-reconcile.js';

const listing = document.querySelector('[data-listing][data-publication]');
if (listing) await reconcileListing(listing).catch(() => {});

const text = (el, sel) => el?.querySelector(sel)?.textContent.trim() || '';
const products = [...document.querySelectorAll('.product-media[data-product-id]')].map((box) => {
  const scope = box.closest('.product-card, .product-hero');
  return { product_id: box.dataset.productId, brand_name: text(scope, '.product-brand'), name: text(scope, '.product-name, h1') };
});
hydrateImages(document, products);
