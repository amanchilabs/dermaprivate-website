import { compareStore, MAX_COMPARE, productMedia, hydrateImages } from './ui.js';
import { getPublication, loadIndex } from './catalog.js';
import { commercialEnabled } from './commercial.js';
import { hydrateWhereToBuy } from './where-to-buy.js';
const btn = document.querySelector('[data-compare]');
if (btn) {
  const id = btn.dataset.compare, note = document.getElementById('compare-note'), link = document.getElementById('compare-link');
  const store = compareStore();
  const sync = () => { btn.textContent = store.has(id) ? 'Added to compare' : 'Add to compare'; link.hidden = store.ids().length === 0; link.href = `/compare/?ids=${store.ids().join(',')}`; };
  btn.addEventListener('click', () => {
    if (!store.has(id) && store.ids().length >= MAX_COMPARE) { note.textContent = `You can compare up to ${MAX_COMPARE} products.`; return; }
    note.textContent = ''; if (!store.has(id)) store.toggle(id); sync();
  });
  sync();
}

// Commercial data is runtime-only and off until enabled: the static page never contains prices or links.
if (commercialEnabled()) {
  const sec = document.getElementById('where-to-buy');
  const id = document.querySelector('[data-product-id]')?.dataset.productId;
  try { const [pub, idx] = await Promise.all([getPublication(), loadIndex()]); await hydrateWhereToBuy(sec, id, pub.publication_id, idx.products.find((x) => x.product_id === id)?.category); } catch { /* keeps the honest static text */ }
}

// Product photo: shown only when the published catalog supplies an image_url on an approved host. Original image, never altered.
{
  const slot = document.querySelector('.product-media-lg');
  const id = document.querySelector('[data-product-id]')?.dataset.productId;
  if (slot && id) {
    try {
      const p = (await loadIndex()).products.find((x) => x.product_id === id);
      if (p) { const m = productMedia(p, { eager: true }); m.classList.add('product-media-lg'); slot.replaceWith(m); await hydrateImages(m.parentElement, [p], { eager: true }); }
    } catch { /* keeps the category illustration */ }
  }
}
