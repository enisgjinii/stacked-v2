export interface QuantityDiscountRule {
  minimumQuantity: number;
  type: 'percentage' | 'fixed';
  value: number;
  label?: string;
}

interface ShopifyDiscountsPayload {
  rules?: QuantityDiscountRule[];
  error?: unknown;
  details?: unknown;
}

function inferShopDomainFromUrl(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const shop = (params.get('shop') ?? '').trim();
    return shop || null;
  } catch {
    return null;
  }
}

function extractErrorMessage(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed && trimmed !== '[object Object]' ? trimmed : null;
  }

  if (value instanceof Error) {
    return extractErrorMessage(value.message);
  }

  if (Array.isArray(value)) {
    const combined = value
      .map((entry) => extractErrorMessage(entry))
      .filter((entry): entry is string => Boolean(entry))
      .join(' ');

    return combined || null;
  }

  if (!value || typeof value !== 'object') {
    return null;
  }

  const record = value as Record<string, unknown>;

  for (const key of ['message', 'description', 'detail', 'title']) {
    const message = extractErrorMessage(record[key]);
    if (message) {
      return message;
    }
  }

  for (const key of ['error', 'details']) {
    const message = extractErrorMessage(record[key]);
    if (message) {
      return message;
    }
  }

  return null;
}

export async function fetchDiscountRulesFromShopifyStore(
  endpoint = '/api/shopify/discounts',
  shopDomain?: string,
): Promise<QuantityDiscountRule[]> {
  const url = new URL(endpoint, window.location.href);
  const resolvedShopDomain = shopDomain?.trim() || inferShopDomainFromUrl();

  if (resolvedShopDomain) {
    url.searchParams.set('shop', resolvedShopDomain);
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
      const extractedMessage = extractErrorMessage(payload);
      if (extractedMessage) {
        message = extractedMessage;
      }
    } catch {
      // Keep the default fallback message.
    }

    throw new Error(message);
  }

  const payload = (await response.json()) as ShopifyDiscountsPayload;
  return Array.isArray(payload.rules) ? payload.rules : [];
}
