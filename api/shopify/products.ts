import type { VercelRequest, VercelResponse } from '@vercel/node';

const SHOPIFY_API_VERSION = '2025-01';

interface TokenResponse {
  access_token?: string;
}

type RuntimeEnv = Record<string, string | undefined>;

function readEnv(name: string): string | undefined {
  return (globalThis as { process?: { env?: RuntimeEnv } }).process?.env?.[name];
}

function normalizeShop(value?: string) {
  if (!value) return '';
  const cleaned = value.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return cleaned.endsWith('.myshopify.com')
    ? cleaned.slice(0, -'.myshopify.com'.length)
    : cleaned;
}

function extractGlobalIdNumericPart(globalId: string): string {
  // Extract numeric ID from format like "gid://shopify/ProductVariant/12345"
  const match = globalId.match(/\/(\d+)$/);
  return match?.[1] ?? globalId;
}

const PRODUCTS_QUERY = `#graphql
  query ProductsPage($first: Int!, $after: String) {
    shop { currencyCode }
    products(first: $first, after: $after) {
      pageInfo { hasNextPage endCursor }
      edges {
        node {
          id title handle description descriptionHtml productType tags
          featuredImage { url }
          images(first: 6) { edges { node { url } } }
          modelMetafield: metafield(namespace: "custom", key: "model_url") { value }
          media(first: 10) {
            edges {
              node {
                mediaContentType
                ... on Model3d { sources { url format mimeType } }
              }
            }
          }
          variants(first: 50) { edges { node { id price availableForSale } } }
        }
      }
    }
  }
`;

async function getAccessToken(shop: string): Promise<string> {
  const staticToken = readEnv('SHOPIFY_ADMIN_ACCESS_TOKEN');
  if (staticToken) return staticToken;

  const clientId = readEnv('SHOPIFY_CLIENT_ID');
  const clientSecret = readEnv('SHOPIFY_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    throw new Error('Missing Shopify credentials. Set SHOPIFY_ADMIN_ACCESS_TOKEN or SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET.');
  }

  const res = await fetch(`https://${shop}.myshopify.com/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Token request failed (${res.status}): ${body}`);
  }

  const payload = (await res.json()) as TokenResponse;
  if (!payload?.access_token) throw new Error('access_token missing from token response.');
  return payload.access_token;
}

async function fetchAllProducts(shop: string, accessToken: string) {
  const products: Array<Record<string, unknown>> = [];
  let currencyCode = '';
  let hasNextPage = true;
  let after: string | null = null;

  while (hasNextPage) {
    const res = await fetch(`https://${shop}.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': accessToken },
      body: JSON.stringify({ query: PRODUCTS_QUERY, variables: { first: 250, after } }),
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const payload: any = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`Shopify GraphQL failed (${res.status}): ${JSON.stringify(payload)}`);
    if (payload?.errors?.length) throw new Error(`Shopify GraphQL errors: ${JSON.stringify(payload.errors)}`);

    const connection = payload?.data?.products;
    currencyCode = typeof payload?.data?.shop?.currencyCode === 'string'
      ? payload.data.shop.currencyCode
      : currencyCode;
    const edges: Array<Record<string, unknown>> = Array.isArray(connection?.edges) ? connection.edges : [];

    for (const edge of edges) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const node: any = (edge as any)?.node;
      if (!node) continue;

      const variants = Array.isArray(node.variants?.edges)
        ? node.variants.edges.map((e: any) => ({
            id: extractGlobalIdNumericPart(e?.node?.id ?? ''),
            price: e?.node?.price,
            available: e?.node?.availableForSale === true,
          }))
        : [];

      const images = Array.isArray(node.images?.edges)
        ? node.images.edges.map((e: any) => e?.node?.url).filter((u: unknown): u is string => typeof u === 'string' && u.length > 0).map((u: string) => ({ src: u }))
        : [];

      const modelSources = Array.isArray(node.media?.edges)
        ? node.media.edges.flatMap((e: any) => {
            const m = e?.node;
            if (!m || m.mediaContentType !== 'MODEL_3D' || !Array.isArray(m.sources)) return [];
            return m.sources.filter((s: any) => typeof s?.url === 'string' && s.url.length > 0).map((s: any) => ({ url: s.url, format: s.format ?? '', mimeType: s.mimeType ?? '' }));
          })
        : [];

      const preferredModel = modelSources.find((s: any) => s.format.toLowerCase() === 'glb') ?? modelSources.find((s: any) => s.format.toLowerCase() === 'usdz') ?? modelSources[0];

      products.push({
        id: node.id, handle: node.handle, title: node.title,
        body_html: node.descriptionHtml ?? node.description ?? '',
        model_url: preferredModel?.url ?? node.modelMetafield?.value ?? '',
        model_sources: modelSources,
        product_type: node.productType ?? '',
        tags: Array.isArray(node.tags) ? node.tags.join(',') : '',
        available: variants.some((v: any) => v.available === true),
        image: node?.featuredImage?.url ? { src: node.featuredImage.url } : null,
        images,
        variants,
      });
    }

    hasNextPage = Boolean(connection?.pageInfo?.hasNextPage);
    after = connection?.pageInfo?.endCursor ?? null;
  }

  return {
    currencyCode,
    products,
  };
}

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    const shop = normalizeShop(readEnv('SHOPIFY_SHOP'));
    if (!shop) {
      return res.status(500).json({ error: 'Missing SHOPIFY_SHOP environment variable.' });
    }

    const accessToken = await getAccessToken(shop);
    const { currencyCode, products } = await fetchAllProducts(shop, accessToken);
    return res.status(200).json({ currencyCode, products });
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch Shopify products.' });
  }
}
