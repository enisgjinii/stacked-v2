export interface QuantityDiscountRule {
  minimumQuantity: number;
  type: 'percentage' | 'fixed';
  value: number;
  label?: string;
}

interface ShopifyDiscountsPayload {
  rules?: QuantityDiscountRule[];
  error?: string;
  details?: unknown;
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
    let message = `Shopify admin discounts request failed (${response.status}).`;

    try {
      const payload = (await response.json()) as ShopifyDiscountsPayload;
      if (payload?.error) {
        message = payload.error;
      }
    } catch {
      // Keep the default fallback message.
    }

    throw new Error(message);
  }

  const payload = (await response.json()) as ShopifyDiscountsPayload;
  return Array.isArray(payload.rules) ? payload.rules : [];
}
