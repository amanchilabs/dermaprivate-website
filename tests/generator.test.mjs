import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, generate, esc, renderProduct } from '../scripts/generate-static.mjs';
import { slugify, productPath, displayName } from '../assets/js/slug.js';

const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const snap = {
  publication: { publication_id: 'pub-test', content_version: 1, schema_version: 2, published_at: '2026-01-01T00:00:00+00:00' },
  products: [
    { product_id: id(1), brand_id: id(901), brand_name: 'Acme', name: 'Acme Gentle <b>Cleanser</b> & "Wash"', category: 'cleanser', formulation_id: id(101) },
    { product_id: id(2), brand_id: id(901), brand_name: 'Acme', name: 'Serum</script><script>alert(1)', category: 'serum', formulation_id: id(102) },
    { product_id: id(3), brand_id: id(902), brand_name: 'Solo', name: 'No Declaration', category: 'toner', formulation_id: id(103) },
    { product_id: id(1), brand_id: id(901), brand_name: 'Acme', name: 'Duplicate row of product 1', category: 'cleanser', formulation_id: id(101) },
  ],
  declarations: [{ formulation_id: id(101), declaration_text: 'Water, Glycerin', source_name: 'S', license_ref: null }, { formulation_id: id(102), declaration_text: 'Water, <i>Niacinamide</i>', source_name: 'S', license_ref: null }],
  ingredients: [{ formulation_id: id(101), ordinal: 1, raw_label: 'Water' }, { formulation_id: id(101), ordinal: 2, raw_label: 'Glycerin' }, { formulation_id: id(102), ordinal: 1, raw_label: 'Water' }],
  variants: [{ formulation_id: id(101), size_value: 50, size_unit: 'ml' }],
};

test('slugs are stable, ASCII and do not repeat the brand', () => {
  assert.equal(slugify('Crème de la Crème & Co.'), 'creme-de-la-creme-and-co');
  assert.equal(displayName({ brand_name: 'Acme', name: 'Acme Cleanser' }), 'Acme Cleanser');
  assert.match(productPath({ brand_name: 'Acme', name: 'Acme Cleanser', product_id: id(1) }), /^\/products\/acme-cleanser-00000001\/$/);
});

test('only products with a published declaration get pages and a product never gets two canonical pages', () => {
  const d = prepare(snap);
  assert.deepEqual(d.products.map((p) => p.product_id), [id(1), id(2)]);
  const out = generate(d);
  const pages = [...out.keys()].filter((k) => k.startsWith('products/'));
  assert.equal(pages.length, 2);
});

test('catalog text is escaped everywhere and JSON-LD cannot close its script tag', () => {
  const out = generate(prepare(snap));
  for (const [k, html] of out) {
    if (!k.endsWith('.html')) continue;
    assert.doesNotMatch(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, ''), /<b>Cleanser|<script>alert|<i>Niacinamide/, `${k} has unescaped catalog markup`);
    for (const ld of html.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || []) assert.equal((ld.match(/<\/script>/g) || []).length, 1, `${k} JSON-LD`);
  }
  assert.equal(esc(`<a href="x">&'`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
});

test('generated pages carry no commercial data, ratings or offers', () => {
  for (const [k, html] of generate(prepare(snap))) {
    if (!k.endsWith('.html')) continue;
    assert.doesNotMatch(html, /"offers"|aggregateRating|ratingValue|awin|linksynergy|\$\d/i, k);
  }
});

test('the sitemap lists generated canonicals, keeps static pages, and thin brand pages stay out and noindex', () => {
  const out = generate(prepare(snap));
  const sm = out.get('sitemap.xml');
  assert.match(sm, /<loc>https:\/\/www\.dermaprivate\.app\/privacy\/<\/loc>/);
  assert.match(sm, /\/products\/acme-gentle-b-cleanser-b-and-wash-00000001\//);
  assert.doesNotMatch(sm, /\/brands\/acme-/); // 2 products: below the indexing threshold
  const brand = [...out].find(([k]) => k.startsWith('brands/acme-'))[1];
  assert.match(brand, /<meta name="robots" content="noindex, follow">/);
});

test('output is deterministic and canonical URLs match the page route', () => {
  const a = generate(prepare(snap)); const b = generate(prepare(structuredClone(snap)));
  for (const [k, v] of a) assert.equal(b.get(k), v, k);
  const d = prepare(snap); const { route, html } = renderProduct({ header: '', footer: '' }, d, d.products[0]);
  assert.ok(html.includes(`<link rel="canonical" href="https://www.dermaprivate.app${route}">`));
});
