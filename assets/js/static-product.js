import { compareStore, MAX_COMPARE } from './ui.js';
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
