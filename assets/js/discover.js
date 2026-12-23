import { loadIndex, loadStaticIds, searchIngredient, cleanTerm, categoryLabel, watchPublication } from './catalog.js';
import { h, productCard, compareStore, setStatus, publicationNote, errorMessage, hydrateImages, mountAppNotes } from './ui.js';

mountAppNotes();
const PAGE = 24;
const $ = (id) => document.getElementById(id);
const status = $('status'), results = $('results'), pager = $('pager'), note = $('publication-note'), tray = $('compare-tray');
const form = $('filters');

const compare = compareStore((ids, msg) => {
  tray.hidden = ids.length === 0;
  $('compare-count').textContent = `${ids.length} selected`;
  $('compare-go').href = `/compare/?ids=${ids.join(',')}`;
  $('compare-go').toggleAttribute('aria-disabled', ids.length < 2);
  $('compare-go').classList.toggle('is-disabled', ids.length < 2);
  if (msg) setStatus($('compare-msg'), msg, 'info'); else setStatus($('compare-msg'), '');
});
$('compare-clear').addEventListener('click', () => { compare.clear(); render(); });

let index = null;
let staticIds = null;
let excludeMatch = null; // same shape, for the ingredient to leave out
let ingredientMatch = null; // { term, formulationIds, truncated } for the current ingredient term
let controller = null;

const state = () => {
  const p = new URLSearchParams(location.search);
  return { q: p.get('q') || '', category: p.get('category') || '', brand: p.get('brand') || '', ingredient: p.get('ingredient') || '', exclude: p.get('exclude') || '', page: Math.max(1, Number(p.get('page')) || 1) };
};
function pushState(s, replace) {
  const p = new URLSearchParams();
  for (const k of ['q', 'category', 'brand', 'ingredient', 'exclude']) if (s[k]) p.set(k, s[k]);
  if (s.page > 1) p.set('page', String(s.page));
  const url = `${location.pathname}${p.toString() ? `?${p}` : ''}`;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
}

function fillFilters(products, s) {
  const cats = [...new Set(products.map((p) => p.category))].sort();
  const brands = new Map(products.map((p) => [p.brand_id, p.brand_name]));
  const cat = $('category'); cat.replaceChildren(h('option', { value: '' }, 'All categories'), ...cats.map((c) => h('option', { value: c }, categoryLabel(c))));
  const br = $('brand'); br.replaceChildren(h('option', { value: '' }, 'All brands'), ...[...brands].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => h('option', { value: id }, n)));
  $('q').value = s.q; cat.value = s.category; br.value = s.brand; $('ingredient').value = s.ingredient; $('exclude').value = s.exclude;
}

async function render() {
  if (controller) { controller.abort(); controller = null; } // any render supersedes a search still in flight, so a late answer can never overwrite newer results
  const s = state();
  const q = cleanTerm(s.q).toLowerCase();
  let list = index.products.filter((p) =>
    (!s.category || p.category === s.category) && (!s.brand || p.brand_id === s.brand) &&
    (!q || `${p.brand_name} ${p.name}`.toLowerCase().includes(q)));
  let truncated = false;
  const ing = cleanTerm(s.ingredient);
  if (ing.length >= 2) {
    if (!ingredientMatch || ingredientMatch.term !== ing) {
      controller = new AbortController();
      setStatus(status, 'Searching ingredient lists…', 'loading');
      try { ingredientMatch = { term: ing, ...(await searchIngredient(ing, controller.signal)) }; }
      catch (e) { if (e && e.name === 'AbortError') return; setStatus(status, errorMessage(e), 'error'); results.replaceChildren(); pager.replaceChildren(); return; }
    }
    list = list.filter((p) => ingredientMatch.formulationIds.has(p.formulation_id));
    truncated = ingredientMatch.truncated;
  } else if (s.ingredient) {
    setStatus(status, 'Enter at least two letters to search ingredients.', 'info');
  }
  const exc = cleanTerm(s.exclude);
  let excludeIncomplete = false;
  if (exc.length >= 2) {
    if (!excludeMatch || excludeMatch.term !== exc) {
      controller = new AbortController();
      setStatus(status, 'Checking ingredient lists…', 'loading');
      try { excludeMatch = { term: exc, ...(await searchIngredient(exc, controller.signal, { maxRows: 12000 })) }; }
      catch (e) { if (e && e.name === 'AbortError') return; setStatus(status, errorMessage(e), 'error'); results.replaceChildren(); pager.replaceChildren(); return; }
    }
    list = list.filter((p) => !excludeMatch.formulationIds.has(p.formulation_id));
    excludeIncomplete = excludeMatch.truncated;
  } else if (s.exclude) {
    setStatus(status, 'Enter at least two letters to leave an ingredient out.', 'info');
  }
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const page = Math.min(s.page, pages);
  const slice = list.slice((page - 1) * PAGE, page * PAGE);
  results.replaceChildren(...slice.map((p) => productCard(p, compare, staticIds)));
  hydrateImages(results, slice);
  if (!list.length) setStatus(status, 'No products match these filters. Try a shorter search or clear a filter.', 'empty');
  else setStatus(status, `${list.length} product${list.length === 1 ? '' : 's'}${page > 1 || pages > 1 ? ` · page ${page} of ${pages}` : ''}${truncated ? ' · ingredient matches were capped; narrow the search for a complete list' : ''}${exc.length >= 2 ? ` · leaving out "${exc}"${excludeIncomplete ? '. That check was cut short, so some products containing it may still be listed' : ''}` : ''}`, 'ok');
  pager.replaceChildren();
  if (pages > 1) {
    const go = (n) => { const t = state(); t.page = n; pushState(t); render(); window.scrollTo({ top: 0 }); };
    pager.append(
      h('button', { type: 'button', class: 'button button-quiet', disabled: page <= 1, 'aria-label': 'Previous page' }, 'Previous'),
      h('span', { class: 'pager-pos' }, `Page ${page} of ${pages}`),
      h('button', { type: 'button', class: 'button button-quiet', disabled: page >= pages, 'aria-label': 'Next page' }, 'Next'));
    pager.firstChild.addEventListener('click', () => go(page - 1));
    pager.lastChild.addEventListener('click', () => go(page + 1));
  }
  compare.ids(); tray.hidden = compare.ids().length === 0;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  pushState({ q: $('q').value, category: $('category').value, brand: $('brand').value, ingredient: $('ingredient').value, exclude: $('exclude').value, page: 1 });
  render();
});
$('reset').addEventListener('click', () => { history.pushState(null, '', location.pathname); fillFilters(index.products, state()); render(); });
for (const id of ['category', 'brand']) $(id).addEventListener('change', () => form.requestSubmit());
window.addEventListener('popstate', () => { fillFilters(index.products, state()); render(); });

async function start() {
  setStatus(status, 'Loading the catalog…', 'loading');
  try { index = await loadIndex(); }
  catch (e) {
    setStatus(status, errorMessage(e), 'error');
    const retry = h('button', { type: 'button', class: 'button' }, 'Try again');
    retry.addEventListener('click', () => location.reload());
    pager.replaceChildren(retry);
    return;
  }
  staticIds = await loadStaticIds(index.publication.publication_id);
  if (!index.stale) watchPublication(index.publication.publication_id);
  note.textContent = publicationNote(index.publication, index.stale);
  fillFilters(index.products, state());
  await render();
}
start();
