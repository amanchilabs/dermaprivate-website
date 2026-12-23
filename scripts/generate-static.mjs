#!/usr/bin/env node
// Static page generator for DermaPrivate: product, category and brand pages from the published catalog.
// No dependencies, deterministic output, reads only the anonymous catalog_public views (publishable key).
//
//   node scripts/generate-static.mjs                       fetch the live catalog and (re)write generated pages
//   node scripts/generate-static.mjs --save-snapshot f.json also keep the fetched data (for review/replay)
//   node scripts/generate-static.mjs --snapshot f.json      generate from a saved snapshot, no network
//   node scripts/generate-static.mjs --check                exit 1 if generated files differ from what would be written
//
// Commercial data (offers, prices, tracked links, availability, retailer counts) is never generated: it goes stale.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { slugify, idKey, displayName, productPath, brandPath, categoryPath } from '../assets/js/slug.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://www.dermaprivate.app';
const MARK = '<meta name="dp-generated" content="1">';
const OWNED = ['products', 'category', 'brands'];
const MAX_PAGES = 60;

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const PLURAL = { cleanser: 'Cleansers', serum: 'Serums', moisturizer: 'Moisturizers', sunscreen: 'Sunscreens', toner: 'Toners', exfoliant: 'Exfoliants', face_mask: 'Face masks' };
const label = (c) => { const t = String(c).replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const plural = (c) => PLURAL[c] || `${label(c)} products`;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---------- data ----------
async function fetchAll(table, query, cfg) {
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetch(`${cfg.url}/rest/v1/${table}?${query}&limit=1000&offset=${page * 1000}`, {
      headers: { apikey: cfg.key, 'accept-profile': 'catalog_public', accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${table}: HTTP ${res.status}`);
    const chunk = await res.json();
    rows.push(...chunk);
    if (chunk.length < 1000) return rows;
  }
  throw new Error(`${table}: more than ${MAX_PAGES * 1000} rows; refusing to continue`);
}

export async function fetchSnapshot() {
  const cfgSrc = readFileSync(path.join(root, 'assets/js/catalog-config.js'), 'utf8');
  const cfg = { url: cfgSrc.match(/CATALOG_URL\s*=\s*'([^']+)'/)[1], key: cfgSrc.match(/CATALOG_KEY\s*=\s*'([^']+)'/)[1] };
  if (!/^sb_publishable_/.test(cfg.key) && !/"role":"anon"/.test(Buffer.from(cfg.key.split('.')[1] || '', 'base64url').toString())) throw new Error('Refusing to run with a non-publishable key.');
  const [pub] = await fetchAll('publication', 'select=publication_id,content_version,schema_version,published_at', cfg);
  const products = await fetchAll('capability_products', 'select=product_id,brand_id,brand_name,name,category,formulation_id,publication_id&market_code=eq.US&ingredient_eligible=eq.true&order=product_id.asc', cfg);
  const declarations = await fetchAll('declarations', 'select=formulation_id,declaration_text,source_name,license_ref&order=formulation_id.asc', cfg);
  const ingredients = await fetchAll('ingredients', 'select=formulation_id,ordinal,raw_label&order=formulation_id.asc,ordinal.asc', cfg);
  const variants = await fetchAll('variants', 'select=formulation_id,size_value,size_unit&market_code=eq.US&order=formulation_id.asc,size_value.asc', cfg);
  return { publication: pub, products, declarations, ingredients, variants };
}

export function prepare(snap) {
  const decl = new Map(snap.declarations.map((d) => [d.formulation_id, d]));
  const ing = new Map(); for (const i of snap.ingredients) { if (!ing.has(i.formulation_id)) ing.set(i.formulation_id, []); ing.get(i.formulation_id).push(i); }
  const sizes = new Map(); for (const v of snap.variants) if (v.size_value && v.size_unit) { if (!sizes.has(v.formulation_id)) sizes.set(v.formulation_id, new Set()); sizes.get(v.formulation_id).add(`${v.size_value} ${v.size_unit}`); }
  // Only products with a published declaration get a page; the same product id never yields two pages.
  const seen = new Set();
  const products = snap.products.filter((p) => decl.has(p.formulation_id) && !seen.has(p.product_id) && seen.add(p.product_id))
    .map((p) => ({ ...p, declaration: decl.get(p.formulation_id), ingredients: (ing.get(p.formulation_id) || []).sort((a, b) => a.ordinal - b.ordinal), sizes: [...(sizes.get(p.formulation_id) || [])].sort(byText) }))
    .sort((a, b) => byText(a.brand_name, b.brand_name) || byText(a.name, b.name) || byText(a.product_id, b.product_id));
  const keys = new Map(); for (const p of products) { const k = productPath(p); if (keys.has(k)) throw new Error(`Duplicate canonical path ${k}`); keys.set(k, p.product_id); }
  const brands = new Map(); for (const p of products) { if (!brands.has(p.brand_id)) brands.set(p.brand_id, { brand_id: p.brand_id, brand_name: p.brand_name, products: [] }); brands.get(p.brand_id).products.push(p); }
  const categories = new Map(); for (const p of products) { if (!categories.has(p.category)) categories.set(p.category, []); categories.get(p.category).push(p); }
  return { publication: snap.publication, products, brands: [...brands.values()].sort((a, b) => byText(a.brand_name, b.brand_name) || byText(a.brand_id, b.brand_id)), categories: [...categories.entries()].sort((a, b) => byText(a[0], b[0])) };
}

// ---------- pages ----------
function chrome() {
  const home = readFileSync(path.join(root, 'index.html'), 'utf8');
  return { header: home.match(/  <a class="skip-link"[\s\S]*?<\/header>\n/)[0], footer: home.match(/  <footer class="site-footer">[\s\S]*?<\/footer>\n/)[0] };
}
const page = (c, { route, title, desc, robots, main, ld, scripts }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${MARK}
  <meta name="theme-color" content="#fbfaf5">
  <meta name="description" content="${esc(desc)}">
${robots ? `  <meta name="robots" content="${robots}">\n` : ''}  <meta property="og:type" content="website">
  <meta property="og:site_name" content="DermaPrivate">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:url" content="${SITE}${route}">
  <meta name="twitter:card" content="summary">
  <link rel="canonical" href="${SITE}${route}">
  <link rel="icon" href="/assets/brand/favicon.png" type="image/png">
  <link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png">
  <link rel="stylesheet" href="/style.css">
  <title>${esc(title)}</title>
${(ld || []).map((o) => `  ${jsonLd(o)}\n`).join('')}</head>
<body>
${c.header}
  <main id="main-content">
${main}
  </main>
${c.footer}  <script src="/script.js" defer></script>
${scripts || ''}</body>
</html>
`;
const icon = (cat) => `<svg class="media-icon" aria-hidden="true" focusable="false"><use href="/assets/img/categories.svg#${esc(cat)}"></use></svg>`;
const card = (p) => `<li class="product-card"><div class="product-media" data-product-id="${esc(p.product_id)}">${icon(p.category)}</div><p class="product-brand">${esc(p.brand_name)}</p><h3 class="product-name"><a href="${productPath(p)}">${esc(p.name)}</a></h3><p class="product-meta">${esc(label(p.category))}</p></li>`;
const crumbs = (items) => `<nav class="crumbs" aria-label="Breadcrumb">${items.map(([h, t], i) => (h ? `<a href="${h}">${esc(t)}</a>` : `<span aria-current="page">${esc(t)}</span>`) + (i < items.length - 1 ? ' <span aria-hidden="true">/</span> ' : '')).join('')}</nav>`;
const crumbLd = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([h, t], i) => ({ '@type': 'ListItem', position: i + 1, name: t, ...(h ? { item: `${SITE}${h}` } : {}) })) });
const trunc = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/[\s,]+\S*$/, '')}…`);

export function renderProduct(c, d, p) {
  const route = productPath(p);
  const first = p.ingredients.slice(0, 2).map((i) => i.raw_label).join(', ');
  const desc = trunc(`${displayName(p)}: ${p.ingredients.length} ingredients as published, starting with ${first}. ${label(p.category)} ingredient declaration.`, 158);
  const related = [...d.brands.find((b) => b.brand_id === p.brand_id).products.filter((x) => x.product_id !== p.product_id), ...d.categories.find(([k]) => k === p.category)[1].filter((x) => x.brand_id !== p.brand_id)].slice(0, 6);
  const trail = [['/discover/', 'Discover'], [categoryPath(p.category), plural(p.category)], [null, p.name]];
  const main = `    <section class="container product-page" data-product-id="${esc(p.product_id)}" data-publication="${esc(d.publication.publication_id)}" data-category="${esc(p.category)}" data-brand="${esc(p.brand_id)}">
      ${crumbs(trail)}
      <article>
        <div class="product-hero">
          <div class="product-media product-media-lg" data-product-id="${esc(p.product_id)}">${icon(p.category)}</div>
          <div>
            <p class="product-brand"><a href="${brandPath(p)}">${esc(p.brand_name)}</a></p>
            <h1>${esc(p.name)}</h1>
            <p class="product-meta">${esc(label(p.category))}${p.sizes.length ? ` · ${esc(p.sizes.join(', '))}` : ''} · United States</p>
            <div class="product-actions"><button type="button" class="button button-quiet" data-compare="${esc(p.product_id)}">Add to compare</button><a id="compare-link" class="text-link" href="/compare/" hidden>Open comparison</a></div>
            <p id="compare-note" class="catalog-status" role="status" aria-live="polite"></p>
          </div>
        </div>
        <section class="detail-block" aria-labelledby="ing-h">
          <h2 id="ing-h">Ingredients</h2>
          <p class="declaration">${esc(p.declaration.declaration_text)}</p>
          ${p.ingredients.length ? `<ol class="ingredient-list">${p.ingredients.map((i) => `<li>${esc(i.raw_label)}</li>`).join('')}</ol>` : ''}
          <p class="fine-print">Source: ${esc(p.declaration.source_name || 'DermaPrivate reviewer verification')}${p.declaration.license_ref ? ` (${esc(p.declaration.license_ref)})` : ''}. Ingredient order is as declared. No verification date is shown because the catalog does not record one for this product. Always check the label on the package you buy.</p>
        </section>
        <section class="detail-block" aria-labelledby="buy-h" id="where-to-buy" data-commercial="off">
          <h2 id="buy-h">Where to buy</h2>
          <div data-wtb-body><p>Retailer links appear here when JavaScript is on and the retailer information is current. We do not show a link or price unless it is current.</p></div>
        </section>
        <div class="detail-wide" data-app-note="product"></div>
        ${related.length ? `<section class="detail-block detail-wide" aria-labelledby="rel-h"><h2 id="rel-h">More to explore</h2><ul class="product-grid">${related.map(card).join('')}</ul></section>` : ''}
        <p class="fine-print">Cosmetic information, not a diagnosis or treatment. Catalog publication ${esc(d.publication.publication_id)}.</p>
      </article>
    </section>`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'Product', name: p.name, brand: { '@type': 'Brand', name: p.brand_name }, category: label(p.category), url: `${SITE}${route}` }, crumbLd(trail)];
  return { route, html: page(c, { route, title: `${displayName(p)} ingredients | DermaPrivate`, desc, main, ld, scripts: '  <script type="module" src="/assets/js/static-product.js"></script>\n' }) };
}

function listing(c, { route, title, desc, h1, lede, items, trail, robots, extra, kind, key, pub }) {
  const main = `    <section class="catalog-hero"><div class="container">${crumbs(trail)}<h1>${esc(h1)}</h1><p class="catalog-lede">${lede}</p>${extra || ''}</div></section>
    <section class="container catalog-body" aria-label="Products" data-listing="${kind}" data-key="${esc(key)}" data-publication="${esc(pub)}"><ul class="product-grid">${items.map(card).join('')}</ul>
      <p class="fine-print">Ingredient lists are shown as published and may differ from the package you buy. Retailer links on product pages are affiliate links, and a price is shown only when it is current. Cosmetic information, not a diagnosis or treatment.</p></section>`;
  return { route, html: page(c, { route, title, desc, robots, main, ld: [crumbLd(trail)], scripts: '  <script type="module" src="/assets/js/static-media.js"></script>\n' }) };
}

export function generate(d) {
  const c = chrome();
  const out = new Map();
  for (const p of d.products) { const r = renderProduct(c, d, p); out.set(`${r.route.slice(1)}index.html`, r.html); }
  for (const [cat, items] of d.categories) {
    const route = categoryPath(cat);
    const r = listing(c, { route, title: `${plural(cat)}: ingredient lists for ${items.length} products | DermaPrivate`, desc: `Browse ${items.length} ${plural(cat).toLowerCase()} in the DermaPrivate catalog and read each published ingredient declaration.`,
      h1: plural(cat), lede: `<span data-count-line>${items.length} products</span> in the DermaPrivate catalog, each with its ingredient declaration as published. <a href="/discover/?category=${encodeURIComponent(cat)}">Search and filter this category</a>.`, items, kind: 'category', key: cat, pub: d.publication.publication_id, trail: [['/discover/', 'Discover'], [null, plural(cat)]] });
    out.set(`${route.slice(1)}index.html`, r.html);
  }
  for (const b of d.brands) {
    const route = brandPath(b);
    const r = listing(c, { route, title: `${b.brand_name}: ingredient lists | DermaPrivate`, desc: `${b.products.length} ${b.brand_name} product${b.products.length === 1 ? '' : 's'} in the DermaPrivate catalog, with published ingredient declarations.`,
      h1: b.brand_name, lede: `<span data-count-line>${b.products.length} product${b.products.length === 1 ? '' : 's'}</span> in the DermaPrivate catalog.`, items: b.products, kind: 'brand', key: b.brand_id, pub: d.publication.publication_id, trail: [['/discover/', 'Discover'], ['/brands/', 'Brands'], [null, b.brand_name]], robots: b.products.length < 3 ? 'noindex, follow' : undefined });
    out.set(`${route.slice(1)}index.html`, r.html);
  }
  const trail = [['/discover/', 'Discover'], [null, 'Brands']];
  const bmain = `    <section class="catalog-hero"><div class="container">${crumbs(trail)}<h1>Brands</h1><p class="catalog-lede">${d.brands.length} brands in the DermaPrivate catalog.</p></div></section>
    <section class="container catalog-body" aria-label="Brands"><ul class="brand-list">${d.brands.map((b) => `<li><a href="${brandPath(b)}">${esc(b.brand_name)}</a> <span class="product-meta">${b.products.length}</span></li>`).join('')}</ul></section>`;
  out.set('brands/index.html', page(c, { route: '/brands/', title: 'Skincare brands in the catalog | DermaPrivate', desc: `Browse ${d.brands.length} skincare brands and read each product's published ingredient declaration.`, main: bmain, ld: [crumbLd(trail)] }));
  const manifest = { publication_id: d.publication.publication_id, content_version: d.publication.content_version, schema_version: d.publication.schema_version, published_at: d.publication.published_at, generator: 1,
    products: d.products.map((p) => ({ id: p.product_id, path: productPath(p) })), brands: d.brands.map((b) => ({ id: b.brand_id, path: brandPath(b), indexed: b.products.length >= 3 })), categories: d.categories.map(([k, v]) => ({ id: k, path: categoryPath(k), count: v.length })) };
  out.set('catalog-manifest.json', `${JSON.stringify(manifest, null, 1)}\n`);
  // Sitemap: hand-kept static pages stay; every generated URL is replaced from this run.
  const existing = readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  const kept = [...existing.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map((m) => m[1]).filter((u) => !/\/(?:products|category|brands)\//.test(u));
  const gen = [...d.categories.map(([k]) => categoryPath(k)), '/brands/', ...manifest.brands.filter((b) => b.indexed).map((b) => b.path), ...manifest.products.map((p) => p.path)].map((r) => `${SITE}${r}`);
  out.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...kept, ...gen].map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  return out;
}

export function write(out, { check = false } = {}) {
  const diffs = [];
  const wanted = new Set(out.keys());
  for (const [rel, text] of out) { const f = path.join(root, rel); if (!existsSync(f) || readFileSync(f, 'utf8') !== text) diffs.push(rel); if (!check) { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, text); } }
  // Remove pages this generator wrote earlier for products/brands/categories that are no longer published.
  for (const dir of OWNED) {
    const base = path.join(root, dir); if (!existsSync(base)) continue;
    for (const name of readdirSync(base)) {
      const idx = path.join(base, name, 'index.html');
      if (existsSync(idx) && readFileSync(idx, 'utf8').includes(MARK) && !wanted.has(`${dir}/${name}/index.html`)) { diffs.push(`${dir}/${name}/ (removed)`); if (!check) rmSync(path.join(base, name), { recursive: true }); }
    }
  }
  return diffs;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2); const arg = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
  const snap = arg('--snapshot') ? JSON.parse(readFileSync(arg('--snapshot'), 'utf8')) : await fetchSnapshot();
  if (arg('--save-snapshot')) writeFileSync(arg('--save-snapshot'), JSON.stringify(snap));
  const d = prepare(snap);
  const diffs = write(generate(d), { check: args.includes('--check') });
  console.log(`${d.publication.publication_id}: ${d.products.length} products, ${d.brands.length} brands, ${d.categories.length} categories; ${diffs.length} file(s) ${args.includes('--check') ? 'differ' : 'written/removed'}`);
  if (args.includes('--check') && diffs.length) { console.error(diffs.slice(0, 20).join('\n')); process.exit(1); }
}
