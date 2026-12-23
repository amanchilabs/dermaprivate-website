import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scopeProducts, countLabel, alternativesFor, liveCategories, classify, missingIds } from '../assets/js/reconcile.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (id, brand, cat) => ({ product_id: id, brand_id: brand, category: cat, name: id, brand_name: brand });
const catalog = [P('a', 'b1', 'serum'), P('b', 'b1', 'toner'), P('c', 'b2', 'serum'), P('d', 'b3', 'serum')];

test('listing scope follows the current publication and keeps catalog order', () => {
  assert.deepEqual(scopeProducts(catalog, { category: 'serum' }).map((p) => p.product_id), ['a', 'c', 'd']);
  assert.deepEqual(scopeProducts(catalog, { brand: 'b1' }).map((p) => p.product_id), ['a', 'b']);
  assert.deepEqual(scopeProducts(catalog, { category: 'face_mask' }), []);
  assert.equal(countLabel(1), '1 product'); assert.equal(countLabel(0), '0 products'); assert.equal(countLabel(12), '12 products');
});

test('alternatives never include the product itself, prefer its brand, then its category, and respect the limit', () => {
  assert.deepEqual(alternativesFor(catalog, catalog[0]).map((p) => p.product_id), ['b', 'c', 'd']);
  assert.deepEqual(alternativesFor(catalog, catalog[0], 2).map((p) => p.product_id), ['b', 'c']);
  assert.deepEqual(alternativesFor(catalog, { category: 'serum', brand_id: 'gone' }).map((p) => p.product_id), ['a', 'c', 'd']);
  assert.deepEqual(liveCategories(catalog), ['serum', 'toner']);
});

test('absence is only confirmed when the current publication was read in full', () => {
  const live = { publication_id: 'B' };
  const idx = { publication: live, products: catalog, stale: false };
  assert.equal(classify('B', live, null), 'current');
  assert.equal(classify('A', live, idx), 'changed');
  assert.equal(classify('A', live, null), 'unverified', 'index unreadable: never "removed"');
  assert.equal(classify('A', live, { ...idx, stale: true }), 'unverified', 'cached copy only: never "removed"');
  assert.equal(classify('A', null, idx), 'unverified', 'publication unreadable');
  assert.equal(classify('', live, idx), 'unverified');
});

test('compare names every selected product the catalog could not find, in order', () => {
  assert.deepEqual(missingIds(['x', 'a', 'y'], catalog), ['x', 'y']);
  assert.deepEqual(missingIds(['a', 'c'], catalog), []);
});

test('every generated page carries the publication it was generated from, and listings carry their scope', () => {
  const m = JSON.parse(readFileSync(path.join(root, 'catalog-manifest.json'), 'utf8'));
  const product = readFileSync(path.join(root, m.products[0].path.slice(1), 'index.html'), 'utf8');
  assert.match(product, new RegExp(`class="container product-page" data-product-id="${m.products[0].id}" data-publication="${m.publication_id}" data-category="[a-z_]+" data-brand="[0-9a-f-]{36}"`));
  const cat = readFileSync(path.join(root, m.categories[0].path.slice(1), 'index.html'), 'utf8');
  assert.match(cat, new RegExp(`data-listing="category" data-key="${m.categories[0].id}" data-publication="${m.publication_id}"`));
  assert.match(cat, /<span data-count-line>\d+ products<\/span>/);
  const brand = readFileSync(path.join(root, m.brands[0].path.slice(1), 'index.html'), 'utf8');
  assert.match(brand, new RegExp(`data-listing="brand" data-key="${m.brands[0].id}" data-publication="${m.publication_id}"`));
});

test('static pages reconcile through the shared catalog components and never read raw commercial fields', () => {
  const src = readFileSync(path.join(root, 'assets/js/static-reconcile.js'), 'utf8');
  assert.match(src, /getDeclaration/); assert.match(src, /loadIndex/);
  assert.doesNotMatch(src, /destination_url|price_amount|offers/);
  assert.doesNotMatch(src, /setInterval|setTimeout/, 'no polling');
  const cat = readFileSync(path.join(root, 'assets/js/catalog.js'), 'utf8');
  assert.doesNotMatch(cat.slice(cat.indexOf('export function watchPublication'), cat.indexOf('const INDEX_FIELDS')), /setInterval|setTimeout/);
});
