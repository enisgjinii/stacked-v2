import type { Charm } from '../types/database';
import { IMAGE_PLACEHOLDER_SRC, sortCharmsForDisplay } from './charmCatalog';

interface ShopifyProductImage {
  src?: string | null;
}

interface ShopifyProductVariant {
  id: number;
  price?: string;
  available?: boolean;
}

interface ShopifyStoreProduct {
  id?: number;
  handle?: string;
  title?: string;
  body_html?: string;
  product_type?: string;
  tags?: string;
  available?: boolean;
  image?: ShopifyProductImage | null;
  images?: ShopifyProductImage[];
  variants?: ShopifyProductVariant[];
}

interface ShopifyProductsPayload {
  products?: ShopifyStoreProduct[];
}

const PRODUCTS_PAGE_LIMIT = 250;
const MAX_PRODUCT_PAGES = 6;
const productRequestCache = new Map<string, Promise<ShopifyStoreProduct[]>>();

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
  const firstPrice = product.variants?.[0]?.price;
  const parsed = firstPrice ? Number(firstPrice) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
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
  const fromType = slugify(product.product_type ?? '');
  if (fromType) {
    return fromType;
  }

  const firstTag = (product.tags ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)[0];

  return firstTag ? slugify(firstTag) : 'shopify';
}

async function fetchProductsPage(sinceId?: number): Promise<ShopifyStoreProduct[]> {
  const cacheKey = sinceId ? `since:${sinceId}` : 'since:0';
  const existing = productRequestCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const request = (async () => {
    const query = new URLSearchParams({ limit: String(PRODUCTS_PAGE_LIMIT) });
    if (sinceId) {
      query.set('since_id', String(sinceId));
    }

    const response = await fetch(`/products.json?${query.toString()}`, {
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Shopify products request failed (${response.status}).`);
    }

    const payload = (await response.json()) as ShopifyProductsPayload;
    return Array.isArray(payload.products) ? payload.products : [];
  })();

  productRequestCache.set(cacheKey, request);
  return request;
}

async function fetchAllStoreProducts(): Promise<ShopifyStoreProduct[]> {
  const all: ShopifyStoreProduct[] = [];
  let sinceId: number | undefined;

  for (let page = 0; page < MAX_PRODUCT_PAGES; page += 1) {
    const pageProducts = await fetchProductsPage(sinceId);
    if (pageProducts.length === 0) {
      break;
    }

    all.push(...pageProducts);

    if (pageProducts.length < PRODUCTS_PAGE_LIMIT) {
      break;
    }

    const lastId = pageProducts[pageProducts.length - 1]?.id;
    if (!lastId) {
      break;
    }

    sinceId = lastId;
  }

  return all;
}

function buildSeedLookup(seedCharms: Charm[]) {
  const byKey = new Map<string, Charm>();

  seedCharms.forEach((charm) => {
    const keys = [
      charm.shopify_product_id,
      charm.shopify_product_id.replace(/^charm-/, ''),
      slugify(charm.name),
    ].filter(Boolean);

    keys.forEach((key) => {
      byKey.set(key.toLowerCase(), charm);
    });
  });

  return byKey;
}

function toCharm(product: ShopifyStoreProduct, fallback: Charm | undefined): Charm {
  const now = new Date().toISOString();
  const handle = (product.handle ?? '').trim();
  const fallbackId = handle || (typeof product.id === 'number' ? String(product.id) : slugify(product.title ?? ''));
  const firstVariantId = product.variants?.[0]?.id;
  const title = (product.title ?? '').trim();

  return {
    id: fallback?.id ?? `shopify-${fallbackId}`,
    shopify_product_id: handle || fallback?.shopify_product_id || fallbackId,
    shopify_variant_id: firstVariantId ? String(firstVariantId) : fallback?.shopify_variant_id,
    name: title || fallback?.name || 'Untitled product',
    description: product.body_html ?? fallback?.description ?? '',
    price: readProductPrice(product) || fallback?.price || 0,
    model_url: fallback?.model_url ?? '',
    thumbnail_url: normalizeImageUrl(readProductImage(product) || fallback?.thumbnail_url || IMAGE_PLACEHOLDER_SRC),
    category: fallback?.category ?? readProductCategory(product),
    in_stock: readProductStock(product),
    created_at: fallback?.created_at ?? now,
    updated_at: now,
  };
}

export async function fetchCharmsFromShopifyStore(seedCharms: Charm[]): Promise<Charm[]> {
  const products = await fetchAllStoreProducts();
  if (products.length === 0) {
    return sortCharmsForDisplay(seedCharms);
  }

  const seedLookup = buildSeedLookup(seedCharms);

  const mapped = products.map((product) => {
    const handle = (product.handle ?? '').toLowerCase();
    const titleKey = slugify(product.title ?? '').toLowerCase();
    const fallback = seedLookup.get(handle) ?? seedLookup.get(titleKey);
    return toCharm(product, fallback);
  });

  return sortCharmsForDisplay(mapped.filter((charm) => charm.in_stock));
}
