import type { VercelRequest, VercelResponse } from '@vercel/node';

const SHOPIFY_API_VERSION = '2025-01';
const TOKEN_EXPIRY_SAFETY_WINDOW_MS = 60_000;

type RuntimeEnv = Record<string, string | undefined>;

function readEnv(name: string): string | undefined {
  return (globalThis as { process?: { env?: RuntimeEnv } }).process?.env?.[name];
}

interface AdminVariantNode {
  id?: string;
  price?: string;
  availableForSale?: boolean;
}

interface AdminProductNode {
  id?: string;
  title?: string;
  handle?: string;
  description?: string;
  descriptionHtml?: string;
  productType?: string;
  tags?: string[];
  featuredImage?: {
    url?: string;
  } | null;
  images?: {
    edges?: Array<{
      node?: {
        url?: string;
      };
    }>;
  };
  modelMetafield?: {
    value?: string;
  } | null;
  media?: {
    edges?: Array<{
      node?: {
        mediaContentType?: string;
        sources?: Array<{
          url?: string;
          format?: string;
          mimeType?: string;
        }>;
      };
    }>;
  };
  variants?: {
    edges?: Array<{
      node?: AdminVariantNode;
    }>;
  };
}

interface AdminProductsResponse {
  errors?: Array<Record<string, unknown>>;
  data?: {
    shop?: {
      currencyCode?: string;
    };
    products?: {
      pageInfo?: {
        hasNextPage?: boolean;
        endCursor?: string | null;
      };
      edges?: Array<{
        node?: AdminProductNode;
      }>;
    };
  };
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
}

interface CachedToken {
  shop: string;
  clientId: string;
  accessToken: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;

function extractGlobalIdNumericPart(globalId: string): string {
  // Extract numeric ID from format like "gid://shopify/ProductVariant/12345"
  const match = globalId.match(/\/(\d+)$/);
  return match?.[1] ?? globalId;
}

function normalizeShop(value?: string) {
  if (!value) return '';
  const cleaned = value.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return cleaned.endsWith('.myshopify.com')
    ? cleaned.slice(0, -'.myshopify.com'.length)
    : cleaned;
}

function readCachedToken(shop: string, clientId: string) {
  if (!cachedToken) return null;
  if (cachedToken.shop !== shop || cachedToken.clientId !== clientId) return null;
  if (Date.now() >= cachedToken.expiresAt - TOKEN_EXPIRY_SAFETY_WINDOW_MS) return null;
  return cachedToken.accessToken;
}

async function getAccessToken(shop: string): Promise<string> {
  const clientId = readEnv('SHOPIFY_CLIENT_ID')?.trim();
  const clientSecret = readEnv('SHOPIFY_CLIENT_SECRET')?.trim();
  const staticToken = readEnv('SHOPIFY_ADMIN_ACCESS_TOKEN')?.trim();

  if (clientId && clientSecret) {
    const cached = readCachedToken(shop, clientId);
    if (cached) {
      return cached;
    }

    try {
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

      const expiresInMs = Math.max((payload.expires_in ?? 3600) * 1000, TOKEN_EXPIRY_SAFETY_WINDOW_MS * 2);
      cachedToken = {
        shop,
        clientId,
        accessToken: payload.access_token,
        expiresAt: Date.now() + expiresInMs,
      };

      return payload.access_token;
    } catch (error) {
      if (staticToken) {
        console.warn('Falling back to SHOPIFY_ADMIN_ACCESS_TOKEN after automatic token refresh failed.', error);
        return staticToken;
      }

      throw error;
    }
  }

  if (staticToken) {
    return staticToken;
  }

  throw new Error('Missing Shopify credentials. Set SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET, or provide SHOPIFY_ADMIN_ACCESS_TOKEN as a fallback.');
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

    const payload = (await res.json().catch(() => null)) as AdminProductsResponse | null;
    if (!res.ok) throw new Error(`Shopify GraphQL failed (${res.status}): ${JSON.stringify(payload)}`);
    if (payload?.errors?.length) throw new Error(`Shopify GraphQL errors: ${JSON.stringify(payload.errors)}`);

    const connection = payload?.data?.products;
    currencyCode = typeof payload?.data?.shop?.currencyCode === 'string'
      ? payload.data.shop.currencyCode
      : currencyCode;
    const edges: Array<Record<string, unknown>> = Array.isArray(connection?.edges) ? connection.edges : [];

    for (const edge of edges) {
      const node = (edge as { node?: AdminProductNode })?.node;
      if (!node) continue;

      const variants = Array.isArray(node.variants?.edges)
        ? node.variants.edges.map((variantEdge) => ({
            id: extractGlobalIdNumericPart(variantEdge?.node?.id ?? ''),
            price: variantEdge?.node?.price,
            available: variantEdge?.node?.availableForSale === true,
          }))
        : [];

      const images = Array.isArray(node.images?.edges)
        ? node.images.edges
          .map((imageEdge) => imageEdge?.node?.url)
          .filter((url): url is string => typeof url === 'string' && url.length > 0)
          .map((url) => ({ src: url }))
        : [];

      const modelSources = Array.isArray(node.media?.edges)
        ? node.media.edges.flatMap((mediaEdge) => {
            const mediaNode = mediaEdge?.node;
            if (!mediaNode || mediaNode.mediaContentType !== 'MODEL_3D' || !Array.isArray(mediaNode.sources)) {
              return [];
            }

            return mediaNode.sources
              .filter((source) => typeof source?.url === 'string' && source.url.length > 0)
              .map((source) => ({
                url: source.url as string,
                format: source.format ?? '',
                mimeType: source.mimeType ?? '',
              }));
          })
        : [];

      const preferredModel =
        modelSources.find((source) => source.format.toLowerCase() === 'glb')
        ?? modelSources.find((source) => source.format.toLowerCase() === 'usdz')
        ?? modelSources[0];

      products.push({
        id: node.id, handle: node.handle, title: node.title,
        body_html: node.descriptionHtml ?? node.description ?? '',
        model_url: preferredModel?.url ?? node.modelMetafield?.value ?? '',
        model_sources: modelSources,
        product_type: node.productType ?? '',
        tags: Array.isArray(node.tags) ? node.tags.join(',') : '',
        available: variants.some((variant) => variant.available === true),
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
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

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
