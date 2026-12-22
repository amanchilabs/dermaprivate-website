# Website implementation sequence for the shared catalog contract v2

Status: PLAN ONLY. Nothing here is built or activated. Contract: amanchilabs/dermaprivate PR #35 (`docs/catalog/shared-international-catalog-contract.md`, reviewed at 2588bd9). Gate for every step: accepted metadata publication, frozen contract version and sanitized consumer fixtures from catalog operations; the approved site design is not redesigned.

Current website behavior (verified against real requests, 2026-12-22): US market only; the published US ingredient-eligible index is paged into session storage; product, brand and category matching is client-side; ingredient include/exclude text and product ids are the only filter data sent to the catalog. Seven fixed categories. Prices appear only when commercial features are enabled and authorized (currently disabled in the discovery-only candidate).

Sequence (each step ships separately, behind `COMMERCIAL_ENABLED` where it shows prices or retailers, with the Privacy section 7 sentence updated in the same change):
1. Metadata layer: read publication-bound category/facet/market/retailer metadata; unknown but valid ids render through metadata labels with a safe generic fallback. Keep the v1 `category` and existing URLs. No visible change.
2. Expanded data-driven categories: category and brand pages and the Discover filter driven by metadata; static generator emits routes from metadata; sitemap and canonical rules unchanged.
3. Shopping country: explicit customer selection (default from nothing; no geo-IP); scopes every query to the selected market; a market is never read as universal shipping. Privacy section 7 already says selections will be sent to the catalog.
4. Independent currency selection: display currency separate from market; no cross-currency sums; labelled estimates only if a rate is ever approved.
5. Server-side full-set filtering and honest counts: public filters, sort and exact counts applied before pagination; cursor scoped to publication and query; replaces the session-storage index only after parity tests.
6. Retailer filter and retailer comparison: only authorized retailers, price-independent destinations once product_destinations is accepted; compare pages show same-product, same-package, same-currency offers only.
7. Product-card prices, price range and price sorting: one current price or a clearly scoped range with package context; "From" only with explicit scope; current-offer rules unchanged.
8. Package variants: normalized size and variant selector; never merge different sizes, bundles or formulations.

Cross-cutting: no analytics, accounts or private context in requests; accessibility and mobile checks at each step; update tests in `tests/site-integrity.test.mjs`; fallback branch keeps shopping controls hidden until website affiliate authorization is confirmed.
