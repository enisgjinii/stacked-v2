import { writeFile } from 'node:fs/promises';

const rawShop = process.env.SHOPIFY_SHOP;
const ADMIN_ACCESS_TOKEN = process.env.SHOPIFY_ADMIN_ACCESS_TOKEN;
const CLIENT_ID = process.env.SHOPIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SHOPIFY_CLIENT_SECRET;
const API_VERSION = process.env.SHOPIFY_ADMIN_API_VERSION || '2025-01';
const OUTPUT_FILE = process.env.SHOPIFY_PRODUCTS_OUTPUT || 'products-export.json';

function normalizeShop(value) {
  if (!value) return '';
  const cleaned = value.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return cleaned.endsWith('.myshopify.com')
    ? cleaned.slice(0, -'.myshopify.com'.length)
    : cleaned;
}

const SHOP = normalizeShop(rawShop);

if (!SHOP) {
  throw new Error(
    'Set SHOPIFY_SHOP in your environment.'
  );
}

if (!ADMIN_ACCESS_TOKEN && (!CLIENT_ID || !CLIENT_SECRET)) {
  throw new Error(
    'Set SHOPIFY_ADMIN_ACCESS_TOKEN, or set SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET.'
  );
}

let cachedToken = ADMIN_ACCESS_TOKEN || null;
let tokenExpiresAt = 0;

async function getAdminAccessToken() {
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) {
    return cachedToken;
  }

  if (ADMIN_ACCESS_TOKEN) {
    return ADMIN_ACCESS_TOKEN;
  }

  const response = await fetch(
    `https://${SHOP}.myshopify.com/admin/oauth/access_token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
      }),
    }
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Token request failed: ${response.status} ${body}`);
  }

  const { access_token, expires_in } = await response.json();
  cachedToken = access_token;
  tokenExpiresAt = Date.now() + (Number(expires_in) || 3600) * 1000;
  return cachedToken;
}

const PRODUCTS_QUERY = `#graphql
  query ProductsPage($first: Int!, $after: String) {
    products(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          title
          handle
          status
          productType
          vendor
          tags
          createdAt
          updatedAt
          totalInventory
          featuredImage {
            url
            altText
          }
          variants(first: 50) {
            edges {
              node {
                id
                title
                sku
                price
                availableForSale
                inventoryQuantity
              }
            }
          }
        }
      }
    }
  }
`;

async function graphql(query, variables) {
  const response = await fetch(
    `https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': await getAdminAccessToken(),
      },
      body: JSON.stringify({ query, variables }),
    }
  );

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      `GraphQL request failed (${response.status}): ${JSON.stringify(payload)}`
    );
  }

  if (payload?.errors?.length) {
    throw new Error(`GraphQL errors: ${JSON.stringify(payload.errors)}`);
  }

  return payload?.data;
}

function flattenProduct(product) {
  return {
    id: product.id,
    title: product.title,
    handle: product.handle,
    status: product.status,
    productType: product.productType,
    vendor: product.vendor,
    tags: product.tags,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    totalInventory: product.totalInventory,
    featuredImage: product.featuredImage ?? null,
    variants: (product.variants?.edges ?? []).map((edge) => edge.node),
  };
}

async function fetchAllProducts() {
  const allProducts = [];
  let hasNextPage = true;
  let after = null;

  while (hasNextPage) {
    const data = await graphql(PRODUCTS_QUERY, { first: 250, after });
    const productsConnection = data?.products;
    const edges = productsConnection?.edges ?? [];

    for (const edge of edges) {
      allProducts.push(flattenProduct(edge.node));
    }

    hasNextPage = Boolean(productsConnection?.pageInfo?.hasNextPage);
    after = productsConnection?.pageInfo?.endCursor ?? null;

    console.log(
      `Fetched ${allProducts.length} products so far${hasNextPage ? '...' : '.'}`
    );
  }

  return allProducts;
}

async function main() {
  const startedAt = new Date().toISOString();
  const products = await fetchAllProducts();

  const output = {
    shop: `${SHOP}.myshopify.com`,
    apiVersion: API_VERSION,
    fetchedAt: new Date().toISOString(),
    startedAt,
    count: products.length,
    products,
  };

  await writeFile(OUTPUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

  console.log(`Saved ${products.length} products to ${OUTPUT_FILE}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
