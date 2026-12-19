#!/usr/bin/env node
// Local owner preview. Render publishes the repo root, so this file is also served there as inert static text (it holds no secret and is never linked or run).
// Serves the repo, proxies read-only catalog requests to the published Supabase project, and answers the gated commercial
// views (offers, category counts, destinations) and product images with CLEARLY LABELLED SAMPLE DATA so the shopping UI can
// be inspected before real data exists. Sample data is generated in memory here; it is never written into the repo.
//   node scripts/preview-server.mjs [--port 8750] [--lan]
// Default binds 127.0.0.1 only. --lan binds all interfaces so a phone on the same Wi-Fi can open it. Stop with Ctrl+C.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const PORT = Number(args[args.indexOf('--port') + 1]) || 8750;
const LAN = args.includes('--lan');
const noSample = args.includes('--no-sample');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };

const cfgSrc = await readFile(path.join(root, 'assets/js/catalog-config.js'), 'utf8');
const UPSTREAM = /CATALOG_URL\s*=\s*'([^']+)'/.exec(cfgSrc)[1].replace(/\/$/, '');
const KEY = /CATALOG_KEY\s*=\s*'([^']+)'/.exec(cfgSrc)[1];
const READ_TABLES = new Set(['publication', 'capability_products', 'declarations', 'ingredients', 'variants']);
const SAMPLE_TABLES = new Set(['product_images', 'offers', 'category_publisher_counts', 'category_destinations', 'category_featured']);

async function upstream(table, query) {
  const r = await fetch(`${UPSTREAM}/rest/v1/${table}?${query}`, { headers: { apikey: KEY, 'accept-profile': 'catalog_public' } });
  if (!r.ok) throw new Error(`upstream ${table} ${r.status}`);
  return r.json();
}
// Sample dataset: deterministic (sorted by product id), built from the REAL published products and publication id.
const pub = (await upstream('publication', 'select=publication_id&limit=1'))[0].publication_id;
let all = [];
for (let off = 0; ; off += 1000) { const rows = await upstream('capability_products', `select=product_id,name,brand_name,category&market_code=eq.US&ingredient_eligible=eq.true&order=product_id.asc&limit=1000&offset=${off}`); all = all.concat(rows); if (rows.length < 1000) break; }
const RETAILERS = [['sample-retailer-a', 'Sample Retailer A'], ['sample-retailer-b', 'Sample Retailer B'], ['sample-retailer-c', 'Sample Retailer C']];
const sampleProducts = all.filter((_, i) => i % 10 !== 9); // sample offers for 9 in 10 products; the rest show the unavailable state
const imageIds = new Set(all.filter((_, i) => i % 2 === 0).map((p) => p.product_id));
const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
const priceOf = (id, r) => Math.round((8 + (parseInt(id.slice(0, 6), 16) % 4200) / 100 + r * 1.75) * 100) / 100;
function offersFor(id, host) {
  const idx = sampleProducts.findIndex((p) => p.product_id === id); if (idx < 0) return [];
  return RETAILERS.filter((_, r) => (idx + r) % 3 !== 0 || r === 0).map(([rid, name], r) => {
    const price = priceOf(id, r);
    return { publication_id: pub, offer_id: `sample-${id}-${rid}`, product_id: id, retailer_id: rid, retailer_name: name, network: 'awin', destination_url: `http://${host}/__sample/destination?r=${rid}`, currency: 'USD', price_amount: r === 2 ? null : price, sale_price_amount: (idx + r) % 5 === 0 ? Math.round(price * 80) / 100 : null, sale_valid_from: null, sale_valid_to: null, observed_at: hoursAgo(2 + r), expires_at: null, market_code: 'US', availability: 'in_stock' };
  });
}
function countsFor() {
  const m = new Map();
  for (const p of sampleProducts) for (const o of offersFor(p.product_id, 'x')) { const k = `${o.retailer_id}|${p.category}`; m.set(k, (m.get(k) || 0) + 1); }
  return [...m].map(([k, n]) => { const [rid, cat] = k.split('|'); return { market_code: 'US', category: cat, retailer_id: rid, retailer_name: RETAILERS.find((r) => r[0] === rid)[1], currency: 'USD', product_count: n, publication_id: pub, network: 'awin', link_verified_at: hoursAgo(3), link_expires_at: null }; });
}
const BANNER = `<div id="dp-sample-banner" role="note" style="position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#1f3d2f;color:#fff;font:600 13px/1.3 system-ui,sans-serif;padding:8px 12px;text-align:center">Local preview with SAMPLE retailers, prices and images. Not real offers. The real catalog products are real.</div>`;
const imageSvg = (id) => { const h = parseInt(id.slice(0, 4), 16) % 360; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><rect width="400" height="500" fill="hsl(${h} 25% 90%)"/><rect x="150" y="110" width="100" height="280" rx="18" fill="hsl(${h} 30% 68%)"/><rect x="170" y="70" width="60" height="50" rx="8" fill="hsl(${h} 30% 50%)"/><text x="200" y="460" text-anchor="middle" font-family="sans-serif" font-size="20" fill="hsl(${h} 30% 30%)">Sample image</text></svg>`; };

function send(res, code, body, type = 'text/plain; charset=utf-8', extra = {}) { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...extra }); res.end(body); }
const json = (res, v) => send(res, 200, JSON.stringify(v), 'application/json');

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'read-only preview');
    const url = new URL(req.url, 'http://x'); const host = req.headers.host || `127.0.0.1:${PORT}`;
    const p = decodeURIComponent(url.pathname);
    if (p.startsWith('/rest/v1/')) {
      const table = p.slice('/rest/v1/'.length);
      if (SAMPLE_TABLES.has(table)) {
        if (noSample) return json(res, []);
        const q = url.searchParams;
        if (table === 'product_images') { const ids = decodeURIComponent((q.get('product_id') || '')).replace(/^in\.\(|\)$/g, '').split(',').filter((x) => imageIds.has(x)); return json(res, ids.map((id) => ({ product_id: id, variant_id: null, position: 0, image_url: `http://${host}/__sample/image/${id}.svg`, image_source: 'sample', rights_status: 'display_only', verified_at: hoursAgo(5), rights_expires_at: null }))); }
        if (table === 'offers') { const id = (q.get('product_id') || '').replace(/^eq\./, ''); return json(res, offersFor(id, host)); }
        if (table === 'category_publisher_counts') { const cat = (q.get('category') || '').replace(/^eq\./, ''); return json(res, countsFor().filter((r) => !cat || r.category === cat)); }
        if (table === 'category_destinations') { const cat = (q.get('category') || '').replace(/^eq\./, ''); return json(res, RETAILERS.map(([rid]) => ({ market_code: 'US', category: cat, retailer_id: rid, publication_id: pub, destination_url: `http://${host}/__sample/destination?r=${rid}&c=${encodeURIComponent(cat)}`, network: 'awin', link_verified_at: hoursAgo(3), link_expires_at: null }))); }
        return json(res, []);
      }
      if (!READ_TABLES.has(table)) return send(res, 404, 'unknown table');
      const r = await fetch(`${UPSTREAM}/rest/v1/${table}${url.search}`, { headers: { apikey: KEY, 'accept-profile': 'catalog_public' } });
      let body = await r.text();
      return send(res, r.status, body, 'application/json');
    }
    if (p.startsWith('/__sample/image/')) return send(res, 200, imageSvg(path.basename(p, '.svg')), 'image/svg+xml');
    if (p === '/__sample/destination') return send(res, 200, `<!doctype html><meta charset="utf-8"><title>Sample destination</title><body style="font:16px system-ui;padding:2rem"><h1>Sample retailer destination</h1><p>This is a local preview stand-in. In production this would be a tracked affiliate link to a real retailer.</p><p><a href="javascript:history.back()">Back</a></p>`, 'text/html; charset=utf-8');
    if (p === '/assets/js/catalog-config.js') {
      let s = cfgSrc.replace(/COMMERCIAL_ENABLED\s*=\s*false/, 'COMMERCIAL_ENABLED = true').replace(/PREVIEW_ALLOW_HTTP\s*=\s*false/, 'PREVIEW_ALLOW_HTTP = true')
        .replace(/CATALOG_URL\s*=\s*'[^']+'/, `CATALOG_URL = location.origin`).replace(/AFFILIATE_HOSTS\s*=\s*\[[^\]]*\]/, 'AFFILIATE_HOSTS = [location.hostname]');
      if (noSample) s = s.replace(/COMMERCIAL_ENABLED = true/, 'COMMERCIAL_ENABLED = false');
      return send(res, 200, s, 'text/javascript');
    }
    let file = path.join(root, p); if (!file.startsWith(root + path.sep) && file !== root) return send(res, 403, 'forbidden');
    const rel = path.relative(root, file);
    if (/^(\.git|tests|scripts|node_modules)(\/|$)/.test(rel) || rel.startsWith('.')) return send(res, 404, 'not found');
    let st = await stat(file).catch(() => null);
    if (st?.isDirectory()) { file = path.join(file, 'index.html'); st = await stat(file).catch(() => null); }
    if (!st) return send(res, 404, '<!doctype html><title>Not found</title><h1>Not found</h1>', 'text/html; charset=utf-8');
    let buf = await readFile(file); const type = MIME[path.extname(file)] || 'application/octet-stream';
    if (type.startsWith('text/html') && !noSample) buf = Buffer.from(buf.toString('utf8').replace('</body>', `${BANNER}</body>`));
    send(res, 200, buf, type);
  } catch (e) { send(res, 502, `preview error: ${e.message}`); }
});
server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`DermaPrivate preview: http://127.0.0.1:${PORT}/`);
  if (LAN) for (const list of Object.values(networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) console.log(`On your local network (same Wi-Fi): http://${n.address}:${PORT}/`);
  console.log('Sample retailers, prices and images are labelled and exist only in this preview. Ctrl+C to stop.');
});
