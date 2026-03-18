import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getShopifyAdminAccessToken, normalizeShop } from '../../shared/shopifyAdminAuth';

const SHOPIFY_API_VERSION = '2025-01';

type RuntimeEnv = Record<string, string | undefined>;

interface AccessScopesResponse {
  errors?: Array<Record<string, unknown>>;
  data?: {
    currentAppInstallation?: {
      accessScopes?: Array<{
        handle?: string;
      }>;
    } | null;
  };
}

function readEnv(name: string): string | undefined {
  return (globalThis as { process?: { env?: RuntimeEnv } }).process?.env?.[name];
}

function setCorsHeaders(response: VercelResponse) {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

const ACCESS_SCOPES_QUERY = `#graphql
  query AppScopes {
    currentAppInstallation {
      accessScopes {
        handle
      }
    }
  }
`;

export default async function handler(request: VercelRequest, response: VercelResponse) {
  setCorsHeaders(response);

  if (request.method === 'OPTIONS') {
    response.status(204).end();
    return;
  }

  if (request.method !== 'GET') {
    response.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  try {
    const shop = normalizeShop(
      typeof request.query.shop === 'string'
        ? request.query.shop
        : readEnv('SHOPIFY_SHOP') ?? readEnv('SHOPIFY_SHOP_DOMAIN'),
    );

    if (!shop) {
      response.status(400).json({ error: 'Missing shop. Provide ?shop=your-store.myshopify.com or set SHOPIFY_SHOP / SHOPIFY_SHOP_DOMAIN.' });
      return;
    }

    const accessToken = await getShopifyAdminAccessToken({
      shop,
      clientId: readEnv('SHOPIFY_CLIENT_ID'),
      clientSecret: readEnv('SHOPIFY_CLIENT_SECRET'),
      staticToken: readEnv('SHOPIFY_ADMIN_ACCESS_TOKEN'),
      forceRefresh: true,
    });

    const shopifyResponse = await fetch(`https://${shop}.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': accessToken,
      },
      body: JSON.stringify({
        query: ACCESS_SCOPES_QUERY,
      }),
    });

    const payload = (await shopifyResponse.json().catch(() => null)) as AccessScopesResponse | null;

    if (!shopifyResponse.ok) {
      response.status(shopifyResponse.status).json({
        error: 'Shopify scope query failed.',
        details: payload,
      });
      return;
    }

    if (payload?.errors?.length) {
      response.status(502).json({
        error: 'Shopify scope query returned GraphQL errors.',
        details: payload.errors,
      });
      return;
    }

    const scopes = (payload?.data?.currentAppInstallation?.accessScopes ?? [])
      .map((scope) => scope?.handle)
      .filter((scope): scope is string => typeof scope === 'string' && scope.length > 0)
      .sort((left, right) => left.localeCompare(right));

    response.status(200).json({
      ok: true,
      shop: `${shop}.myshopify.com`,
      scopes,
      hasReadDiscounts: scopes.includes('read_discounts'),
    });
  } catch (error) {
    response.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to fetch app scopes.',
    });
  }
}
