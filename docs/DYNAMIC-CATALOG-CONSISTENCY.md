# Dynamic catalog consistency (publication A → B without a website deploy)

Status: implemented on `feature/web-dynamic-catalog-consistency-20261223`. Plan-only items are marked.

## Rule
Every generated page carries the publication it was generated from (`data-publication`). In the browser the page checks the live publication (one request) and compares:

| Result | Meaning | What the page does |
|---|---|---|
| `current` | same publication | nothing |
| `changed` | the current index was read in full | re-renders from it with the existing components |
| `unverified` | publication or index unreadable, or only a cached copy | keeps the page, shows an honest banner with "Check again"; never says "removed", never adds `noindex` |

## Behavior when Supabase publishes a different selection (no Render deploy)
- **Category and brand pages:** list, count and images come from the current index; cards link to the runtime route. A category or brand with no products shows an explanation, links to Discover and the current categories, and sets `noindex, follow`. A brand left with fewer than 3 products is set `noindex, follow`, as the generator does.
- **Product pages:** a product still published shows its current name, brand, sizes and ingredients (same `getDeclaration` as the runtime route); related products come from the current index. A product no longer published (confirmed) shows "no longer in the published catalog", similar current products, Discover links and `noindex, follow`; its old ingredients and any retailer block are not shown. If the current ingredient list cannot be read the old list is labelled "from an earlier publication".
- **Prices and destinations:** unchanged, always live and tied to the current publication (26 h price/destination window, click-time re-check). A static page never contains them.
- **Compare:** a selected product that left the catalog is named by short id with "Remove from comparison"; it is never dropped silently or replaced. With fewer than two products left the page says so.
- **Runtime product route:** a missing product says it is no longer published and links to Discover; a read failure shows the retryable error instead.

## Resume refresh (bounded)
`watchPublication(id)` (Discover, Home, product, compare, reconciled static pages): after a tab has been hidden for at least 30 minutes and becomes visible, make ONE `publication` request. If the id changed, reload (state is in the URL), at most once per 10 minutes. No timers, no polling. A failed check changes nothing.

## SEO (evaluation)
- Static pages stay (landing pages, indexing). Rotation no longer requires a deploy: a rotated-out URL degrades to a `noindex` explanation; a retained page shows current content.
- The sitemap and the static page set only change when the generator is run and the site is deployed. New products are reachable by users (Discover, runtime route) but are not in the sitemap until then.
- Options considered: (1) regenerate and deploy weekly or after meaningful rotation, owner-triggered (recommended; `node scripts/generate-static.mjs` is deterministic and offline-checkable); (2) a scheduled GitHub Action that opens a PR with regenerated pages (no new hosted service; the owner still merges and deploys; plan-only, not added); (3) a server-generated sitemap (needs hosting the site does not have; rejected). Do not add infrastructure for SEO.

## Future metadata (plan-only, not implemented)
Categories/subcategories, retailer representation, shopping country, currency, price summaries/ranges/sorting, package variants and retailer comparison wait for metadata accepted by Codex Mac 1 and Claude Mobile (see `CATALOG-V2-WEB-IMPLEMENTATION-SEQUENCE.md`). Nothing is hardcoded here.

## Acceptance
Controlled publication fixtures served to the unchanged static site; harness and results are recorded in the acceptance evidence (`results-dynamic.json`).
