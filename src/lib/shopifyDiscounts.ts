export interface QuantityDiscountRule {
  minimumQuantity: number;
  type: 'percentage' | 'fixed';
  value: number;
  label?: string;
}

interface ShopifyDiscountsPayload {
  rules?: QuantityDiscountRule[];
}

export async function fetchDiscountRulesFromShopifyStore(
  endpoint = '/api/shopify/discounts',
  shopDomain?: string,
): Promise<QuantityDiscountRule[]> {
  const url = new URL(endpoint, window.location.href);

  if (shopDomain?.trim()) {
    url.searchParams.set('shop', shopDomain.trim());
  }

  const response = await fetch(url.toString(), {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Shopify admin discounts request failed (${response.status}).`);
  }

  const payload = (await response.json()) as ShopifyDiscountsPayload;
  return Array.isArray(payload.rules) ? payload.rules : [];
}
