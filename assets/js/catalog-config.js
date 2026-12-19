// Public, read-only catalog access. The key is a publishable key: it is designed to be visible in the browser and can only read the
// anonymous catalog_public views. Never put a secret or service-role key in this file (tests/site-integrity.test.mjs rejects them).
export const CATALOG_URL = 'https://mhgmapmxxsmcthoctvuf.supabase.co';
export const CATALOG_KEY = 'sb_publishable_PWKuflL8oF4UlfbHyHDxWw_cUBP1ZGS';
export const CATALOG_MARKET = 'US';
// Hosts product images may be loaded from. Empty until Muse publishes image fields with documented web display rights:
// until then no image request is ever made. Adding a host here is an owner/Muse-approved change.
export const IMAGE_HOSTS = [];
// Commercial surfaces (offers, prices, retailer links, counts) stay off until fresh, eligible, website-authorised data exists.
export const COMMERCIAL_ENABLED = false;
