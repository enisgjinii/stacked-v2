interface TokenResponse {
  access_token?: string;
  expires_in?: number;
}

interface GetAccessTokenOptions {
  shop: string;
  clientId?: string;
  clientSecret?: string;
  staticToken?: string;
  forceRefresh?: boolean;
}

interface CachedToken {
  shop: string;
  clientId: string;
  accessToken: string;
  expiresAt: number;
}

const TOKEN_EXPIRY_SAFETY_WINDOW_MS = 60_000;

let cachedToken: CachedToken | null = null;

export function normalizeShop(value?: string) {
  if (!value) {
    return '';
  }

  const cleaned = value.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return cleaned.endsWith('.myshopify.com')
    ? cleaned.slice(0, -'.myshopify.com'.length)
    : cleaned;
}

function readCachedToken(shop: string, clientId: string) {
  if (!cachedToken) {
    return null;
  }

  if (cachedToken.shop !== shop || cachedToken.clientId !== clientId) {
    return null;
  }

  if (Date.now() >= cachedToken.expiresAt - TOKEN_EXPIRY_SAFETY_WINDOW_MS) {
    return null;
  }

  return cachedToken.accessToken;
}

async function fetchFreshAccessToken(shop: string, clientId: string, clientSecret: string) {
  const response = await fetch(`https://${shop}.myshopify.com/admin/oauth/access_token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Token request failed (${response.status}): ${body}`);
  }

  const payload = (await response.json()) as TokenResponse;
  if (!payload?.access_token) {
    throw new Error('Token request succeeded but access_token was missing.');
  }

  const expiresInMs = Math.max((payload.expires_in ?? 3600) * 1000, TOKEN_EXPIRY_SAFETY_WINDOW_MS * 2);
  cachedToken = {
    shop,
    clientId,
    accessToken: payload.access_token,
    expiresAt: Date.now() + expiresInMs,
  };

  return payload.access_token;
}

export async function getShopifyAdminAccessToken(options: GetAccessTokenOptions) {
  const { shop, clientId, clientSecret, staticToken, forceRefresh } = options;
  const trimmedStaticToken = staticToken?.trim();

  if (clientId?.trim() && clientSecret?.trim()) {
    const trimmedClientId = clientId.trim();
    const trimmedClientSecret = clientSecret.trim();
    if (!forceRefresh) {
      const cached = readCachedToken(shop, trimmedClientId);
      if (cached) {
        return cached;
      }
    }

    try {
      return await fetchFreshAccessToken(shop, trimmedClientId, trimmedClientSecret);
    } catch (error) {
      if (trimmedStaticToken) {
        console.warn('Falling back to SHOPIFY_ADMIN_ACCESS_TOKEN after automatic token refresh failed.', error);
        return trimmedStaticToken;
      }

      throw error;
    }
  }

  if (trimmedStaticToken) {
    return trimmedStaticToken;
  }

  throw new Error('Missing Shopify credentials. Set SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET, or provide SHOPIFY_ADMIN_ACCESS_TOKEN as a fallback.');
}
