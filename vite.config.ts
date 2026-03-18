import type { IncomingMessage } from 'node:http';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { CONFIGURATOR_HIDDEN_TAG } from './shared/configuratorVisibility';
import { getShopifyAdminAccessToken, normalizeShop } from './shared/shopifyAdminAuth';

const SHOPIFY_API_VERSION = '2025-01';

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

interface AdminAutomaticDiscountNode {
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

interface AdminDiscountsResponse {
  errors?: Array<Record<string, unknown>>;
  data?: {
    automaticDiscountNodes?: {
      edges?: Array<{
        node?: {
          automaticDiscount?: AdminAutomaticDiscountNode | null;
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

const PRODUCTS_QUERY = `#graphql
  query ProductsPage($first: Int!, $after: String) {
    shop {
      currencyCode
    }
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
          description
          descriptionHtml
          productType
          tags
          featuredImage {
            url
          }
          images(first: 6) {
            edges {
              node {
                url
              }
            }
          }
          modelMetafield: metafield(namespace: "custom", key: "model_url") {
            value
          }
          media(first: 10) {
            edges {
              node {
                mediaContentType
                ... on Model3d {
                  sources {
                    url
                    format
                    mimeType
                  }
                }
              }
            }
          }
          variants(first: 50) {
            edges {
              node {
                id
                price
                availableForSale
              }
            }
          }
        }
      }
    }
  }
`;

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

const ACCESS_SCOPES_QUERY = `#graphql
  query AppScopes {
    currentAppInstallation {
      accessScopes {
        handle
      }
    }
  }
`;

async function fetchAllAdminProducts(shop: string, accessToken: string) {
  const products: Array<Record<string, unknown>> = [];
  let currencyCode = '';
  let hasNextPage = true;
  let after: string | null = null;

  while (hasNextPage) {
    const response = await fetch(`https://${shop}.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': accessToken,
      },
      body: JSON.stringify({
        query: PRODUCTS_QUERY,
        variables: {
          first: 250,
          after,
        },
      }),
    });

    const payload = (await response.json().catch(() => null)) as AdminProductsResponse | null;

    if (!response.ok) {
      throw new Error(`Shopify GraphQL failed (${response.status}): ${JSON.stringify(payload)}`);
    }

    if (payload?.errors?.length) {
      throw new Error(`Shopify GraphQL errors: ${JSON.stringify(payload.errors)}`);
    }

    const connection = payload?.data?.products;
    currencyCode = typeof payload?.data?.shop?.currencyCode === 'string'
      ? payload.data.shop.currencyCode
      : currencyCode;
    const edges = Array.isArray(connection?.edges) ? connection.edges : [];

    edges.forEach((edge) => {
      const node = edge?.node;
      if (!node) {
        return;
      }

      const variants = Array.isArray(node?.variants?.edges)
        ? node.variants.edges.map((variantEdge) => {
            const variantNode = variantEdge?.node;
            return {
              id: variantNode?.id,
              price: variantNode?.price,
              available: variantNode?.availableForSale === true,
            };
          })
        : [];

      const images = Array.isArray(node.images?.edges)
        ? node.images.edges
          .map((imageEdge) => imageEdge?.node?.url)
          .filter((url): url is string => typeof url === 'string' && url.length > 0)
          .map((url) => ({ src: url }))
        : [];

      const modelSources = Array.isArray(node.media?.edges)
        ? node.media.edges
          .flatMap((mediaEdge) => {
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

      const preferredModelSource =
        modelSources.find((source) => source.format.toLowerCase() === 'glb')
        ?? modelSources.find((source) => source.format.toLowerCase() === 'usdz')
        ?? modelSources[0];

      products.push({
        id: node.id,
        handle: node.handle,
        title: node.title,
        body_html: node.descriptionHtml ?? node.description ?? '',
        model_url: preferredModelSource?.url ?? node.modelMetafield?.value ?? '',
        model_sources: modelSources,
        product_type: node.productType ?? '',
        tags: Array.isArray(node.tags) ? node.tags.join(',') : '',
        available: variants.some((variant) => variant.available === true),
        image: node?.featuredImage?.url ? { src: node.featuredImage.url } : null,
        images,
        variants,
      });
    });

    hasNextPage = Boolean(connection?.pageInfo?.hasNextPage);
    after = connection?.pageInfo?.endCursor ?? null;
  }

  return {
    currencyCode,
    products,
  };
}

async function readJsonBody(request: IncomingMessage) {
  const chunks: Uint8Array[] = [];

  for await (const chunk of request) {
    chunks.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : new Uint8Array(chunk));
  }

  if (chunks.length === 0) {
    return null;
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

async function updateAdminProductVisibility(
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

function isAutomaticDiscountActive(discount: AdminAutomaticDiscountNode) {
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

function toPreviewDiscountRule(discount: AdminAutomaticDiscountNode) {
  if (!isAutomaticDiscountActive(discount)) {
    return null;
  }

  if (discount.minimumRequirement?.__typename !== 'DiscountMinimumQuantity') {
    return null;
  }

  if (discount.customerGets?.items?.__typename !== 'AllDiscountItems' || discount.customerGets.items.allItems !== true) {
    return null;
  }

  const minimumQuantity = Number(discount.minimumRequirement.greaterThanOrEqualToQuantity);
  if (!Number.isFinite(minimumQuantity) || minimumQuantity <= 0) {
    return null;
  }

  const value = discount.customerGets.value;
  if (value?.__typename === 'DiscountPercentage') {
    const percentage = Number(value.percentage);
    if (!Number.isFinite(percentage) || percentage <= 0) {
      return null;
    }

    return {
      minimumQuantity: Math.floor(minimumQuantity),
      type: 'percentage' as const,
      value: normalizeDiscountPercentage(percentage),
      label: discount.title?.trim() || undefined,
    };
  }

  if (value?.__typename === 'DiscountAmount') {
    const amount = Number(value.amount?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return null;
    }

    return {
      minimumQuantity: Math.floor(minimumQuantity),
      type: 'fixed' as const,
      value: amount,
      label: discount.title?.trim() || undefined,
    };
  }

  return null;
}

async function fetchAdminDiscountRules(shop: string, accessToken: string) {
  const response = await fetch(`https://${shop}.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': accessToken,
    },
    body: JSON.stringify({
      query: AUTOMATIC_DISCOUNTS_QUERY,
      variables: {
        first: 100,
      },
    }),
  });

  const payload = (await response.json().catch(() => null)) as AdminDiscountsResponse | null;

  if (!response.ok) {
    throw new Error(`Shopify discounts GraphQL failed (${response.status}): ${JSON.stringify(payload)}`);
  }

  if (payload?.errors?.length) {
    const error = new Error(payload.errors.map((entry) => String((entry as { message?: string }).message ?? '')).filter(Boolean).join(' ') || 'Shopify discounts GraphQL returned errors.') as Error & {
      graphQLErrors?: Array<Record<string, unknown>>;
    };
    error.graphQLErrors = payload.errors;
    throw error;
  }

  return (payload?.data?.automaticDiscountNodes?.edges ?? [])
    .map((edge) => edge.node?.automaticDiscount ?? null)
    .filter((discount): discount is AdminAutomaticDiscountNode => Boolean(discount))
    .map(toPreviewDiscountRule)
    .filter((rule): rule is NonNullable<ReturnType<typeof toPreviewDiscountRule>> => Boolean(rule))
    .sort((left, right) => right.minimumQuantity - left.minimumQuantity);
}

async function fetchAdminAppScopes(shop: string, accessToken: string) {
  const response = await fetch(`https://${shop}.myshopify.com/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': accessToken,
    },
    body: JSON.stringify({
      query: ACCESS_SCOPES_QUERY,
    }),
  });

  const payload = (await response.json().catch(() => null)) as {
    errors?: Array<{ message?: string }>;
    data?: {
      currentAppInstallation?: {
        accessScopes?: Array<{ handle?: string }>;
      } | null;
    };
  } | null;

  if (!response.ok) {
    throw new Error(`Shopify scopes GraphQL failed (${response.status}): ${JSON.stringify(payload)}`);
  }

  if (payload?.errors?.length) {
    throw new Error(payload.errors.map((error) => error.message).filter(Boolean).join(' ') || 'Shopify scopes GraphQL returned errors.');
  }

  return (payload?.data?.currentAppInstallation?.accessScopes ?? [])
    .map((scope) => scope?.handle)
    .filter((scope): scope is string => typeof scope === 'string' && scope.length > 0)
    .sort((left, right) => left.localeCompare(right));
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const shop = normalizeShop(env.SHOPIFY_SHOP);
  const clientId = env.SHOPIFY_CLIENT_ID;
  const clientSecret = env.SHOPIFY_CLIENT_SECRET;
  const adminAccessToken = env.SHOPIFY_ADMIN_ACCESS_TOKEN;

  return {
    plugins: [
      react(),
      {
        name: 'shopify-admin-products-endpoint',
        configureServer(server) {
          server.middlewares.use('/api/shopify/products', async (_req, res) => {
            try {
              if (!shop) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Missing SHOPIFY_SHOP.' }));
                return;
              }

              const accessToken = await getShopifyAdminAccessToken({
                shop,
                clientId,
                clientSecret,
                staticToken: adminAccessToken,
              });
              const { currencyCode, products } = await fetchAllAdminProducts(shop, accessToken);

              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ currencyCode, products }));
            } catch (error) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                error: error instanceof Error ? error.message : 'Failed to fetch Shopify products.',
              }));
            }
          });

          server.middlewares.use('/api/shopify/discounts', async (_req, res) => {
            try {
              if (!shop) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Missing SHOPIFY_SHOP.' }));
                return;
              }

              const accessToken = await getShopifyAdminAccessToken({
                shop,
                clientId,
                clientSecret,
                staticToken: adminAccessToken,
              });

              let rules;
              try {
                rules = await fetchAdminDiscountRules(shop, accessToken);
              } catch (error) {
                const errorWithGraphQL = error as Error & {
                  graphQLErrors?: Array<Record<string, unknown>>;
                };

                if (
                  hasReadDiscountsScopeError(errorWithGraphQL.graphQLErrors)
                  && clientId?.trim()
                  && clientSecret?.trim()
                ) {
                  const refreshedToken = await getShopifyAdminAccessToken({
                    shop,
                    clientId,
                    clientSecret,
                    staticToken: adminAccessToken,
                    forceRefresh: true,
                  });

                  if (refreshedToken !== accessToken) {
                    rules = await fetchAdminDiscountRules(shop, refreshedToken);
                  } else {
                    throw error;
                  }
                } else {
                  throw error;
                }
              }

              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: true, rules }));
            } catch (error) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                error: error instanceof Error ? error.message : 'Failed to fetch Shopify discounts.',
              }));
            }
          });

          server.middlewares.use('/api/shopify/scopes', async (_req, res) => {
            try {
              if (!shop) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Missing SHOPIFY_SHOP.' }));
                return;
              }

              const accessToken = await getShopifyAdminAccessToken({
                shop,
                clientId,
                clientSecret,
                staticToken: adminAccessToken,
                forceRefresh: true,
              });

              const scopes = await fetchAdminAppScopes(shop, accessToken);

              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                ok: true,
                shop: `${shop}.myshopify.com`,
                scopes,
                hasReadDiscounts: scopes.includes('read_discounts'),
              }));
            } catch (error) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                error: error instanceof Error ? error.message : 'Failed to fetch Shopify scopes.',
              }));
            }
          });

          server.middlewares.use('/api/shopify/product-visibility', async (req, res) => {
            try {
              if (req.method !== 'POST') {
                res.statusCode = 405;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Method not allowed.' }));
                return;
              }

              if (!shop) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Missing SHOPIFY_SHOP.' }));
                return;
              }

              const body = await readJsonBody(req);
              const productId = typeof body?.productId === 'string' ? body.productId.trim() : '';
              const hidden = typeof body?.hidden === 'boolean' ? body.hidden : null;

              if (!productId || hidden === null) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'productId and hidden are required.' }));
                return;
              }

              const accessToken = await getShopifyAdminAccessToken({
                shop,
                clientId,
                clientSecret,
                staticToken: adminAccessToken,
              });
              const tags = await updateAdminProductVisibility(shop, accessToken, productId, hidden);

              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: true, tags }));
            } catch (error) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                error: error instanceof Error ? error.message : 'Failed to update Shopify product visibility.',
              }));
            }
          });
        },
      },
    ],
    server: {
      port: 3010,
      strictPort: false,
    },
    resolve: {
      dedupe: ['@emotion/react', '@emotion/styled', 'react', 'react-dom'],
    },
    optimizeDeps: {
      include: ['@emotion/react', '@emotion/styled'],
      exclude: ['lucide-react'],
    },
  };
});
