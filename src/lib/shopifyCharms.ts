import type { Charm } from '../types/database';
import { hasCharmModel, IMAGE_PLACEHOLDER_SRC, sortCharmsForDisplay } from './charmCatalog';
import { hasConfiguratorHiddenTag } from '../../shared/configuratorVisibility';
import { charmsData } from '../data/charms';

interface ShopifyProductImage {
  src?: string | null;
}

interface ShopifyProductVariant {
  id: number | string;
  price?: string;
  available?: boolean;
}

interface ShopifyStoreProduct {
  id?: number | string;
  handle?: string;
  title?: string;
  body_html?: string;
  model_url?: string;
  model_sources?: Array<{
    url?: string;
    format?: string;
    mimeType?: string;
  }>;
  product_type?: string;
  tags?: string;
  available?: boolean;
  image?: ShopifyProductImage | null;
  images?: ShopifyProductImage[];
  variants?: ShopifyProductVariant[];
}

interface ShopifyProductsPayload {
  currencyCode?: string;
  products?: ShopifyStoreProduct[];
}

function readMarketCurrencyFromUrl(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = (params.get('market_currency') ?? '').trim().toUpperCase();
    return fromQuery || null;
  } catch {
    return null;
  }
}

function normalizeLookupKey(value: string | null | undefined) {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const localCharmLookup = new Map<string, Charm>();

charmsData.forEach((charm) => {
  const keys = [
    normalizeLookupKey(charm.shopify_product_id),
    normalizeLookupKey(charm.id),
    normalizeLookupKey(charm.name),
  ].filter(Boolean);

  keys.forEach((key) => {
    if (!localCharmLookup.has(key)) {
      localCharmLookup.set(key, charm);
    }
  });
});

function normalizeImageUrl(url: string) {
  if (url.startsWith('//')) {
    return `https:${url}`;
  }

  return url;
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function readTagList(tags: string | undefined): string[] {
  return (tags ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function readProductImage(product: ShopifyStoreProduct): string | null {
  const direct = product.image?.src;
  if (typeof direct === 'string' && direct) {
    return direct;
  }

  const first = product.images?.[0]?.src;
  if (typeof first === 'string' && first) {
    return first;
  }

  return null;
}

function readProductPrice(product: ShopifyStoreProduct): number {
  if (!Array.isArray(product.variants) || product.variants.length === 0) {
    return 0;
  }

  const prices = product.variants
    .map((variant) => Number(variant.price))
    .filter((price) => Number.isFinite(price));

  if (prices.length === 0) {
    return 0;
  }

  return Math.min(...prices);
}

function readProductStock(product: ShopifyStoreProduct): boolean {
  if (typeof product.available === 'boolean') {
    return product.available;
  }

  if (!Array.isArray(product.variants) || product.variants.length === 0) {
    return true;
  }

  return product.variants.some((variant) => variant.available === true);
}

function readProductCategory(product: ShopifyStoreProduct): string {
  const tags = readTagList(product.tags);

  const explicitCategoryTag = tags
    .map((tag) => {
      const match = tag.match(/^(category|filter)\s*:\s*(.+)$/i);
      return match?.[2]?.trim() ?? '';
    })
    .find(Boolean);

  const fromExplicitTag = slugify(explicitCategoryTag ?? '');
  if (fromExplicitTag) {
    return fromExplicitTag;
  }

  const fromType = slugify(product.product_type ?? '');
  if (fromType) {
    return fromType;
  }

  const firstTag = tags[0];

  return firstTag ? slugify(firstTag) : 'shopify';
}

function readProductModelUrl(product: ShopifyStoreProduct): string {
  const sources = Array.isArray(product.model_sources) ? product.model_sources : [];
  const validSources = sources.filter((source) => typeof source?.url === 'string' && source.url);

  const preferredSource =
    validSources.find((source) => (source.format ?? '').toLowerCase() === 'glb')
    ?? validSources.find((source) => (source.format ?? '').toLowerCase() === 'usdz')
    ?? validSources[0];

  if (preferredSource?.url) {
    return preferredSource.url;
  }

  return (product.model_url ?? '').trim();
}

function findLocalCharmFallback(product: ShopifyStoreProduct) {
  const keys = [
    normalizeLookupKey(product.handle),
    normalizeLookupKey(String(product.id ?? '')),
    normalizeLookupKey(product.title),
  ].filter(Boolean);

  for (const key of keys) {
    const match = localCharmLookup.get(key);
    if (match) {
      return match;
    }
  }

  return null;
}

async function fetchAdminProducts(): Promise<ShopifyProductsPayload> {
  const response = await fetch('/api/shopify/products', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Shopify admin products request failed (${response.status}).`);
  }

  return (await response.json()) as ShopifyProductsPayload;
}

async function fetchAllStoreProducts(): Promise<ShopifyProductsPayload> {
  return fetchAdminProducts();
}

function toCharm(product: ShopifyStoreProduct, currencyCode?: string): Charm {
  const now = new Date().toISOString();
  const localFallback = findLocalCharmFallback(product);
  const handle = (product.handle ?? '').trim();
  const fallbackId = handle || String(product.id ?? slugify(product.title ?? ''));
  const availableVariant = product.variants?.find((variant) => variant.available === true);
  const firstVariantId = availableVariant?.id ?? product.variants?.[0]?.id;
  const title = (product.title ?? '').trim();
  const modelUrl = readProductModelUrl(product) || localFallback?.model_url || '';
  const thumbnailUrl = readProductImage(product) || localFallback?.thumbnail_url || IMAGE_PLACEHOLDER_SRC;
  const description = product.body_html ?? localFallback?.description ?? '';
  const derivedCategory = readProductCategory(product);
  const category = derivedCategory === 'shopify' && localFallback?.category
    ? localFallback.category
    : derivedCategory;
  const price = readProductPrice(product) || localFallback?.price || 0;

  return {
    id: `shopify-${fallbackId}`,
    shopify_product_id: handle || fallbackId,
    shopify_variant_id: firstVariantId ? String(firstVariantId) : null,
    name: title || localFallback?.name || 'Untitled product',
    description,
    price,
    currency_code: currencyCode?.trim() ? currencyCode : null,
    model_url: modelUrl,
    thumbnail_url: normalizeImageUrl(thumbnailUrl),
    category,
    in_stock: readProductStock(product),
    created_at: now,
    updated_at: now,
  };
}

export async function fetchCharmsFromShopifyStore(): Promise<Charm[]> {
  const payload = await fetchAllStoreProducts();
  const storefrontCurrencyCode = readMarketCurrencyFromUrl();
  const resolvedCurrencyCode = storefrontCurrencyCode || payload.currencyCode;
  const products = Array.isArray(payload.products)
    ? payload.products.filter((product) => !hasConfiguratorHiddenTag(product.tags))
    : [];
  if (products.length === 0) {
    return [];
  }

  const mapped = products
    .map((product) => toCharm(product, resolvedCurrencyCode))
    .filter((charm) => hasCharmModel(charm.model_url));

  return sortCharmsForDisplay(mapped);
}
