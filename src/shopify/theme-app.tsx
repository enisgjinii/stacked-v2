import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from '@mui/material/styles';
import { MaterialConfigurator } from '../components/MaterialConfigurator';
import { configuratorTheme } from '../configuratorTheme';
import type { Charm, SlotCharm } from '../types/database';
import '../index.css';

interface ThemePreviewDiscountRule {
  minimumQuantity: number;
  type: 'percentage' | 'fixed';
  value: number;
  label?: string;
}

interface ShopifyWindowShape {
  shop?: string;
}

export interface ThemeMountConfig {
  charms: Charm[];
  bandModelUrl?: string;
  mobileOptimized?: boolean;
  cartUrl?: string;
  redirectToCart?: boolean;
  previewDiscountRules?: ThemePreviewDiscountRule[];
  apiBaseUrl?: string;
  shopDomain?: string;
}

/**
 * Extracts numeric variant ID from Shopify global ID format
 * Converts "gid://shopify/ProductVariant/12345" to "12345"
 */
function normalizeVariantId(variantId: string | null | undefined): string | null {
  if (!variantId) return null;

  const raw = String(variantId).trim();
  if (!raw) return null;

  // If already a plain numeric ID string, keep it as-is.
  if (/^\d+$/.test(raw)) {
    return raw;
  }

  // Extract numeric part from global ID format.
  const match = raw.match(/(\d+)$/);
  return match?.[1] ?? null;
}

function readConfig(rootElement: HTMLElement): ThemeMountConfig | null {
  const configId = rootElement.dataset.configId;
  if (!configId) {
    return null;
  }

  const scriptElement = document.getElementById(configId);
  if (!scriptElement?.textContent) {
    return null;
  }

  try {
    return JSON.parse(scriptElement.textContent) as ThemeMountConfig;
  } catch {
    return null;
  }
}

function readShopDomainFromWindow() {
  const shopifyWindow = window as typeof window & { Shopify?: ShopifyWindowShape };
  return shopifyWindow.Shopify?.shop?.trim() || undefined;
}

async function addSelectionToShopifyCart(slots: SlotCharm[], config: ThemeMountConfig) {
  const filledSlots = slots.filter((slot): slot is SlotCharm & { charm: Charm } => slot.charm !== null);
  const selectionSummary = filledSlots.map((slot) => `S${slot.position + 1}:${slot.charm.name}`).join(' | ');

  const grouped = new Map<string, {
    id: string;
    quantity: number;
    properties: Record<string, string>;
    slotPositions: number[];
  }>();

  for (const slot of filledSlots) {
    const charm = slot.charm;
    const variantId = normalizeVariantId(charm.shopify_variant_id);

    if (!variantId) {
      throw new Error(`Missing or invalid Shopify variant ID for ${charm.name}.`);
    }

    const existing = grouped.get(variantId);
    if (existing) {
      existing.quantity += 1;
      existing.slotPositions.push(slot.position + 1);
      continue;
    }

    grouped.set(variantId, {
      id: variantId,
      quantity: 1,
      properties: {
        'Stacked Charm': charm.name,
        'Stacked Charm ID': charm.id,
        'Stacked Selection Count': String(filledSlots.length),
        'Stacked Selection Summary': selectionSummary,
        ...(charm.thumbnail_url ? { 'Stacked Thumbnail': charm.thumbnail_url } : {}),
        ...(charm.model_url ? { 'Stacked Model': charm.model_url } : {}),
      },
      slotPositions: [slot.position + 1],
    });
  }

  const items: Array<{ id: string; quantity: number; properties: Record<string, string> }> = Array.from(grouped.values()).map(({ slotPositions, ...item }) => ({
    ...item,
    properties: {
      ...item.properties,
      ...(slotPositions.length === 1
        ? { 'Stacked Slot': String(slotPositions[0]) }
        : { 'Stacked Slots': slotPositions.join(', ') }),
    },
  }));

  const response = await fetch('/cart/add.js', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ items }),
  });

  if (!response.ok) {
    let reason = `HTTP ${response.status}`;

    try {
      const payload = await response.json() as { description?: string; message?: string };
      reason = payload.description || payload.message || reason;
    } catch {
      try {
        const text = (await response.text()).trim();
        if (text) {
          reason = text;
        }
      } catch {
        // keep default reason
      }
    }

    throw new Error(`Unable to add selected charms to cart. Shopify rejected: ${reason}.`);
  }

  if (config.redirectToCart !== false) {
    window.location.assign(config.cartUrl || '/cart');
  }
}

export function mountThemeConfigurator(rootElement: HTMLElement) {
  const config = readConfig(rootElement);
  if (!config) {
    return;
  }

  createRoot(rootElement).render(
    <StrictMode>
      <ThemeProvider theme={configuratorTheme}>
        <MaterialConfigurator
          loadingOverride={false}
          addSelectionToCart={(slots) => addSelectionToShopifyCart(slots, config)}
          previewDiscountRules={config.previewDiscountRules}
          previewDiscountRulesUrl={config.apiBaseUrl ? `${config.apiBaseUrl.replace(/\/$/, '')}/api/shopify/discounts` : undefined}
          shopDomain={config.shopDomain ?? readShopDomainFromWindow()}
        />
      </ThemeProvider>
    </StrictMode>
  );
}
