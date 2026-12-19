import { getPublication, categoryLabel } from './catalog.js';
import { h, setStatus } from './ui.js';
import { preferredFirst, isPreferred, clearPreferred, preferredRetailers } from './prefs.js';
import { commercialEnabled, loadRetailerCounts, ago } from './commercial.js';
import { toggleButton } from './retailer-ui.js';

const $ = (id) => document.getElementById(id);
const status = $('retailers-status'), list = $('retailers');
async function start() {
  if (!commercialEnabled()) { setStatus(status, 'Retailer pages are not available yet. We do not show retailers or links until they are current and approved for this website.', 'info'); $('prefs-box').hidden = true; return; }
  setStatus(status, 'Loading retailers…', 'loading');
  let pub, res;
  try { pub = await getPublication(); res = await loadRetailerCounts(pub.publication_id); } catch { setStatus(status, 'Retailer information could not be loaded right now. Please try again later.', 'error'); return; }
  if (res.state !== 'ok') { setStatus(status, res.state === 'stale' ? 'Retailer information was last checked too long ago to show. It will appear again when it is refreshed.' : 'Current retailer information is not available right now.', 'info'); return; }
  const byRetailer = new Map();
  for (const r of res.rows) { const e = byRetailer.get(r.retailer_id) || { id: r.retailer_id, name: r.retailer_name, cats: [], verified: r.link_verified_at }; e.cats.push([r.category, r.product_count]); if (Date.parse(r.link_verified_at) < Date.parse(e.verified)) e.verified = r.link_verified_at; byRetailer.set(r.retailer_id, e); }
  const render = () => {
    const rows = preferredFirst([...byRetailer.values()].sort((a, b) => a.name.localeCompare(b.name)), (e) => e.id);
    setStatus(status, `${rows.length} retailer${rows.length === 1 ? '' : 's'}.`, 'ok');
    list.replaceChildren(...rows.map((e) => h('li', { class: 'retailer-card' },
      h('span', { class: 'retailer-mark', 'aria-hidden': 'true' }, e.name.trim().charAt(0).toUpperCase()),
      h('div', { class: 'retailer-main' }, h('h2', { class: 'retailer-name' }, e.name),
        h('ul', { class: 'cat-links' }, e.cats.sort((a, b) => a[0].localeCompare(b[0])).map(([c, n]) => h('li', {}, h('a', { class: 'chip-link', href: `/explore/?category=${encodeURIComponent(c)}` }, `${categoryLabel(c)} (${n})`)))),
        h('p', { class: 'fine-print' }, `Oldest check ${ago(e.verified)}.`)),
      h('div', { class: 'retailer-actions' }, toggleButton(e.id, e.name, render)))));
    $('prefs-count').textContent = `${preferredRetailers().length} preferred`;
  };
  $('prefs-clear').addEventListener('click', () => { clearPreferred(); setStatus($('pref-note'), 'Preferred retailers cleared from this device.', 'ok'); render(); });
  render();
}
start();
