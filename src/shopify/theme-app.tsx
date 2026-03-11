import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from '@mui/material/styles';
import { MaterialConfigurator } from '../components/MaterialConfigurator';
import { configuratorTheme } from '../configuratorTheme';
import type { Charm, SlotCharm } from '../types/database';
import '../index.css';

export interface ThemeMountConfig {
  charms: Charm[];
  bandModelUrl?: string;
  mobileOptimized?: boolean;
  cartUrl?: string;
  redirectToCart?: boolean;
}

/**
 * Extracts numeric variant ID from Shopify global ID format
 * Converts "gid://shopify/ProductVariant/12345" to "12345"
 */
function normalizeVariantId(variantId: string | null | undefined): number | null {
  if (!variantId) return null;
  
  // If already a plain number, return it
  const asNumber = Number(variantId);
  if (Number.isFinite(asNumber)) return asNumber;
  
  // Try to extract numeric part from global ID format
  const match = String(variantId).match(/(\d+)$/);
  if (match?.[1]) {
    const extracted = Number(match[1]);
    if (Number.isFinite(extracted)) return extracted;
  }
  
  return null;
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

async function addSelectionToShopifyCart(slots: SlotCharm[], config: ThemeMountConfig) {
  const filledSlots = slots.filter((slot): slot is SlotCharm & { charm: Charm } => slot.charm !== null);
  
  // Filter out out-of-stock items
  const availableSlots = filledSlots.filter((slot) => slot.charm.in_stock);
  const outOfStockNames = filledSlots.filter((slot) => !slot.charm.in_stock).map((slot) => slot.charm.name);

  if (availableSlots.length === 0) {
    throw new Error(`All selected charms are out of stock: ${outOfStockNames.join(', ')}`);
  }

  const selectionSummary = availableSlots.map((slot) => slot.charm.name).slice(0, 5).join(' | ');

  const items = availableSlots.map((slot) => {
    const charm = slot.charm;
    const variantId = normalizeVariantId(charm.shopify_variant_id);

    if (!variantId) {
      throw new Error(`Missing or invalid Shopify variant ID for ${charm.name}.`);
    }

    return {
      id: variantId,
      quantity: 1,
      properties: {
        'Stacked Slot': String(slot.position + 1),
        'Stacked Charm': charm.name,
        'Stacked Charm ID': charm.id,
        'Stacked Selection Count': String(availableSlots.length),
        'Stacked Selection Summary': selectionSummary,
        ...(charm.thumbnail_url ? { 'Stacked Thumbnail': charm.thumbnail_url } : {}),
        ...(charm.model_url ? { 'Stacked Model': charm.model_url } : {}),
      },
    };
  });

  if (outOfStockNames.length > 0) {
    console.warn(`Out of stock charms excluded from cart: ${outOfStockNames.join(', ')}`);
  }

  const response = await fetch('/cart/add.js', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ items }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(errorBody || 'Shopify cart request failed.');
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
        />
      </ThemeProvider>
    </StrictMode>
  );
}
