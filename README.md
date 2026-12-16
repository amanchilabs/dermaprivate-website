# DermaPrivate website

Standalone static marketing site for DermaPrivate, built with semantic HTML, vanilla CSS, and a small local JavaScript file. The site adds no analytics, advertising pixels, or third-party video. It has no backend or build step.

## Local preview

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

Run the static-site acceptance checks with:

```sh
node --test tests/site-integrity.test.mjs
```

## Canonical host and Render settings

The preferred public host is `https://www.dermaprivate.app/`. Canonical and social URLs, `robots.txt`, and `sitemap.xml` use the `www` host.

The site is currently configured as a Render Static Site from the Dashboard, with a blank build command and `.` as the publish directory. Configure `www.dermaprivate.app` as the custom domain in Render and attach the apex domain so Render can redirect the apex host to `www`. Add a permanent `/index.html` to `/` redirect in Render’s Static Site Redirects and Rewrites settings. Confirm the redirects with HTTP response headers after the next approved deployment. Render documents these settings at [Static Site Redirects and Rewrites](https://render.com/docs/redirects-rewrites) and [Custom Domains](https://render.com/docs/custom-domains).

This repository does not add a `render.yaml`; the live service is Dashboard-managed, and introducing a Blueprint could create or change deployment configuration. No public deployment or Render Dashboard change has been made as part of the local implementation.

## Content evidence and release items

- The pages describe DermaPrivate 2.0. The limited-beta purchases, AI, managed-inference and affiliate statements were rechecked against mobile source `amanchilabs/dermaprivate` at candidate `c923ffe25aec5189f53d9cb2e9e006506f8818ae` (2026-12-16). Catalog gateway log retention, governing-law/liability wording and final legal approval remain unresolved; the mobile repository is the reference for app behaviour.
- The homepage hero is the 2.0 welcome screen (`assets/screenshots/welcome-2.0.png`), captured on an iOS simulator with no user data.
- No store links: 2.0 is not yet available in the app stores.
- Replaced legal pages are kept, unindexed, under `*/archive/<date of last update>/`.
- Before publishing: fill `[date of publication]`, remove the `draft-banner` blocks, resolve any bracketed item, then run `RELEASE=1 node --test tests/site-integrity.test.mjs`. Only owner-approved text goes to `main`, which the host deploys.

## Content and privacy limits

Do not add medical, HIPAA, zero-retention, security-compliance, clinical-validation, or diagnostic claims without evidence and appropriate review. The website’s information about app behavior is separate from its own static-site handling. The website never asks for an AI key.
