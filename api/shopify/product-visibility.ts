import type { VercelRequest, VercelResponse } from '@vercel/node';
import { CONFIGURATOR_HIDDEN_TAG } from '../../shared/configuratorVisibility.js';

const SHOPIFY_API_VERSION = '2025-01';
const TOKEN_EXPIRY_SAFETY_WINDOW_MS = 60_000;

type RuntimeEnv = Record<string, string | undefined>;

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

const TAGS_ADD_MUTATION = `#graphql
  mutation AddProductTags($id: ID!, $tags: [String!]!) {
    tagsAdd(id: $id, tags: $tags) {
      node {
        ... on Product {
          id
          tags
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const TAGS_REMOVE_MUTATION = `#graphql
  mutation RemoveProductTags($id: ID!, $tags: [String!]!) {
    tagsRemove(id: $id, tags: $tags) {
      node {
        ... on Product {
          id
          tags
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

async function updateProductVisibility(
  shop: string,
  accessToken: string,
  productId: string,
  hidden: boolean,
) {
  const response = await fetch(`https://${shop}.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': accessToken,
    },
    body: JSON.stringify({
      query: hidden ? TAGS_ADD_MUTATION : TAGS_REMOVE_MUTATION,
      variables: {
        id: productId,
        tags: [CONFIGURATOR_HIDDEN_TAG],
      },
    }),
  });

  const payload = (await response.json().catch(() => null)) as {
    errors?: Array<{ message?: string }>;
    data?: {
      tagsAdd?: {
        node?: { tags?: string[] };
        userErrors?: Array<{ message?: string }>;
      };
      tagsRemove?: {
        node?: { tags?: string[] };
        userErrors?: Array<{ message?: string }>;
      };
    };
  } | null;

  if (!response.ok) {
    throw new Error(`Shopify GraphQL failed (${response.status}): ${JSON.stringify(payload)}`);
  }

  if (payload?.errors?.length) {
    throw new Error(payload.errors.map((error) => error.message).filter(Boolean).join(' ') || 'Shopify GraphQL returned errors.');
  }

  const result = hidden ? payload?.data?.tagsAdd : payload?.data?.tagsRemove;
  const userErrors = Array.isArray(result?.userErrors) ? result.userErrors : [];

  if (userErrors.length > 0) {
    throw new Error(userErrors.map((error) => error.message).filter(Boolean).join(' ') || 'Shopify rejected the visibility change.');
  }

  return Array.isArray(result?.node?.tags) ? result.node.tags : [];
}

function readRequestBody(req: VercelRequest) {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }

  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as Record<string, unknown>;
  }

  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed.' });
    }

    const body = readRequestBody(req);
    const productId = typeof body?.productId === 'string' ? body.productId.trim() : '';
    const hidden = typeof body?.hidden === 'boolean' ? body.hidden : null;

    if (!productId || hidden === null) {
      return res.status(400).json({ error: 'productId and hidden are required.' });
    }

    const shop = normalizeShop(readEnv('SHOPIFY_SHOP'));
    if (!shop) {
      return res.status(500).json({ error: 'Missing SHOPIFY_SHOP environment variable.' });
    }

    const accessToken = await getAccessToken(shop);
    const tags = await updateProductVisibility(shop, accessToken, productId, hidden);
    return res.status(200).json({ ok: true, tags });
  } catch (error) {
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update Shopify product visibility.' });
  }
}
