import './static-media.js';
import { compareStore, MAX_COMPARE, compareGuidance, mountAppNotes } from './ui.js';
import { getPublication, loadIndex } from './catalog.js';
import { commercialEnabled } from './commercial.js';
import { hydrateWhereToBuy } from './where-to-buy.js';
mountAppNotes();
const btn = document.querySelector('[data-compare]');
if (btn) {
  const id = btn.dataset.compare, note = document.getElementById('compare-note'), link = document.getElementById('compare-link');
  const store = compareStore();
  const sync = () => { btn.textContent = store.has(id) ? 'Remove from compare' : 'Add to compare'; const n = store.ids().length; link.hidden = n < 2; link.textContent = `Compare ${n} products`; link.href = `/compare/?ids=${store.ids().join(',')}`; };
  btn.addEventListener('click', () => {
    if (!store.has(id) && store.ids().length >= MAX_COMPARE) { note.textContent = `You can compare up to ${MAX_COMPARE} products.`; return; }
    const had = store.has(id); store.toggle(id); sync(); note.textContent = (had ? 'Removed from comparison. ' : 'Added to comparison. ') + compareGuidance(store.ids().length);
  });
  sync(); if (store.ids().length) note.textContent = compareGuidance(store.ids().length);
}

// Commercial data is runtime-only and off until enabled: the static page never contains prices or links.
if (commercialEnabled()) {
  const sec = document.getElementById('where-to-buy');
  const id = document.querySelector('[data-product-id]')?.dataset.productId;
  try { const [pub, idx] = await Promise.all([getPublication(), loadIndex()]); await hydrateWhereToBuy(sec, id, pub.publication_id, idx.products.find((x) => x.product_id === id)?.category); } catch { /* keeps the honest static text */ }
}
