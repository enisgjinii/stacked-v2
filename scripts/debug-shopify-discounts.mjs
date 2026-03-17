/**
 * DEBUG ONLY — Fetch all automatic + code discounts from Shopify Admin and write to tmp/discounts-debug.json
 * Run: node scripts/debug-shopify-discounts.mjs
 * Requires SHOPIFY_ADMIN_ACCESS_TOKEN in env or env.json credentials via SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ── Load env.json credentials ──────────────────────────────────────────────
let envJson = {};
try {
  const raw = await readFile(resolve(ROOT, 'env.json'), 'utf8');
  envJson = JSON.parse(raw);
} catch {
  // Not required if env vars are set directly
}

const SHOP_RAW = process.env.SHOPIFY_SHOP || envJson.SHOPIFY_SHOP_DOMAIN || '';
const CLIENT_ID = process.env.SHOPIFY_CLIENT_ID || envJson.SHOPIFY_CLIENT_ID || '';
const CLIENT_SECRET = process.env.SHOPIFY_CLIENT_SECRET || envJson.SHOPIFY_CLIENT_SECRET || '';
const STATIC_TOKEN = process.env.SHOPIFY_ADMIN_ACCESS_TOKEN || envJson.SHOPIFY_ADMIN_ACCESS_TOKEN || '';
const API_VERSION = process.env.SHOPIFY_ADMIN_API_VERSION || '2025-01';

function normalizeShop(value) {
  if (!value) return '';
  const cleaned = value.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return cleaned.endsWith('.myshopify.com') ? cleaned.slice(0, -'.myshopify.com'.length) : cleaned;
}

const SHOP = normalizeShop(SHOP_RAW);

if (!SHOP) {
  console.error('ERROR: Shop domain not found. Set SHOPIFY_SHOP or ensure env.json has SHOPIFY_SHOP_DOMAIN.');
  process.exit(1);
}

if (!STATIC_TOKEN && (!CLIENT_ID || !CLIENT_SECRET)) {
  console.error('ERROR: No credentials. Provide SHOPIFY_ADMIN_ACCESS_TOKEN or CLIENT_ID + CLIENT_SECRET.');
  process.exit(1);
}

// ── Token ─────────────────────────────────────────────────────────────────
async function getToken() {
  if (STATIC_TOKEN) return STATIC_TOKEN;

  const res = await fetch(`https://${SHOP}.myshopify.com/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Token request failed (${res.status}): ${body}`);
  }

  const payload = await res.json();
  if (!payload?.access_token) throw new Error('access_token missing from response');
  return payload.access_token;
}

// ── GraphQL helper ────────────────────────────────────────────────────────
async function graphql(token, query, variables = {}) {
  const res = await fetch(`https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': token,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GraphQL request failed (${res.status}): ${body}`);
  }

  return res.json();
}

// ── Queries ────────────────────────────────────────────────────────────────
const AUTOMATIC_DISCOUNTS_QUERY = `#graphql
  query AutomaticDiscounts($first: Int!, $after: String) {
    automaticDiscountNodes(first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      edges {
        node {
          id
          automaticDiscount {
            ... on DiscountAutomaticBasic {
              title
              status
              startsAt
              endsAt
              minimumRequirement {
                ... on DiscountMinimumQuantity { greaterThanOrEqualToQuantity }
                ... on DiscountMinimumSubtotal { greaterThanOrEqualToSubtotal }
              }
              customerGets {
                value {
                  ... on DiscountPercentage { percentage }
                  ... on DiscountAmount { amount { amount currencyCode } }
                }
                items {
                  ... on AllDiscountItems { allItems }
                  ... on DiscountProducts {
                    products(first: 10) {
                      edges { node { id title handle } }
                    }
                  }
                  ... on DiscountCollections {
                    collections(first: 10) {
                      edges { node { id title handle } }
                    }
                  }
                }
              }
            }
            ... on DiscountAutomaticBxgy {
              title
              status
              startsAt
              endsAt
              customerBuys {
                value { ... on DiscountQuantity { quantity } ... on DiscountPurchaseAmount { amount } }
                items {
                  ... on DiscountProducts {
                    products(first: 10) { edges { node { id title handle } } }
                  }
                  ... on AllDiscountItems { allItems }
                }
              }
              customerGets {
                value {
                  ... on DiscountOnQuantity {
                    quantity { quantity }
                    effect { ... on DiscountPercentage { percentage } ... on DiscountAmount { amount { amount currencyCode } } }
                  }
                }
                items {
                  ... on DiscountProducts {
                    products(first: 10) { edges { node { id title handle } } }
                  }
                  ... on AllDiscountItems { allItems }
                }
              }
            }
            ... on DiscountAutomaticFreeShipping {
              title
              status
              startsAt
              endsAt
            }
          }
        }
      }
    }
  }
`;

const CODE_DISCOUNTS_QUERY = `#graphql
  query CodeDiscounts($first: Int!, $after: String) {
    codeDiscountNodes(first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      edges {
        node {
          id
          codeDiscount {
            ... on DiscountCodeBasic {
              title
              status
              startsAt
              endsAt
              codes(first: 5) { edges { node { code usageCount } } }
              minimumRequirement {
                ... on DiscountMinimumQuantity { greaterThanOrEqualToQuantity }
                ... on DiscountMinimumSubtotal { greaterThanOrEqualToSubtotal }
              }
              customerGets {
                value {
                  ... on DiscountPercentage { percentage }
                  ... on DiscountAmount { amount { amount currencyCode } }
                }
                items {
                  ... on AllDiscountItems { allItems }
                  ... on DiscountProducts { products(first: 10) { edges { node { id title handle } } } }
                }
              }
            }
            ... on DiscountCodeBxgy {
              title
              status
              startsAt
              endsAt
              codes(first: 5) { edges { node { code usageCount } } }
            }
            ... on DiscountCodeFreeShipping {
              title
              status
              startsAt
              endsAt
              codes(first: 5) { edges { node { code usageCount } } }
            }
          }
        }
      }
    }
  }
`;

// ── Paginate helper ────────────────────────────────────────────────────────
async function paginateAll(token, query, dataPath) {
  const results = [];
  let after = null;
  let page = 0;

  do {
    page++;
    console.log(`  Fetching page ${page}${after ? ' (cursor: ' + after + ')' : ''}...`);
    const res = await graphql(token, query, { first: 50, after });
    const collection = dataPath.split('.').reduce((o, k) => o?.[k], res?.data);
    if (!collection) {
      console.warn('  Unexpected response shape:', JSON.stringify(res).slice(0, 400));
      break;
    }
    results.push(...(collection.edges ?? []));
    if (!collection.pageInfo?.hasNextPage) break;
    after = collection.pageInfo.endCursor;
  } while (true);

  return results;
}

// ── Main ───────────────────────────────────────────────────────────────────
console.log(`\nFetching discounts for ${SHOP}.myshopify.com  (API ${API_VERSION})\n`);

const token = await getToken();
console.log('Token obtained.\n');

console.log('Fetching automatic discounts...');
const automaticEdges = await paginateAll(token, AUTOMATIC_DISCOUNTS_QUERY, 'automaticDiscountNodes');
const automaticDiscounts = automaticEdges.map((e) => e.node);
console.log(`  → ${automaticDiscounts.length} automatic discount(s) found.\n`);

console.log('Fetching code discounts...');
const codeEdges = await paginateAll(token, CODE_DISCOUNTS_QUERY, 'codeDiscountNodes');
const codeDiscounts = codeEdges.map((e) => e.node);
console.log(`  → ${codeDiscounts.length} code discount(s) found.\n`);

const output = {
  fetchedAt: new Date().toISOString(),
  shop: `${SHOP}.myshopify.com`,
  apiVersion: API_VERSION,
  automaticDiscounts,
  codeDiscounts,
};

const outDir = resolve(ROOT, 'tmp');
await mkdir(outDir, { recursive: true });
const outPath = resolve(outDir, 'discounts-debug.json');
await writeFile(outPath, JSON.stringify(output, null, 2), 'utf8');

console.log(`Saved to tmp/discounts-debug.json`);
console.log(`  Automatic discounts : ${automaticDiscounts.length}`);
console.log(`    Active            : ${automaticDiscounts.filter((d) => d.automaticDiscount?.status === 'ACTIVE').length}`);
console.log(`  Code discounts      : ${codeDiscounts.length}`);
console.log(`    Active            : ${codeDiscounts.filter((d) => d.codeDiscount?.status === 'ACTIVE').length}`);
console.log('');
