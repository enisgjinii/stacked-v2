import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getShopifyAdminAccessToken, normalizeShop } from './lib/shopifyAdminAuth.js';

const SHOPIFY_API_VERSION = '2025-01';

type RuntimeEnv = Record<string, string | undefined>;

function readEnv(name: string): string | undefined {
  return (globalThis as { process?: { env?: RuntimeEnv } }).process?.env?.[name];
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as Error & { cause?: { code?: string; hostname?: string } }).cause;

    if (cause?.code === 'ENOTFOUND' && cause.hostname) {
      return `Could not reach Shopify store ${cause.hostname}. Check the shop domain and pass ?shop=your-store.myshopify.com if needed.`;
    }

    return error.message;
  }

  return 'Unknown error while fetching Shopify discounts.';
}

interface AutomaticDiscountsResponse {
  errors?: Array<Record<string, unknown>>;
  data?: {
    automaticDiscountNodes?: {
      edges?: Array<{
        node?: {
          automaticDiscount?: AutomaticDiscountNode | null;
        };
      }>;
    };
  };
}

function hasReadDiscountsScopeError(errors: Array<Record<string, unknown>> | undefined) {
  if (!Array.isArray(errors) || errors.length === 0) {
    return false;
  }

  const text = errors
    .map((error) => String((error as { message?: unknown }).message ?? ''))
    .join(' | ')
    .toLowerCase();

  return text.includes('access denied') && text.includes('read_discounts');
}

interface QuantityDiscountRule {
  minimumQuantity: number;
  type: 'percentage' | 'fixed';
  value: number;
  label?: string;
}

interface AutomaticDiscountNode {
  __typename?: string;
  title?: string;
  status?: string;
  startsAt?: string;
  endsAt?: string | null;
  minimumRequirement?: {
    __typename?: string;
    greaterThanOrEqualToQuantity?: string | number | null;
  } | null;
  customerGets?: {
    value?: {
      __typename?: string;
      percentage?: number | null;
      amount?: {
        amount?: string | number | null;
      } | null;
    } | null;
    items?: {
      __typename?: string;
      allItems?: boolean | null;
    } | null;
  } | null;
}

const AUTOMATIC_DISCOUNTS_QUERY = `#graphql
  query AutomaticDiscountsPreview($first: Int!) {
    automaticDiscountNodes(first: $first) {
      edges {
        node {
          automaticDiscount {
            __typename
            ... on DiscountAutomaticBasic {
              title
              status
              startsAt
              endsAt
              minimumRequirement {
                __typename
                ... on DiscountMinimumQuantity {
                  greaterThanOrEqualToQuantity
                }
              }
              customerGets {
                value {
                  __typename
                  ... on DiscountPercentage {
                    percentage
                  }
                  ... on DiscountAmount {
                    amount {
                      amount
                    }
                  }
                }
                items {
                  __typename
                  ... on AllDiscountItems {
                    allItems
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

function setCorsHeaders(response: VercelResponse) {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function isDiscountActive(discount: AutomaticDiscountNode) {
  if ((discount.status ?? '').toUpperCase() !== 'ACTIVE') {
    return false;
  }

  const now = Date.now();
  const startsAt = discount.startsAt ? Date.parse(discount.startsAt) : Number.NaN;
  const endsAt = discount.endsAt ? Date.parse(discount.endsAt) : Number.NaN;

  if (Number.isFinite(startsAt) && startsAt > now) {
    return false;
  }

  if (Number.isFinite(endsAt) && endsAt <= now) {
    return false;
  }

  return true;
}

function normalizeDiscountPercentage(value: number) {
  // Shopify Admin GraphQL returns percentage values as fractions:
  // 0.1 => 10%, 1 => 100%.
  return Number((value * 100).toFixed(4));
}

function toDiscountRule(discount: AutomaticDiscountNode): QuantityDiscountRule | null {
  if (!isDiscountActive(discount)) {
    return null;
  }

  if (discount.customerGets?.items?.__typename !== 'AllDiscountItems' || discount.customerGets.items.allItems !== true) {
    return null;
  }

  if (discount.minimumRequirement?.__typename !== 'DiscountMinimumQuantity') {
    return null;
  }

  const minimumQuantity = Number(discount.minimumRequirement.greaterThanOrEqualToQuantity);
  if (!Number.isFinite(minimumQuantity) || minimumQuantity <= 0) {
    return null;
  }

  const value = discount.customerGets.value;
  if (!value?.__typename) {
    return null;
  }

  if (value.__typename === 'DiscountPercentage') {
    const percentage = Number(value.percentage);
    if (!Number.isFinite(percentage) || percentage <= 0) {
      return null;
    }

    return {
      minimumQuantity: Math.floor(minimumQuantity),
      type: 'percentage',
      value: normalizeDiscountPercentage(percentage),
      label: discount.title?.trim() || undefined,
    };
  }

  if (value.__typename === 'DiscountAmount') {
    const amount = Number(value.amount?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return null;
    }

    return {
      minimumQuantity: Math.floor(minimumQuantity),
      type: 'fixed',
      value: amount,
      label: discount.title?.trim() || undefined,
    };
  }

  return null;
}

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

    const clientId = readEnv('SHOPIFY_CLIENT_ID');
    const clientSecret = readEnv('SHOPIFY_CLIENT_SECRET');
    const staticToken = readEnv('SHOPIFY_ADMIN_ACCESS_TOKEN');

    const accessToken = await getShopifyAdminAccessToken({
      shop,
      clientId,
      clientSecret,
      staticToken,
    });

    async function runDiscountQuery(token: string) {
      const shopifyResponse = await fetch(`https://${shop}.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': token,
        },
        body: JSON.stringify({
          query: AUTOMATIC_DISCOUNTS_QUERY,
          variables: { first: 100 },
        }),
      });

      const payload = (await shopifyResponse.json().catch(() => null)) as AutomaticDiscountsResponse | null;
      return { shopifyResponse, payload };
    }

    let { shopifyResponse, payload } = await runDiscountQuery(accessToken);

    if (
      payload?.errors?.length
      && hasReadDiscountsScopeError(payload.errors)
      && Boolean(clientId?.trim() && clientSecret?.trim())
    ) {
      const refreshedToken = await getShopifyAdminAccessToken({
        shop,
        clientId,
        clientSecret,
        staticToken,
        forceRefresh: true,
      });

      if (refreshedToken !== accessToken) {
        ({ shopifyResponse, payload } = await runDiscountQuery(refreshedToken));
      }
    }

    if (!shopifyResponse.ok) {
      response.status(shopifyResponse.status).json({
        error: 'Shopify discount query failed.',
        details: payload,
      });
      return;
    }

    if (payload?.errors?.length) {
      response.status(502).json({
        error: 'Shopify discount query returned GraphQL errors.',
        details: payload.errors,
      });
      return;
    }

    const rules = (payload?.data?.automaticDiscountNodes?.edges ?? [])
      .map((edge) => edge.node?.automaticDiscount ?? null)
      .filter((discount): discount is AutomaticDiscountNode => Boolean(discount))
      .map(toDiscountRule)
      .filter((rule): rule is QuantityDiscountRule => Boolean(rule))
      .sort((left, right) => right.minimumQuantity - left.minimumQuantity);

    response.status(200).json({
      ok: true,
      shop: `${shop}.myshopify.com`,
      rules,
    });
  } catch (error) {
    response.status(500).json({
      error: formatErrorMessage(error),
    });
  }
}
