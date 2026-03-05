import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from '@mui/material/styles';
import { MaterialConfigurator } from '../components/MaterialConfigurator';
import { configuratorTheme } from '../configuratorTheme';
import type { Charm } from '../types/database';
import '../index.css';

export interface ThemeMountConfig {
  charms: Charm[];
  bandModelUrl?: string;
  mobileOptimized?: boolean;
  cartUrl?: string;
  redirectToCart?: boolean;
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

async function addSelectionToShopifyCart(charms: Charm[], config: ThemeMountConfig) {
  const items = charms.map((charm, index) => {
    const variantId = charm.shopify_variant_id;

    if (!variantId) {
      throw new Error(`Missing Shopify variant ID for ${charm.name}.`);
    }

    return {
      id: Number(variantId),
      quantity: 1,
      properties: {
        'Stacked Slot': String(index + 1),
      },
    };
  });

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
          charmsOverride={config.charms}
          loadingOverride={false}
          bandModelUrl={config.bandModelUrl}
          mobileOptimized3D={config.mobileOptimized ?? true}
          addSelectionToCart={(charms) => addSelectionToShopifyCart(charms, config)}
        />
      </ThemeProvider>
    </StrictMode>
  );
}
