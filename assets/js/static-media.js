// Adds published product photos to the pre-generated pages. Names for alt text are read from the page itself.
import { hydrateImages } from './ui.js';

const text = (el, sel) => el?.querySelector(sel)?.textContent.trim() || '';
const products = [...document.querySelectorAll('.product-media[data-product-id]')].map((box) => {
  const scope = box.closest('.product-card, .product-hero');
  return { product_id: box.dataset.productId, brand_name: text(scope, '.product-brand'), name: text(scope, '.product-name, h1') };
});
hydrateImages(document, products);
