import { useEffect, useMemo, useReducer, useRef, useState, type ChangeEvent } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  CssBaseline,
  Grid,
  IconButton,
  InputBase,
  Paper,
  Stack,
  Typography,
  useMediaQuery,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded';
import ZoomOutRoundedIcon from '@mui/icons-material/ZoomOutRounded';
import CenterFocusStrongRoundedIcon from '@mui/icons-material/CenterFocusStrongRounded';
import FlipToFrontRoundedIcon from '@mui/icons-material/FlipToFrontRounded';
import FlipToBackRoundedIcon from '@mui/icons-material/FlipToBackRounded';
import { AnimatePresence, motion } from 'framer-motion';
import type { Charm, SlotCharm } from '../types/database';
import { useCharms } from '../hooks/useCharms';
import { useDiscountRules } from '../hooks/useDiscountRules';
import {
  BAND_MODEL_DIMENSION_TOLERANCE,
  BAND_MODEL_FILE_ACCEPT,
  DEFAULT_BAND_MODEL_URL,
  validateBandModelAgainstReference,
} from '../lib/bandModel';
import { hasCharmThumbnail, IMAGE_PLACEHOLDER_SRC, sortCharmsForDisplay } from '../lib/charmCatalog';
import { formatMoney, pickCurrencyCode } from '../lib/money';
import type { QuantityDiscountRule } from '../lib/shopifyDiscounts';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { MobileMaterialConfigurator } from './MobileMaterialConfigurator';
import { Scene3D } from './Scene3D';

const SLOT_COUNT = 6;
const IMAGE_FALLBACK_SRC = IMAGE_PLACEHOLDER_SRC;
const CONFIG_STORAGE_KEY = 'stacked-configurator-config';
const CONFIG_QUERY_PARAM = 'stack';
const CONFIG_QUERY_V2_PREFIX = 'v2.';
const SHARE_BASE_QUERY_PARAM = 'stack_share_base';
const BAND_MODEL_QUERY_PARAM = 'band_model_url';
const BAND_UPLOAD_ENABLED_QUERY_PARAM = 'band_upload_enabled';
const CARD_IMAGE_ZOOM_QUERY_PARAM = 'card_image_zoom';
const DEFAULT_CARD_IMAGE_ZOOM_SCALE = 1.12;
const SPRING = { type: 'spring', stiffness: 240, damping: 32, mass: 0.8 } as const;
const BAND_UPLOAD_FEEDBACK_DURATION_MS = 5000;

const LEGACY_PLACEMENTS_STORAGE_KEY = 'stacked-configurator-placements';

interface ConfigSnapshot {
  slots: SlotCharm[];
  selectedSlot: number;
}

interface PersistedConfigSnapshot {
  slots: Array<{
    position: number;
    charmId: string | null;
  }>;
  selectedSlot: number;
}

interface UrlSnapshotResult {
  snapshot: ConfigSnapshot;
  missingCharmIds: string[];
}

interface ConfiguratorHistoryState {
  past: ConfigSnapshot[];
  present: ConfigSnapshot;
  future: ConfigSnapshot[];
}

type ConfiguratorAction =
  | { type: 'hydrate'; snapshot: ConfigSnapshot }
  | { type: 'select_slot'; position: number }
  | { type: 'assign_charm'; charm: Charm }
  | { type: 'remove_charm'; position: number }
  | { type: 'swap_slots'; from: number; to: number }
  | { type: 'reset' }
  | { type: 'undo' }
  | { type: 'redo' };

interface CharmCardProps {
  charm: Charm;
  compact?: boolean;
  onAdd: (charm: Charm) => void;
  currencyCode?: string | null;
  imageZoomScale?: number;
}

interface MaterialConfiguratorProps {
  charmsOverride?: Charm[];
  loadingOverride?: boolean;
  addSelectionToCart?: (slots: SlotCharm[]) => Promise<void>;
  previewDiscountRules?: QuantityDiscountRule[];
  discountRulesEndpoint?: string;
  shopDomain?: string;
  bandModelUrl?: string;
}

interface ShopifyCartItemRequest {
  id: string;
  quantity: number;
  properties: Record<string, string>;
}

interface ParentCartRequestMessage {
  type: 'stacked:add-to-cart';
  source: 'stacked-configurator';
  requestId: string;
  items: ShopifyCartItemRequest[];
  redirectToCart: boolean;
  cartUrl?: string;
}

interface ParentCartResultMessage {
  type: 'stacked:add-to-cart:result';
  requestId: string;
  ok: boolean;
  error?: string;
  warning?: string;
}

interface ParentStorefrontContextMessage {
  type: 'stacked:storefront-context';
  source?: string;
  currencyCode?: string;
}

interface ShopifyWindowShape {
  currency?: {
    active?: string;
  };
  routes?: {
    root?: string;
  };
}

interface ShopifyPricingPreviewLine {
  id: string;
  quantity: number;
}

interface ParentPricingPreviewRequestMessage {
  type: 'stacked:request-pricing-preview';
  source: 'stacked-configurator';
  requestId: string;
  items: ShopifyPricingPreviewLine[];
}

interface ParentPricingPreviewResultMessage {
  type: 'stacked:pricing-preview:result';
  requestId: string;
  ok: boolean;
  subtotal?: number;
  total?: number;
  hasDiscount?: boolean;
  has_discount?: boolean;
  savings?: string;
  discountLabels?: string[];
  error?: string;
}

interface ParentMarketPricesRequestMessage {
  type: 'stacked:request-market-prices';
  source: 'stacked-configurator';
  requestId: string;
  items: Array<{
    variantId: string;
    productHandle: string;
  }>;
}

interface ParentMarketPricesResultMessage {
  type: 'stacked:market-prices:result';
  requestId: string;
  ok: boolean;
  prices?: Record<string, number>;
  error?: string;
}

interface DiscountPreview {
  subtotal: number;
  total: number;
  hasDiscount: boolean;
  savings: string | null;
  labels: string[];
}

interface StorefrontCartPayload {
  currency?: string;
}

interface StorefrontProductPayload {
  variants?: Array<{
    id?: number | string;
    price?: number | string;
  }>;
}

function readMarketCurrencyFromUrl(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const currencyCode = (params.get('market_currency') ?? '').trim().toUpperCase();
    return currencyCode || null;
  } catch {
    return null;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readCardImageZoomScaleFromUrl(): number {
  if (typeof window === 'undefined') {
    return DEFAULT_CARD_IMAGE_ZOOM_SCALE;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const rawValue = Number(params.get(CARD_IMAGE_ZOOM_QUERY_PARAM));

    if (!Number.isFinite(rawValue)) {
      return DEFAULT_CARD_IMAGE_ZOOM_SCALE;
    }

    if (rawValue >= 10) {
      return clamp(rawValue / 10, 1, 1.8);
    }

    return clamp(rawValue, 1, 1.8);
  } catch {
    return DEFAULT_CARD_IMAGE_ZOOM_SCALE;
  }
}

function readBandModelUrlFromUrl(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get(BAND_MODEL_QUERY_PARAM) ?? '').trim();

    if (!raw) {
      return null;
    }

    if (raw.startsWith('/')) {
      return raw;
    }

    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      return raw;
    }

    return null;
  } catch {
    return null;
  }
}

function readBandUploadEnabledFromUrl(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get(BAND_UPLOAD_ENABLED_QUERY_PARAM) ?? '').trim().toLowerCase();

    if (!raw) {
      return false;
    }

    return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
  } catch {
    return false;
  }
}

function readStorefrontCurrencyFromWindow(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const shopifyWindow = window as typeof window & { Shopify?: ShopifyWindowShape };
  const currencyCode = shopifyWindow.Shopify?.currency?.active?.trim().toUpperCase();
  return currencyCode || null;
}

function readStorefrontRootPath() {
  if (typeof window === 'undefined') {
    return '/';
  }

  const shopifyWindow = window as typeof window & { Shopify?: ShopifyWindowShape };
  const root = shopifyWindow.Shopify?.routes?.root?.trim();
  return root || '/';
}

async function fetchStorefrontCurrencyFromCart(): Promise<string | null> {
  if (typeof window === 'undefined') {
    return null;
  }

  const response = await fetch(`${readStorefrontRootPath()}cart.js`, {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json().catch(() => null)) as StorefrontCartPayload | null;
  const currencyCode = (payload?.currency ?? '').trim().toUpperCase();
  return currencyCode || null;
}

async function fetchStorefrontMarketPrices(items: Array<{ variantId: string; productHandle: string }>) {
  if (typeof window === 'undefined' || items.length === 0) {
    return { currencyCode: null, prices: {} as Record<string, number> };
  }

  const rootPath = readStorefrontRootPath();
  const [currencyCode, products] = await Promise.all([
    fetchStorefrontCurrencyFromCart().catch(() => null),
    Promise.all(items.map(async ({ productHandle }) => {
      const handle = productHandle.trim();
      if (!handle) {
        return null;
      }

      const response = await fetch(`${rootPath}products/${encodeURIComponent(handle)}.js`, {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        return null;
      }

      const payload = (await response.json().catch(() => null)) as StorefrontProductPayload | null;
      return {
        productHandle: handle,
        payload,
      };
    })),
  ]);

  const priceByVariantId: Record<string, number> = {};

  products.forEach((entry) => {
    entry?.payload?.variants?.forEach((variant) => {
      const variantId = normalizeVariantId(typeof variant.id === 'number' ? String(variant.id) : variant.id);
      const cents = Number(variant.price);

      if (!variantId || !Number.isFinite(cents)) {
        return;
      }

      priceByVariantId[variantId] = cents / 100;
    });
  });

  return {
    currencyCode,
    prices: priceByVariantId,
  };
}

function requestStorefrontContextFromParent() {
  if (typeof window === 'undefined' || window.parent === window) {
    return;
  }

  window.parent.postMessage({
    type: 'stacked:request-storefront-context',
    source: 'stacked-configurator',
  }, '*');
}

function normalizeDiscountRules(rules: QuantityDiscountRule[] | undefined): QuantityDiscountRule[] {
  if (!rules || rules.length === 0) {
    return [];
  }

  return rules
    .filter((rule) => Number.isFinite(rule.minimumQuantity) && rule.minimumQuantity > 0 && Number.isFinite(rule.value) && rule.value > 0)
    .map<QuantityDiscountRule>((rule) => ({
      minimumQuantity: Math.max(1, Math.floor(rule.minimumQuantity)),
      type: rule.type === 'fixed' ? 'fixed' : 'percentage',
      value: rule.value,
      label: rule.label?.trim() || undefined,
    }))
    .sort((left, right) => right.minimumQuantity - left.minimumQuantity);
}

function resolveDiscountPreview(
  subtotal: number,
  selectedCount: number,
  rules: QuantityDiscountRule[],
): DiscountPreview | null {
  if (!Number.isFinite(subtotal) || subtotal <= 0 || selectedCount <= 0 || rules.length === 0) {
    return null;
  }

  const matchingRules = rules.filter((rule) => selectedCount >= rule.minimumQuantity);
  if (matchingRules.length === 0) {
    return null;
  }

  let best: { rule: QuantityDiscountRule; savings: number; total: number } | null = null;

  for (const rule of matchingRules) {
    const rawSavings = rule.type === 'percentage'
      ? subtotal * (rule.value / 100)
      : rule.value;
    const roundedSavings = Math.min(subtotal, Math.max(0, Number(rawSavings.toFixed(2))));
    const roundedTotal = Math.max(0, Number((subtotal - roundedSavings).toFixed(2)));

    if (roundedSavings <= 0 || roundedTotal >= subtotal) {
      continue;
    }

    if (!best || roundedSavings > best.savings + 0.0001 || (Math.abs(roundedSavings - best.savings) <= 0.0001 && roundedTotal < best.total - 0.0001)) {
      best = {
        rule,
        savings: roundedSavings,
        total: roundedTotal,
      };
    }
  }

  if (!best) {
    return null;
  }

  const fallbackLabel = best.rule.type === 'percentage'
    ? `${best.rule.value}% off ${best.rule.minimumQuantity}+ items`
    : `${best.rule.minimumQuantity}+ items discount`;

  return {
    subtotal,
    total: best.total,
    hasDiscount: true,
    savings: best.savings.toFixed(2),
    labels: [best.rule.label ?? fallbackLabel],
  };
}

function createEmptySlots(): SlotCharm[] {
  return Array.from({ length: SLOT_COUNT }, (_, position) => ({ position, charm: null }));
}

function createEmptySnapshot(): ConfigSnapshot {
  return {
    slots: createEmptySlots(),
    selectedSlot: 0,
  };
}

function getDefaultSelectedSlot(slots: SlotCharm[]): number {
  return slots.find((slot) => slot.charm === null)?.position ?? 0;
}

function getNextSelectableSlot(slots: SlotCharm[], currentPosition: number): number {
  return slots.find((slot) => slot.charm === null && slot.position !== currentPosition)?.position ?? currentPosition;
}

function areSnapshotsEqual(left: ConfigSnapshot, right: ConfigSnapshot): boolean {
  if (left.selectedSlot !== right.selectedSlot || left.slots.length !== right.slots.length) {
    return false;
  }

  return left.slots.every((slot, index) => (
    slot.position === right.slots[index]?.position
    && slot.charm?.id === right.slots[index]?.charm?.id
  ));
}

function pushSnapshot(state: ConfiguratorHistoryState, nextPresent: ConfigSnapshot): ConfiguratorHistoryState {
  if (areSnapshotsEqual(state.present, nextPresent)) {
    return state;
  }

  return {
    past: [...state.past, state.present],
    present: nextPresent,
    future: [],
  };
}

function serializeSnapshot(snapshot: ConfigSnapshot): PersistedConfigSnapshot {
  return {
    selectedSlot: snapshot.selectedSlot,
    slots: snapshot.slots.map((slot) => ({
      position: slot.position,
      charmId: slot.charm?.id ?? null,
    })),
  };
}

function readPersistedSnapshot(charmsById: Map<string, Charm>): ConfigSnapshot | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as PersistedConfigSnapshot;
    if (!Array.isArray(parsed.slots)) {
      return null;
    }

    const restoredSlots = createEmptySlots().map((slot) => {
      const persistedSlot = parsed.slots.find((entry) => entry.position === slot.position);
      const charm = persistedSlot?.charmId ? charmsById.get(persistedSlot.charmId) ?? null : null;

      return {
        position: slot.position,
        charm,
      };
    });

    return {
      slots: restoredSlots,
      selectedSlot: Math.min(Math.max(parsed.selectedSlot ?? 0, 0), SLOT_COUNT - 1),
    };
  } catch {
    return null;
  }
}

function readCharmShareToken(charm: Charm): string {
  return (charm.shopify_product_id ?? '').trim() || charm.id;
}

function serializeSnapshotToUrl(snapshot: ConfigSnapshot): string {
  const encodedEntries = snapshot.slots
    .filter((slot): slot is SlotCharm & { charm: Charm } => slot.charm !== null)
    .map((slot) => `${slot.position.toString(36)}-${encodeURIComponent(readCharmShareToken(slot.charm))}`);

  if (encodedEntries.length === 0) {
    return '';
  }

  // v2 compact format: "v2.<slot>-<token>.<slot>-<token>"
  return `${CONFIG_QUERY_V2_PREFIX}${encodedEntries.join('.')}`;
}

function withSnapshotOnUrl(url: URL, snapshot: ConfigSnapshot): URL {
  const next = new URL(url.toString());
  const serialized = serializeSnapshotToUrl(snapshot);

  if (snapshot.slots.every((slot) => slot.charm === null)) {
    next.searchParams.delete(CONFIG_QUERY_PARAM);
  } else {
    next.searchParams.set(CONFIG_QUERY_PARAM, serialized);
  }

  return next;
}

function isHttpUrl(value: string): boolean {
  return value.startsWith('http://') || value.startsWith('https://');
}

function resolveShareBaseUrl(): URL | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const current = new URL(window.location.href);
  const encodedBase = current.searchParams.get(SHARE_BASE_QUERY_PARAM);

  if (encodedBase) {
    try {
      const decoded = decodeURIComponent(encodedBase);
      if (isHttpUrl(decoded)) {
        return new URL(decoded);
      }
    } catch {
      // Ignore malformed share base.
    }
  }

  if (window.parent !== window && document.referrer) {
    try {
      if (isHttpUrl(document.referrer)) {
        return new URL(document.referrer);
      }
    } catch {
      // Ignore malformed referrer.
    }
  }

  return current;
}

function buildLocalStateUrl(snapshot: ConfigSnapshot): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  return withSnapshotOnUrl(new URL(window.location.href), snapshot).toString();
}

function buildShareUrl(snapshot: ConfigSnapshot): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const baseUrl = resolveShareBaseUrl();
  if (!baseUrl) {
    return null;
  }

  return withSnapshotOnUrl(baseUrl, snapshot).toString();
}

function readUrlSnapshot(charmsById: Map<string, Charm>): UrlSnapshotResult | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const serialized = new URLSearchParams(window.location.search).get(CONFIG_QUERY_PARAM);
  if (serialized === null) {
    return null;
  }

  const charmByShareToken = new Map<string, Charm>();
  charmsById.forEach((charm) => {
    charmByShareToken.set(charm.id, charm);

    const productId = (charm.shopify_product_id ?? '').trim();
    if (productId) {
      charmByShareToken.set(productId, charm);
    }
  });

  if (serialized.startsWith(CONFIG_QUERY_V2_PREFIX)) {
    const encoded = serialized.slice(CONFIG_QUERY_V2_PREFIX.length);
    const entries = encoded.split('.').map((entry) => entry.trim()).filter(Boolean);
    const missingCharmIds: string[] = [];
    const restoredSlots = createEmptySlots();

    entries.forEach((entry) => {
      const dashIndex = entry.indexOf('-');
      if (dashIndex <= 0) {
        return;
      }

      const positionText = entry.slice(0, dashIndex);
      const tokenText = entry.slice(dashIndex + 1);
      const position = Number.parseInt(positionText, 36);

      if (!Number.isInteger(position) || position < 0 || position >= SLOT_COUNT || !tokenText) {
        return;
      }

      let token = tokenText;
      try {
        token = decodeURIComponent(tokenText);
      } catch {
        token = tokenText;
      }

      const charm = charmByShareToken.get(token) ?? null;
      if (!charm) {
        missingCharmIds.push(token);
        return;
      }

      restoredSlots[position] = {
        position,
        charm,
      };
    });

    return {
      snapshot: {
        slots: restoredSlots,
        selectedSlot: getDefaultSelectedSlot(restoredSlots),
      },
      missingCharmIds,
    };
  }

  const charmIds = serialized.split(',').slice(0, SLOT_COUNT).map((value) => value.trim());
  const missingCharmIds: string[] = [];
  const restoredSlots = createEmptySlots().map((slot) => {
    const charmId = charmIds[slot.position];

    if (!charmId) {
      return slot;
    }

    const charm = charmByShareToken.get(charmId) ?? null;
    if (!charm) {
      missingCharmIds.push(charmId);
    }

    return {
      position: slot.position,
      charm,
    };
  });

  return {
    snapshot: {
      slots: restoredSlots,
      selectedSlot: getDefaultSelectedSlot(restoredSlots),
    },
    missingCharmIds,
  };
}

async function copyTextToClipboard(value: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  if (typeof document === 'undefined') {
    throw new Error('Clipboard unavailable.');
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';

  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  const copied = document.execCommand('copy');
  document.body.removeChild(textarea);

  if (!copied) {
    throw new Error('Clipboard unavailable.');
  }
}

function postShareUrlToParent(shareUrl: string) {
  if (typeof window === 'undefined' || window.parent === window) {
    return;
  }

  window.parent.postMessage({
    type: 'stacked:share-url',
    source: 'stacked-configurator',
    shareUrl,
  }, '*');
}

function postViewerFullViewStateToParent(isFullView: boolean) {
  if (typeof window === 'undefined' || window.parent === window) {
    return;
  }

  window.parent.postMessage({
    type: 'stacked:viewer-fullview',
    source: 'stacked-configurator',
    isFullView,
  }, '*');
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

function buildShopifyCartItems(slots: SlotCharm[], shareUrl: string | null): { items: ShopifyCartItemRequest[]; invalid: string[] } {
  const filledSlots = slots.filter((slot): slot is SlotCharm & { charm: Charm } => slot.charm !== null);
  const invalid: string[] = [];
  const selectionSummary = filledSlots.map((slot) => `S${slot.position + 1}:${slot.charm.name}`).join(' | ');
  const selectionCount = String(filledSlots.length);

  const grouped = new Map<string, ShopifyCartItemRequest & { slotPositions: number[] }>();

  for (const slot of filledSlots) {
    const charm = slot.charm;
    const variantId = normalizeVariantId(charm.shopify_variant_id);

    if (!variantId) {
      console.error(`Missing or invalid Shopify variant ID for ${charm.name}. Skipping from cart.`, charm);
      invalid.push(`${charm.name} (missing variant ID)`);
      continue;
    }

    const existing = grouped.get(variantId);
    if (existing) {
      existing.quantity += 1;
      existing.slotPositions.push(slot.position + 1);
      continue;
    }

    const properties: Record<string, string> = {
      'Stacked Charm': charm.name,
      'Stacked Charm ID': charm.id,
      'Stacked Selection Count': selectionCount,
      'Stacked Selection Summary': selectionSummary,
    };

    if (charm.thumbnail_url) {
      properties['Stacked Thumbnail'] = charm.thumbnail_url;
    }

    if (charm.model_url) {
      properties['Stacked Model'] = charm.model_url;
    }

    if (shareUrl) {
      properties['Stacked Builder Link'] = shareUrl;
    }

    grouped.set(variantId, {
        id: variantId,
      quantity: 1,
      properties,
      slotPositions: [slot.position + 1],
    });
  }

  const items = Array.from(grouped.values()).map(({ slotPositions, ...item }) => ({
    ...item,
    properties: {
      ...item.properties,
      ...(slotPositions.length === 1
        ? { 'Stacked Slot': String(slotPositions[0]) }
        : { 'Stacked Slots': slotPositions.join(', ') }),
    },
  }));

  return { items, invalid };
}

function buildPricingPreviewItems(slots: SlotCharm[]): ShopifyPricingPreviewLine[] {
  const filledSlots = slots.filter((slot): slot is SlotCharm & { charm: Charm } => slot.charm !== null);
  const grouped = new Map<string, number>();

  for (const slot of filledSlots) {
    const variantId = normalizeVariantId(slot.charm.shopify_variant_id);
    if (!variantId) {
      continue;
    }

    grouped.set(variantId, (grouped.get(variantId) ?? 0) + 1);
  }

  return Array.from(grouped.entries()).map(([id, quantity]) => ({ id, quantity }));
}

function requestParentPricingPreview(items: ShopifyPricingPreviewLine[]) {
  if (typeof window === 'undefined' || window.parent === window) {
    return Promise.resolve<ParentPricingPreviewResultMessage | null>(null);
  }

  const requestId = `stacked-pricing-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return new Promise<ParentPricingPreviewResultMessage | null>((resolve) => {
    const timeoutId = window.setTimeout(() => {
      window.removeEventListener('message', handleMessage);
      resolve(null);
    }, 8000);

    function handleMessage(event: MessageEvent) {
      if (event.source !== window.parent) {
        return;
      }

      const data = event.data as ParentPricingPreviewResultMessage | undefined;
      if (!data || data.type !== 'stacked:pricing-preview:result' || data.requestId !== requestId) {
        return;
      }

      window.clearTimeout(timeoutId);
      window.removeEventListener('message', handleMessage);
      resolve(data);
    }

    window.addEventListener('message', handleMessage);

    const message: ParentPricingPreviewRequestMessage = {
      type: 'stacked:request-pricing-preview',
      source: 'stacked-configurator',
      requestId,
      items,
    };

    window.parent.postMessage(message, '*');
  });
}

function requestParentMarketPrices(items: Array<{ variantId: string; productHandle: string }>) {
  if (typeof window === 'undefined' || window.parent === window || items.length === 0) {
    return Promise.resolve<ParentMarketPricesResultMessage | null>(null);
  }

  const requestId = `stacked-market-prices-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return new Promise<ParentMarketPricesResultMessage | null>((resolve) => {
    const timeoutId = window.setTimeout(() => {
      window.removeEventListener('message', handleMessage);
      resolve(null);
    }, 10000);

    function handleMessage(event: MessageEvent) {
      if (event.source !== window.parent) {
        return;
      }

      const data = event.data as ParentMarketPricesResultMessage | undefined;
      if (!data || data.type !== 'stacked:market-prices:result' || data.requestId !== requestId) {
        return;
      }

      window.clearTimeout(timeoutId);
      window.removeEventListener('message', handleMessage);
      resolve(data);
    }

    window.addEventListener('message', handleMessage);

    const message: ParentMarketPricesRequestMessage = {
      type: 'stacked:request-market-prices',
      source: 'stacked-configurator',
      requestId,
      items,
    };

    window.parent.postMessage(message, '*');
  });
}

function requestParentCartAdd(items: ShopifyCartItemRequest[]) {
  if (typeof window === 'undefined') {
    throw new Error('Cart action is unavailable (no window object).');
  }

  const isInIframe = window.parent !== window;
  
  if (!isInIframe) {
    throw new Error(
      'Add to cart is only available when accessing the configurator through your Shopify store. ' +
      'Please visit the configurator from your storefront page.'
    );
  }

  const requestId = `stacked-cart-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return new Promise<void>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      window.removeEventListener('message', handleMessage);
      reject(new Error('Shopify cart request timed out.'));
    }, 15000);

    function handleMessage(event: MessageEvent) {
      if (event.source !== window.parent) {
        return;
      }

      const data = event.data as ParentCartResultMessage | undefined;
      if (!data || data.type !== 'stacked:add-to-cart:result' || data.requestId !== requestId) {
        return;
      }

      window.clearTimeout(timeoutId);
      window.removeEventListener('message', handleMessage);

      if (!data.ok) {
        reject(new Error(data.error || 'Unable to add charms to Shopify cart.'));
        return;
      }

      resolve();
    }

    window.addEventListener('message', handleMessage);

    const message: ParentCartRequestMessage = {
      type: 'stacked:add-to-cart',
      source: 'stacked-configurator',
      requestId,
      items,
      redirectToCart: true,
      cartUrl: '/cart',
    };

    window.parent.postMessage(message, '*');
  });
}

function applyImageFallback(image: HTMLImageElement) {
  image.onerror = null;
  image.src = IMAGE_FALLBACK_SRC;
}

function isGlbFile(file: File) {
  const lowerName = file.name.trim().toLowerCase();
  return lowerName.endsWith('.glb') || file.type === 'model/gltf-binary';
}

function formatBandDimensions(size: [number, number, number]) {
  return size.map((value) => value.toFixed(4)).join(' x ');
}

function configuratorReducer(state: ConfiguratorHistoryState, action: ConfiguratorAction): ConfiguratorHistoryState {
  switch (action.type) {
    case 'hydrate':
      return {
        past: [],
        present: action.snapshot,
        future: [],
      };

    case 'select_slot':
      if (state.present.selectedSlot === action.position) {
        return state;
      }

      return {
        ...state,
        present: {
          ...state.present,
          selectedSlot: action.position,
        },
      };

    case 'assign_charm': {
      const updatedSlots = state.present.slots.map((slot) => (
        slot.position === state.present.selectedSlot
          ? { ...slot, charm: action.charm }
          : slot
      ));

      return pushSnapshot(state, {
        slots: updatedSlots,
        selectedSlot: getNextSelectableSlot(updatedSlots, state.present.selectedSlot),
      });
    }

    case 'remove_charm': {
      const updatedSlots = state.present.slots.map((slot) => (
        slot.position === action.position
          ? { ...slot, charm: null }
          : slot
      ));

      return pushSnapshot(state, {
        slots: updatedSlots,
        selectedSlot: action.position,
      });
    }

    case 'swap_slots': {
      if (action.from === action.to) return state;

      const fromCharm = state.present.slots.find((s) => s.position === action.from)?.charm ?? null;
      const toCharm = state.present.slots.find((s) => s.position === action.to)?.charm ?? null;

      if (!fromCharm && !toCharm) return state;

      const updatedSlots = state.present.slots.map((slot) => {
        if (slot.position === action.from) return { ...slot, charm: toCharm };
        if (slot.position === action.to) return { ...slot, charm: fromCharm };
        return slot;
      });

      return pushSnapshot(state, {
        slots: updatedSlots,
        selectedSlot: action.to,
      });
    }

    case 'reset':
      return pushSnapshot(state, createEmptySnapshot());

    case 'undo': {
      const previous = state.past[state.past.length - 1];
      if (!previous) {
        return state;
      }

      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }

    case 'redo': {
      const next = state.future[0];
      if (!next) {
        return state;
      }

      return {
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
      };
    }

    default:
      return state;
  }
}

function CharmCard({ charm, compact = false, onAdd, currencyCode, imageZoomScale = DEFAULT_CARD_IMAGE_ZOOM_SCALE }: CharmCardProps) {
  const [imageErrored, setImageErrored] = useState(false);
  const showThumbnail = hasCharmThumbnail(charm.thumbnail_url) && !imageErrored;
  void imageZoomScale;

  return (
    <Card
      sx={{
        width: '100%',
        borderRadius: '16px',
        position: 'relative',
        bgcolor: '#ffffff',
        boxShadow: '0 3px 10px rgba(16, 24, 40, 0.08)',
        overflow: 'visible',
        border: 'none',
        transition: 'box-shadow .22s ease, transform .22s ease',
        '&:hover': {
          boxShadow: '0 8px 20px rgba(16, 24, 40, 0.14)',
        },
      }}
    >
      <CardContent sx={{ p: compact ? 0.7 : 0.95, pb: compact ? '8px !important' : '9px !important' }}>
        <Box sx={{ position: 'relative' }}>
          <Box
            sx={{
              width: '100%',
              aspectRatio: '1 / 0.78',
              display: 'block',
              bgcolor: '#ffffff',
              borderRadius: '14px',
              border: 'none',
              mb: compact ? 0.7 : 0.85,
              overflow: 'hidden',
            }}
          >
            {showThumbnail ? (
              <Box
                component="img"
                src={charm.thumbnail_url}
                alt={charm.name}
                onError={() => setImageErrored(true)}
                sx={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  objectPosition: 'center',
                  display: 'block',
                  bgcolor: '#ffffff',
                  p: compact ? 0.25 : 0.32,
                  transform: 'scale(2)',
                  transition: 'transform .25s ease',
                  '.MuiCard-root:hover &': {
                    transform: 'scale(2.3)',
                  },
                }}
              />
            ) : (
              <Stack
                spacing={0.8}
                alignItems="center"
                justifyContent="center"
                sx={{
                  width: '100%',
                  height: '100%',
                  px: 1.2,
                  background: 'transparent',
                  color: '#8c8c8c',
                }}
              >
                <Box
                  sx={{
                    width: compact ? 30 : 36,
                    height: compact ? 30 : 36,
                    borderRadius: '50%',
                    border: '1px solid #d9d9d9',
                    bgcolor: 'rgba(255,255,255,0.78)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Typography
                    sx={{
                      fontFamily: '"SpaceMono", monospace',
                      fontSize: compact ? '0.8rem' : '0.95rem',
                      color: '#666666',
                      lineHeight: 1,
                    }}
                  >
                    {charm.name.charAt(0).toUpperCase()}
                  </Typography>
                </Box>
                <Typography
                  sx={{
                    fontFamily: '"SpaceMono", monospace',
                    fontSize: compact ? '0.52rem' : '0.62rem',
                    color: '#8a8a8a',
                    lineHeight: 1.35,
                    textAlign: 'center',
                    textTransform: 'uppercase',
                    letterSpacing: 0.8,
                  }}
                >
                  No image yet
                </Typography>
              </Stack>
            )}
          </Box>
          {/* + button — top right */}
          <motion.div
            style={{ position: 'absolute', top: compact ? -10 : -12, right: compact ? -10 : -12, zIndex: 3 }}
            whileHover={compact ? undefined : { scale: 1.18 }}
            whileTap={{ scale: 0.9 }}
          >
            <IconButton
              onClick={() => onAdd(charm)}
              size="small"
              aria-label={`Add ${charm.name}`}
              sx={{
                width: compact ? 30 : 34,
                height: compact ? 30 : 34,
                bgcolor: '#1A73E8',
                color: '#ffffff',
                borderRadius: '50%',
                '&:hover': { bgcolor: '#1A73E8' },
                boxShadow: '0 4px 10px rgba(26, 115, 232, 0.35)',
              }}
            >
              <AddRoundedIcon sx={{ fontSize: compact ? 17 : 19 }} />
            </IconButton>
          </motion.div>

        </Box>

        {/* name + price */}
        <Stack spacing={0.08} sx={{ mt: compact ? 0.1 : 0.16 }}>
          <Typography
            sx={{
              fontFamily: '"SpaceMono", monospace',
              fontWeight: 400,
              lineHeight: 1.25,
              fontSize: compact ? '0.68rem' : '0.75rem',
              color: '#2d2d2d',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: '100%',
            }}
          >
            {charm.name}
          </Typography>
          <Typography
            sx={{
              fontFamily: '"SpaceMono", monospace',
              fontWeight: 400,
              fontSize: compact ? '0.95rem' : '1rem',
              lineHeight: 1.05,
              color: '#2d2d2d',
            }}
          >
            {formatMoney(charm.price, currencyCode ?? charm.currency_code, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}

export function MaterialConfigurator({
  charmsOverride,
  loadingOverride,
  addSelectionToCart,
  previewDiscountRules,
  discountRulesEndpoint,
  shopDomain,
  bandModelUrl,
}: MaterialConfiguratorProps) {
  const { charms: fetchedCharms, loading: fetchedLoading } = useCharms();
  const { rules: fetchedDiscountRules, error: discountRulesError } = useDiscountRules(discountRulesEndpoint, shopDomain);
  const charms = charmsOverride ?? fetchedCharms;
  const sortedCharms = useMemo(() => sortCharmsForDisplay(charms), [charms]);
  const loading = loadingOverride ?? fetchedLoading;
  const baseBandModelUrl = bandModelUrl ?? readBandModelUrlFromUrl() ?? DEFAULT_BAND_MODEL_URL;
  const [storefrontCurrencyCode, setStorefrontCurrencyCode] = useState<string | null>(null);

  const [state, dispatch] = useReducer(configuratorReducer, undefined, () => ({
    past: [],
    present: createEmptySnapshot(),
    future: [],
  }));
  const [isFullView, setIsFullView] = useState(false);
  const [hasHydratedConfig, setHasHydratedConfig] = useState(false);
  const [isSubmittingCart, setIsSubmittingCart] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [shareFeedbackIsError, setShareFeedbackIsError] = useState(false);
  const [initialConfigNotice, setInitialConfigNotice] = useState<string | null>(null);
  const [isResetPromptOpen, setIsResetPromptOpen] = useState(false);
  const [dragSourceSlot, setDragSourceSlot] = useState<number | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [viewerResetVersion, setViewerResetVersion] = useState(0);
  const [viewerZoomInVersion, setViewerZoomInVersion] = useState(0);
  const [viewerZoomOutVersion, setViewerZoomOutVersion] = useState(0);
  const [viewerFrontVersion, setViewerFrontVersion] = useState(0);
  const [viewerBackVersion, setViewerBackVersion] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const isMobile = useMediaQuery('(max-width:899px)');
  const [shopifySubtotalPreview, setShopifySubtotalPreview] = useState<number | null>(null);
  const [shopifyTotalPreview, setShopifyTotalPreview] = useState<number | null>(null);
  const [shopifyHasDiscountPreview, setShopifyHasDiscountPreview] = useState(false);
  const [shopifyDiscountSavings, setShopifyDiscountSavings] = useState<string | null>(null);
  const [shopifyDiscountLabels, setShopifyDiscountLabels] = useState<string[]>([]);
  const [marketPriceByVariantId, setMarketPriceByVariantId] = useState<Record<string, number>>({});
  const [activeBandModelUrl, setActiveBandModelUrl] = useState(baseBandModelUrl);
  const [customBandLabel, setCustomBandLabel] = useState<string | null>(null);
  const [bandUploadFeedback, setBandUploadFeedback] = useState<string | null>(null);
  const [bandUploadFeedbackIsError, setBandUploadFeedbackIsError] = useState(false);
  const [isBandUploadPending, setIsBandUploadPending] = useState(false);
  const bandUploadInputRef = useRef<HTMLInputElement | null>(null);
  const customBandObjectUrlRef = useRef<string | null>(null);
  const [catalogImageZoomScale] = useState<number>(() => readCardImageZoomScaleFromUrl());
  const [isBandUploadEnabled] = useState<boolean>(() => readBandUploadEnabledFromUrl());

  const slots = state.present.slots;
  const selectedSlot = state.present.selectedSlot;
  const selectedSlotCharm = slots[selectedSlot]?.charm ?? null;
  const [cameraFocusSlot, setCameraFocusSlot] = useState(selectedSlot);
  const pendingCameraFocusSlotRef = useRef<number | null>(null);
  const readCharmDisplayPrice = useMemo(() => {
    return (charm: Charm | null | undefined): number => {
      if (!charm) {
        return 0;
      }

      const variantId = normalizeVariantId(charm.shopify_variant_id);
      if (variantId) {
        const marketPrice = marketPriceByVariantId[variantId];
        if (Number.isFinite(marketPrice)) {
          return marketPrice;
        }
      }

      return Number.isFinite(charm.price) ? charm.price : 0;
    };
  }, [marketPriceByVariantId]);
  const pricedCharms = useMemo(
    () => sortedCharms.map((charm) => ({ ...charm, price: readCharmDisplayPrice(charm) })),
    [sortedCharms, readCharmDisplayPrice]
  );
  const charmsById = useMemo(() => new Map(pricedCharms.map((charm) => [charm.id, charm])), [pricedCharms]);
  const categories = useMemo(
    () => ['all', ...Array.from(new Set(pricedCharms.map((charm) => charm.category).filter(Boolean)))],
    [pricedCharms]
  );
  const filteredCharms = useMemo(
    () => pricedCharms.filter((charm) => {
      const term = searchTerm.trim().toLowerCase();
      const matchesSearch = term.length === 0
        || charm.name.toLowerCase().includes(term)
        || charm.description.toLowerCase().includes(term);
      const matchesCategory = selectedCategory === 'all' || charm.category === selectedCategory;

      return matchesSearch && matchesCategory;
    }),
    [searchTerm, selectedCategory, pricedCharms]
  );

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsResetPromptOpen(false);
        setIsFullView(false);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (customBandObjectUrlRef.current) {
      return;
    }

    setActiveBandModelUrl(baseBandModelUrl);
  }, [baseBandModelUrl]);

  useEffect(() => {
    return () => {
      if (customBandObjectUrlRef.current) {
        URL.revokeObjectURL(customBandObjectUrlRef.current);
        customBandObjectUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const urlCurrencyCode = readMarketCurrencyFromUrl();
    if (urlCurrencyCode) {
      setStorefrontCurrencyCode(urlCurrencyCode);
    } else {
      const windowCurrencyCode = readStorefrontCurrencyFromWindow();
      if (windowCurrencyCode) {
        setStorefrontCurrencyCode(windowCurrencyCode);
      } else if (typeof window !== 'undefined' && window.parent === window) {
        void fetchStorefrontCurrencyFromCart().then((currencyCode) => {
          if (currencyCode) {
            setStorefrontCurrencyCode(currencyCode);
          }
        });
      }
    }

    const onStorefrontContext = (event: MessageEvent) => {
      if (typeof window === 'undefined' || event.source !== window.parent) {
        return;
      }

      const data = event.data as ParentStorefrontContextMessage | undefined;
      if (!data || data.type !== 'stacked:storefront-context') {
        return;
      }

      const incomingCurrencyCode = (data.currencyCode ?? '').trim().toUpperCase();
      if (incomingCurrencyCode) {
        setStorefrontCurrencyCode(incomingCurrencyCode);
      }
    };

    window.addEventListener('message', onStorefrontContext);
    requestStorefrontContextFromParent();

    return () => {
      window.removeEventListener('message', onStorefrontContext);
    };
  }, []);

  useEffect(() => {
    if (hasHydratedConfig || charms.length === 0) {
      return;
    }

    const sharedSnapshot = readUrlSnapshot(charmsById);
    if (sharedSnapshot) {
      dispatch({ type: 'hydrate', snapshot: sharedSnapshot.snapshot });

      if (sharedSnapshot.missingCharmIds.length > 0) {
        setInitialConfigNotice(
          `${sharedSnapshot.missingCharmIds.length} charm${sharedSnapshot.missingCharmIds.length === 1 ? '' : 's'} from this link ` +
          `${sharedSnapshot.missingCharmIds.length === 1 ? 'is' : 'are'} not available in the current collection.`
        );
      }
    } else {
      const persisted = readPersistedSnapshot(charmsById);
      if (persisted) {
        dispatch({ type: 'hydrate', snapshot: persisted });
      }
    }

    setHasHydratedConfig(true);

    try {
      window.localStorage.removeItem(LEGACY_PLACEMENTS_STORAGE_KEY);
    } catch { /* ignore */ }
  }, [charms.length, charmsById, hasHydratedConfig]);

  useEffect(() => {
    if (!hasHydratedConfig || typeof window === 'undefined') {
      return;
    }

    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(serializeSnapshot(state.present)));
  }, [hasHydratedConfig, state.present]);

  useEffect(() => {
    if (!hasHydratedConfig || typeof window === 'undefined') {
      return;
    }

    const nextUrl = buildLocalStateUrl(state.present);
    if (!nextUrl || nextUrl === window.location.href) {
      return;
    }

    window.history.replaceState(window.history.state, '', nextUrl);
  }, [hasHydratedConfig, state.present]);

  useEffect(() => {
    if (!shareFeedback) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setShareFeedback(null);
      setShareFeedbackIsError(false);
    }, 2400);

    return () => window.clearTimeout(timeoutId);
  }, [shareFeedback]);

  useEffect(() => {
    if (!bandUploadFeedback) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setBandUploadFeedback(null);
      setBandUploadFeedbackIsError(false);
    }, BAND_UPLOAD_FEEDBACK_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [bandUploadFeedback]);

  useEffect(() => {
    postViewerFullViewStateToParent(isFullView);
  }, [isFullView]);

  useEffect(() => {
    return () => {
      postViewerFullViewStateToParent(false);
    };
  }, []);

  const selectedCount = useMemo(
    () => slots.filter((slot) => slot.charm !== null).length,
    [slots]
  );
  const total = useMemo(
    () => slots.reduce((sum, slot) => sum + readCharmDisplayPrice(slot.charm), 0),
    [slots, readCharmDisplayPrice]
  );
  const normalizedPreviewDiscountRules = useMemo(
    () => normalizeDiscountRules(fetchedDiscountRules.length > 0 ? fetchedDiscountRules : previewDiscountRules),
    [previewDiscountRules, fetchedDiscountRules]
  );
  const currencyCode = useMemo(
    () => pickCurrencyCode(
      storefrontCurrencyCode,
      slots.find((slot) => slot.charm?.currency_code)?.charm?.currency_code,
      pricedCharms.find((charm) => charm.currency_code)?.currency_code,
    ),
    [storefrontCurrencyCode, slots, pricedCharms]
  );
  const localDiscountPreview = useMemo(
    () => resolveDiscountPreview(total, selectedCount, normalizedPreviewDiscountRules),
    [normalizedPreviewDiscountRules, selectedCount, total]
  );
  const shopifyDiscountPreview = useMemo<DiscountPreview | null>(() => {
    if (shopifySubtotalPreview === null || shopifyTotalPreview === null) {
      return null;
    }

    const hasDiscountValue = shopifyHasDiscountPreview && shopifyTotalPreview < (shopifySubtotalPreview - 0.0001);

    return {
      subtotal: shopifySubtotalPreview,
      total: shopifyTotalPreview,
      hasDiscount: hasDiscountValue,
      savings: hasDiscountValue ? shopifyDiscountSavings : null,
      labels: hasDiscountValue ? shopifyDiscountLabels : [],
    };
  }, [shopifyDiscountLabels, shopifyDiscountSavings, shopifyHasDiscountPreview, shopifySubtotalPreview, shopifyTotalPreview]);
  const effectiveDiscountPreview = useMemo<DiscountPreview | null>(() => {
    if (shopifyDiscountPreview && localDiscountPreview) {
      return localDiscountPreview.total < (shopifyDiscountPreview.total - 0.0001)
        ? localDiscountPreview
        : shopifyDiscountPreview;
    }

    return shopifyDiscountPreview ?? localDiscountPreview;
  }, [localDiscountPreview, shopifyDiscountPreview]);
  const displaySubtotal = effectiveDiscountPreview?.subtotal ?? total;
  const displayTotal = effectiveDiscountPreview?.total ?? total;
  const hasDiscount = effectiveDiscountPreview?.hasDiscount ?? false;
  const displayDiscountSavings = effectiveDiscountPreview?.savings ?? null;
  const displayDiscountLabels = effectiveDiscountPreview?.labels ?? [];
  const hasKnownDiscountRules = normalizedPreviewDiscountRules.length > 0;
  const discountStatusNotice = useMemo(() => {
    if (!discountRulesEndpoint) {
      return null;
    }

    if (discountRulesError) {
      return hasKnownDiscountRules || hasDiscount ? null : discountRulesError;
    }

    return null;
  }, [discountRulesEndpoint, discountRulesError, hasKnownDiscountRules, hasDiscount]);
  const isUsingCustomBand = customBandObjectUrlRef.current !== null;
  const isAdminBandOverride = baseBandModelUrl !== DEFAULT_BAND_MODEL_URL;
  const bandSummary = customBandLabel
    ? `Custom band: ${customBandLabel}`
    : isAdminBandOverride
      ? 'Band model from Shopify admin'
      : '';
  const bandUsageNotice = isUsingCustomBand
    ? 'Custom band previews stay on this device only and are not included in shared links or cart metadata.'
    : isBandUploadEnabled
      ? 'Upload an edited copy of the original .glb and keep the same export orientation.'
      : '';
  const showBandPanel = Boolean(bandSummary || bandUploadFeedback || bandUsageNotice || isBandUploadEnabled);

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  const showViewerControls = false;
  const viewerButtonSx = {
    width: 30,
    height: 30,
    color: '#4a4a4a',
    borderRadius: '10px',
    border: '1px solid #d6d6d6',
    bgcolor: '#ffffff',
    '&:hover': { bgcolor: '#f2f2f2', borderColor: '#bdbdbd', color: '#242424' },
    '&.Mui-disabled': { color: '#bdbdbd', borderColor: '#e4e4e4', bgcolor: '#f7f7f7' },
  } as const;

  useEffect(() => {
    const pendingCameraFocusSlot = pendingCameraFocusSlotRef.current;

    if (pendingCameraFocusSlot !== null) {
      setCameraFocusSlot(pendingCameraFocusSlot);
      pendingCameraFocusSlotRef.current = null;
      return;
    }

    setCameraFocusSlot(selectedSlot);
  }, [selectedSlot]);

  useEffect(() => {
    const deduped: Record<string, { variantId: string; productHandle: string }> = {};

    sortedCharms.forEach((charm) => {
      const variantId = normalizeVariantId(charm.shopify_variant_id);
      const productHandle = (charm.shopify_product_id ?? '').trim();

      if (!variantId || !productHandle) {
        return;
      }

      const key = `${variantId}:${productHandle}`;
      deduped[key] = { variantId, productHandle };
    });

    const items = Object.values(deduped);

    if (items.length === 0) {
      setMarketPriceByVariantId({});
      return;
    }

    if (typeof window === 'undefined') {
      setMarketPriceByVariantId({});
      return;
    }

    let active = true;
    if (window.parent === window) {
      void fetchStorefrontMarketPrices(items).then((result) => {
        if (!active) {
          return;
        }

        if (result.currencyCode) {
          setStorefrontCurrencyCode(result.currencyCode);
        }

        setMarketPriceByVariantId(result.prices);
      });
    } else {
      void requestParentMarketPrices(items).then((result) => {
        if (!active || !result || !result.ok || !result.prices) {
          return;
        }

        const normalized: Record<string, number> = {};
        Object.entries(result.prices).forEach(([variantId, price]) => {
          const normalizedVariantId = normalizeVariantId(variantId);
          const numericPrice = Number(price);
          if (normalizedVariantId && Number.isFinite(numericPrice)) {
            normalized[normalizedVariantId] = numericPrice;
          }
        });

        setMarketPriceByVariantId(normalized);
      });
    }

    return () => {
      active = false;
    };
  }, [sortedCharms, storefrontCurrencyCode]);

  useEffect(() => {
    const previewItems = buildPricingPreviewItems(slots);

    if (previewItems.length === 0) {
      setShopifySubtotalPreview(null);
      setShopifyTotalPreview(null);
      setShopifyHasDiscountPreview(false);
      setShopifyDiscountSavings(null);
      setShopifyDiscountLabels([]);
      return;
    }

    if (typeof window === 'undefined' || window.parent === window) {
      setShopifySubtotalPreview(null);
      setShopifyTotalPreview(null);
      setShopifyHasDiscountPreview(false);
      setShopifyDiscountSavings(null);
      setShopifyDiscountLabels([]);
      return;
    }

    let active = true;
    const timeoutId = window.setTimeout(() => {
      void requestParentPricingPreview(previewItems).then((result) => {
        if (!active || !result || !result.ok) {
          return;
        }

        const subtotal = Number(result.subtotal);
        const totalValue = Number(result.total);
        const hasDiscountValue = Boolean(result.hasDiscount ?? result.has_discount);

        if (!Number.isFinite(subtotal) || !Number.isFinite(totalValue)) {
          return;
        }

        setShopifySubtotalPreview(subtotal);
        setShopifyTotalPreview(totalValue);
        setShopifyHasDiscountPreview(hasDiscountValue);
        setShopifyDiscountSavings(hasDiscountValue ? (result.savings ?? null) : null);
        setShopifyDiscountLabels(hasDiscountValue ? (result.discountLabels ?? []) : []);
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [slots]);

  const assignCharmToSlot = (charm: Charm) => {
    const updatedSlots = slots.map((slot) => (
      slot.position === selectedSlot
        ? { ...slot, charm }
        : slot
    ));
    const nextSelectableSlot = getNextSelectableSlot(updatedSlots, selectedSlot);

    if (selectedSlot === 2 && nextSelectableSlot === 3) {
      pendingCameraFocusSlotRef.current = selectedSlot;
    }

    dispatch({ type: 'assign_charm', charm });
  };

  const removeFromSlot = (position: number) => {
    dispatch({ type: 'remove_charm', position });
  };

  const resetAll = () => {
    dispatch({ type: 'reset' });
  };

  const openBandFilePicker = () => {
    if (!isBandUploadEnabled || isBandUploadPending) {
      return;
    }

    bandUploadInputRef.current?.click();
  };

  const resetBandModel = () => {
    if (customBandObjectUrlRef.current) {
      URL.revokeObjectURL(customBandObjectUrlRef.current);
      customBandObjectUrlRef.current = null;
    }

    setActiveBandModelUrl(baseBandModelUrl);
    setCustomBandLabel(null);
    setBandUploadFeedback('Original band restored.');
    setBandUploadFeedbackIsError(false);

    if (bandUploadInputRef.current) {
      bandUploadInputRef.current.value = '';
    }
  };

  const handleBandFileSelection = async (event: ChangeEvent<HTMLInputElement>) => {
    if (!isBandUploadEnabled) {
      event.target.value = '';
      return;
    }

    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    if (!isGlbFile(file)) {
      setBandUploadFeedback('Please upload a .glb file exported from the original band.');
      setBandUploadFeedbackIsError(true);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setIsBandUploadPending(true);

    try {
      const validation = await validateBandModelAgainstReference(objectUrl, baseBandModelUrl);

      if (validation.maxDimensionDelta > BAND_MODEL_DIMENSION_TOLERANCE) {
        throw new Error(
          `Size mismatch. Uploaded: ${formatBandDimensions(validation.candidate.size)}. ` +
          `Original: ${formatBandDimensions(validation.reference.size)}.`
        );
      }

      if (customBandObjectUrlRef.current) {
        URL.revokeObjectURL(customBandObjectUrlRef.current);
      }

      customBandObjectUrlRef.current = objectUrl;
      setActiveBandModelUrl(objectUrl);
      setCustomBandLabel(file.name);
      setBandUploadFeedback(`${file.name} is ready.`);
      setBandUploadFeedbackIsError(false);
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      setBandUploadFeedback(
        error instanceof Error
          ? `${error.message} Keep the same size and export orientation as the original band.`
          : 'That band file could not be loaded.'
      );
      setBandUploadFeedbackIsError(true);
    } finally {
      setIsBandUploadPending(false);
    }
  };

  const shareCurrentConfiguration = async () => {
    const shareUrl = buildShareUrl(state.present);
    if (!shareUrl) {
      setShareFeedback('Share unavailable');
      setShareFeedbackIsError(true);
      return;
    }

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: 'STACKED Configurator',
          text: 'My STACKED configuration',
          url: shareUrl,
        });

        setShareFeedback('Shared');
        setShareFeedbackIsError(false);
        return;
      }

      await copyTextToClipboard(shareUrl);
      postShareUrlToParent(shareUrl);
      setShareFeedback('Link copied');
      setShareFeedbackIsError(false);
    } catch {
      try {
        postShareUrlToParent(shareUrl);
        setShareFeedback('Share link ready');
        setShareFeedbackIsError(false);
      } catch {
        setShareFeedback('Copy failed');
        setShareFeedbackIsError(true);
      }
    }
  };

  const addAllToCart = () => {
    const filledSlots = slots.filter((slot) => slot.charm !== null);

    if (filledSlots.length === 0) {
      return;
    }

    setCartError(null);
    setIsSubmittingCart(true);

    const shareUrl = buildShareUrl(state.present);

    if (addSelectionToCart) {
      // Direct Shopify cart path
      void addSelectionToCart(filledSlots)
        .catch((error: unknown) => {
          setCartError(error instanceof Error ? error.message : 'Unable to add charms to cart right now.');
        })
        .finally(() => {
          setIsSubmittingCart(false);
        });
    } else {
      // Iframe parent cart path
      const { items: cartItems, invalid } = buildShopifyCartItems(filledSlots, shareUrl);
      
      if (cartItems.length === 0) {
        const errorMsg = invalid.length > 0
          ? `These charms are missing Shopify variant IDs and could not be added: ${invalid.join(', ')}.`
          : 'None of the selected charms have valid Shopify variant IDs. Please try again.';
        setCartError(errorMsg);
        setIsSubmittingCart(false);
        return;
      }

      void requestParentCartAdd(cartItems)
        .catch((error: unknown) => {
          setCartError(error instanceof Error ? error.message : 'Unable to add charms to cart right now.');
        })
        .finally(() => {
          setIsSubmittingCart(false);
        });
    }
  };

  if (isMobile) {
    return (
      <>
        <CssBaseline />
        {isBandUploadEnabled ? (
          <input
            ref={bandUploadInputRef}
            type="file"
            accept={BAND_MODEL_FILE_ACCEPT}
            onChange={handleBandFileSelection}
            hidden
            aria-label="Upload custom Whoop band model"
            title="Upload custom Whoop band model"
          />
        ) : null}
        <MobileMaterialConfigurator
          slots={slots}
          selectedSlot={selectedSlot}
          cameraFocusSlot={cameraFocusSlot}
          bandModelUrl={activeBandModelUrl}
          bandSummary={bandSummary}
          bandUsageNotice={bandUsageNotice}
          bandUploadFeedback={bandUploadFeedback}
          bandUploadFeedbackIsError={bandUploadFeedbackIsError}
          isBandUploadPending={isBandUploadPending}
          isUsingCustomBand={isUsingCustomBand}
          isBandUploadEnabled={isBandUploadEnabled}
          selectedSlotCharm={selectedSlotCharm}
          selectedCount={selectedCount}
          total={total}
          discountSubtotal={displaySubtotal}
          discountedTotal={displayTotal}
          hasDiscount={hasDiscount}
          discountSavings={displayDiscountSavings}
          discountLabels={displayDiscountLabels}
          discountStatusNotice={discountStatusNotice}
          currencyCode={currencyCode}
          imageZoomScale={catalogImageZoomScale}
          loading={loading}
          charms={pricedCharms}
          initialConfigNotice={initialConfigNotice}
          shareFeedback={shareFeedback}
          shareFeedbackIsError={shareFeedbackIsError}
          cartError={cartError}
          isSubmittingCart={isSubmittingCart}
          canUndo={canUndo}
          canRedo={canRedo}
          isFullView={isFullView}
          viewerResetVersion={viewerResetVersion}
          viewerZoomInVersion={viewerZoomInVersion}
          viewerZoomOutVersion={viewerZoomOutVersion}
          viewerFrontVersion={viewerFrontVersion}
          viewerBackVersion={viewerBackVersion}
          onSelectSlot={(position) => dispatch({ type: 'select_slot', position })}
          onAssignCharm={assignCharmToSlot}
          onRemoveSlot={removeFromSlot}
          onChooseBandFile={isBandUploadEnabled ? openBandFilePicker : undefined}
          onResetBand={isBandUploadEnabled ? resetBandModel : undefined}
          onShare={() => {
            void shareCurrentConfiguration();
          }}
          onReset={resetAll}
          onUndo={() => dispatch({ type: 'undo' })}
          onRedo={() => dispatch({ type: 'redo' })}
          onFrontView={() => setViewerFrontVersion((current) => current + 1)}
          onBackView={() => setViewerBackVersion((current) => current + 1)}
          onZoomIn={() => setViewerZoomInVersion((current) => current + 1)}
          onZoomOut={() => setViewerZoomOutVersion((current) => current + 1)}
          onResetView={() => setViewerResetVersion((current) => current + 1)}
          onToggleFullView={() => setIsFullView((current) => !current)}
          onAddAllToCart={addAllToCart}
        />
      </>
    );
  }

  return (
    <>
      <CssBaseline />
      {isBandUploadEnabled ? (
        <input
          ref={bandUploadInputRef}
          type="file"
          accept={BAND_MODEL_FILE_ACCEPT}
          onChange={handleBandFileSelection}
          hidden
          aria-label="Upload custom Whoop band model"
          title="Upload custom Whoop band model"
        />
      ) : null}

      <Box sx={{ p: { xs: 0, sm: 1, md: 1.5 }, bgcolor: '#f2f2f2', height: '100dvh', overflow: 'hidden' }}>
        <Paper
          elevation={0}
          sx={{
            borderRadius: { xs: 0, sm: '12px' },
            overflow: 'hidden',
            bgcolor: '#f2f2f2',
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: isFullView ? '1fr' : '42% 58%' },
            height: { xs: 'auto', md: 'calc(100dvh - 24px)' },
            transition: 'grid-template-columns 0.4s ease',
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', p: { xs: 1.5, sm: 1.75, md: 1.4, lg: 1.7 }, bgcolor: '#f2f2f2', minHeight: 0, height: { md: '100%' }, overflowY: 'hidden', overflowX: 'hidden', alignItems: 'stretch' }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              alignItems={{ xs: 'stretch', sm: 'flex-start' }}
              justifyContent={{ sm: 'space-between' }}
              spacing={0.7}
              sx={{ mb: 0.65, width: '100%' }}
            >
              <Box
                component="img"
                src="/images/logo.png"
                alt="STACKED"
                sx={{
                  width: { xs: 88, sm: 102 },
                  height: 'auto',
                  objectFit: 'contain',
                  display: 'block',
                  flexShrink: 0,
                  alignSelf: { xs: 'center', sm: 'flex-start' },
                }}
              />
              <Stack direction="row" spacing={0.8} justifyContent={{ xs: 'center', sm: 'flex-end' }} sx={{ width: { xs: '100%', sm: 'auto' }, ml: { sm: 'auto' } }}>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    void shareCurrentConfiguration();
                  }}
                  disabled={selectedCount === 0}
                  startIcon={<ShareRoundedIcon sx={{ fontSize: 14 }} />}
                  sx={{
                    borderRadius: '4px',
                    fontSize: '0.64rem',
                    px: 0.9,
                    py: 0.25,
                    minHeight: 30,
                    borderColor: shareFeedbackIsError ? '#b42318' : shareFeedback ? '#166534' : '#cccccc',
                    color: shareFeedbackIsError ? '#b42318' : shareFeedback ? '#166534' : '#333333',
                    fontFamily: '"SpaceMono", monospace',
                    minWidth: { xs: 108, sm: 'auto' },
                    '&:hover': { borderColor: shareFeedbackIsError ? '#b42318' : '#999', bgcolor: 'transparent' },
                  }}
                >
                  {shareFeedback ?? 'Share link'}
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setIsResetPromptOpen(true)}
                  sx={{
                    borderRadius: '4px',
                    fontSize: '0.64rem',
                    px: 0.9,
                    py: 0.25,
                    minHeight: 30,
                    borderColor: '#cccccc',
                    color: '#333333',
                    fontFamily: '"SpaceMono", monospace',
                    minWidth: { xs: 84, sm: 'auto' },
                    '&:hover': { borderColor: '#999', bgcolor: 'transparent' },
                  }}
                >
                  Reset
                </Button>
              </Stack>
            </Stack>
            {initialConfigNotice ? (
              <Typography
                sx={{
                  fontFamily: '"SpaceMono", monospace',
                  fontSize: '0.62rem',
                  color: '#b42318',
                  mb: 0.75,
                  textAlign: { xs: 'center', md: 'left' },
                }}
              >
                {initialConfigNotice}
              </Typography>
            ) : null}
            {showBandPanel ? (
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={0.8}
                alignItems={{ xs: 'stretch', sm: 'center' }}
                justifyContent="space-between"
                sx={{
                  mb: 0.9,
                  px: 1,
                  py: 0.9,
                  borderRadius: '12px',
                  border: '1px solid #e3e3e3',
                  bgcolor: '#fbfbfb',
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  {bandSummary ? (
                    <Typography
                      sx={{
                        fontFamily: '"SpaceMono", monospace',
                        fontSize: '0.62rem',
                        color: '#1f2937',
                        textTransform: 'uppercase',
                        letterSpacing: 0.8,
                      }}
                    >
                      {bandSummary}
                    </Typography>
                  ) : null}
                  {bandUploadFeedback || bandUsageNotice ? (
                    <Typography
                      sx={{
                        fontFamily: '"SpaceMono", monospace',
                        fontSize: '0.58rem',
                        color: bandUploadFeedbackIsError ? '#b42318' : '#6b7280',
                        mt: bandSummary ? 0.35 : 0,
                        lineHeight: 1.5,
                      }}
                    >
                      {bandUploadFeedback ?? bandUsageNotice}
                    </Typography>
                  ) : null}
                </Box>
                {isBandUploadEnabled ? (
                  <Stack direction="row" spacing={0.7} sx={{ flexShrink: 0 }}>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={openBandFilePicker}
                      disabled={isBandUploadPending}
                      startIcon={<UploadFileRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{
                        borderRadius: '999px',
                        fontSize: '0.62rem',
                        px: 1.1,
                        py: 0.35,
                        minHeight: 32,
                        borderColor: '#d2d6db',
                        color: '#2f2f2f',
                        fontFamily: '"SpaceMono", monospace',
                        whiteSpace: 'nowrap',
                        '&:hover': { borderColor: '#9ca3af', bgcolor: 'transparent' },
                      }}
                    >
                      {isBandUploadPending ? 'Checking...' : 'Upload band'}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={resetBandModel}
                      disabled={!isUsingCustomBand}
                      sx={{
                        borderRadius: '999px',
                        fontSize: '0.62rem',
                        px: 1.1,
                        py: 0.35,
                        minHeight: 32,
                        borderColor: '#d2d6db',
                        color: '#2f2f2f',
                        fontFamily: '"SpaceMono", monospace',
                        whiteSpace: 'nowrap',
                        '&:hover': { borderColor: '#9ca3af', bgcolor: 'transparent' },
                      }}
                    >
                      Use original
                    </Button>
                  </Stack>
                ) : null}
              </Stack>
            ) : null}

            <motion.div
              layout
              transition={SPRING}
              style={{ borderRadius: 16, overflow: 'visible', flex: !isMobile ? 1 : undefined, minHeight: !isMobile ? 0 : undefined, width: '100%' }}
            >
              <Box
                sx={{
                  width: '100%',
                  mx: 'auto',
                  height: {
                    xs: 410,
                    sm: 440,
                    md: '100%',
                  },
                  minHeight: { xs: 280, sm: 340, md: isFullView ? 260 : 300 },
                  maxHeight: { xs: 410, sm: 440, md: 'none' },
                  borderRadius: 4,
                  background: 'linear-gradient(180deg, rgba(255,255,255,0.72) 0%, rgba(249,249,249,0.96) 28%, #f2f2f2 100%)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)',
                  overflow: 'hidden',
                  transition: 'height 0.4s ease',
                }}
              >
                <Box
                  sx={{
                    width: '100%',
                    height: '100%',
                    overflow: 'hidden',
                    position: 'relative',
                    '&::after': {
                      content: '""',
                      position: 'absolute',
                      inset: 0,
                      pointerEvents: 'none',
                      background: 'radial-gradient(circle at 50% 18%, rgba(255,255,255,0.26), transparent 56%)',
                    },
                  }}
                >
                  <RenderErrorBoundary
                    fallback={
                      <Box sx={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', p: 2 }}>
                        {selectedSlotCharm ? (
                          <Box
                            component="img"
                            src={selectedSlotCharm.thumbnail_url}
                            alt={selectedSlotCharm.name}
                            onError={(event) => applyImageFallback(event.currentTarget)}
                            sx={{ width: '100%', height: '100%', objectFit: 'contain', maxWidth: 520 }}
                          />
                        ) : (
                          <Typography variant="body2" color="text.secondary" align="center">
                            Select a charm to preview it.
                          </Typography>
                        )}
                      </Box>
                    }
                  >
                    <Scene3D
                      slots={slots}
                      selectedSlot={selectedSlot}
                      cameraFocusSlot={cameraFocusSlot}
                      bandModelUrl={activeBandModelUrl}
                      onSlotClick={(position) => dispatch({ type: 'select_slot', position })}
                      autoRotate={false}
                      autoRotateDirection={1}
                      resetViewVersion={viewerResetVersion}
                      zoomInVersion={viewerZoomInVersion}
                      zoomOutVersion={viewerZoomOutVersion}
                      frontViewVersion={viewerFrontVersion}
                      backViewVersion={viewerBackVersion}
                    />
                  </RenderErrorBoundary>

                  {showViewerControls ? (
                    <Stack
                      sx={{
                        position: 'absolute',
                        inset: 0,
                        p: { xs: 1, md: 1.1 },
                        zIndex: 5,
                        justifyContent: 'space-between',
                        pointerEvents: 'none',
                      }}
                    >
                      <Stack direction="row" justifyContent="flex-end" sx={{ pointerEvents: 'auto' }}>
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => setIsFullView((current) => !current)}
                          sx={{
                            borderRadius: '999px',
                            fontSize: '0.62rem',
                            px: 1.1,
                            py: 0.3,
                            minHeight: 30,
                            borderColor: '#cccccc',
                            bgcolor: 'rgba(255,255,255,0.94)',
                            color: '#333333',
                            fontFamily: '"SpaceMono", monospace',
                            textTransform: 'none',
                            boxShadow: '0 8px 18px rgba(0,0,0,0.08)',
                            '&:hover': { borderColor: '#999', bgcolor: 'rgba(255,255,255,0.98)' },
                          }}
                        >
                          {isFullView ? 'Close X' : 'Full view'}
                        </Button>
                      </Stack>

                      <Stack direction="row" justifyContent="space-between" alignItems="flex-end" sx={{ pointerEvents: 'auto' }}>
                        <Stack direction="row" spacing={0.45}>
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => setIsResetPromptOpen(true)}
                            sx={{
                              borderRadius: '999px',
                              fontSize: '0.62rem',
                              px: 1.1,
                              py: 0.3,
                              minHeight: 30,
                              borderColor: '#cccccc',
                              bgcolor: 'rgba(255,255,255,0.94)',
                              color: '#333333',
                              fontFamily: '"SpaceMono", monospace',
                              textTransform: 'none',
                              boxShadow: '0 8px 18px rgba(0,0,0,0.08)',
                              '&:hover': { borderColor: '#999', bgcolor: 'rgba(255,255,255,0.98)' },
                            }}
                          >
                            Reset
                          </Button>
                          <IconButton
                            size="small"
                            onClick={() => dispatch({ type: 'undo' })}
                            disabled={!canUndo}
                            aria-label="Undo"
                            sx={viewerButtonSx}
                          >
                            <UndoRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => dispatch({ type: 'redo' })}
                            disabled={!canRedo}
                            aria-label="Redo"
                            sx={viewerButtonSx}
                          >
                            <RedoRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Stack>

                        <Stack direction="row" spacing={0.45}>
                          <IconButton
                            size="small"
                            onClick={() => setViewerFrontVersion((current) => current + 1)}
                            aria-label="Front view"
                            sx={viewerButtonSx}
                          >
                            <FlipToFrontRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => setViewerBackVersion((current) => current + 1)}
                            aria-label="Back view"
                            sx={viewerButtonSx}
                          >
                            <FlipToBackRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => setViewerZoomInVersion((current) => current + 1)}
                            aria-label="Zoom in"
                            sx={viewerButtonSx}
                          >
                            <ZoomInRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => setViewerZoomOutVersion((current) => current + 1)}
                            aria-label="Zoom out"
                            sx={viewerButtonSx}
                          >
                            <ZoomOutRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => setViewerResetVersion((current) => current + 1)}
                            aria-label="Reset camera"
                            sx={viewerButtonSx}
                          >
                            <CenterFocusStrongRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Stack>
                      </Stack>
                    </Stack>
                  ) : null}
                </Box>
              </Box>
            </motion.div>

            <Box
              sx={{
                mt: { xs: 1.2, md: 1.35 },
                mb: 0.9,
                px: { xs: 0, md: 1 },
                py: { xs: 0, md: 0.9 },
                borderRadius: { md: '16px' },
                bgcolor: { md: 'rgba(255,255,255,0.66)' },
                border: { md: '1px solid rgba(0,0,0,0.05)' },
              }}
            >
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                sx={{ mb: 0.45 }}
              >
                <Typography
                  sx={{
                    fontFamily: '"SpaceMono", monospace',
                    fontSize: '0.64rem',
                    fontWeight: 400,
                    color: '#8e8e8e',
                    letterSpacing: 1.2,
                    textTransform: 'uppercase',
                    textAlign: { xs: 'center', md: 'left' },
                  }}
                >
                  Your Selection
                </Typography>
                <Typography
                  sx={{
                    fontFamily: '"SpaceMono", monospace',
                    fontSize: '0.62rem',
                    color: '#7c7c7c',
                    letterSpacing: 0.6,
                  }}
                >
                  {selectedCount}/{SLOT_COUNT}
                </Typography>
              </Stack>
              <Box
                sx={{
                  display: { xs: 'flex', md: 'grid' },
                  gridTemplateColumns: { md: `repeat(${SLOT_COUNT}, minmax(0, 1fr))` },
                  gap: 0.65,
                  overflowX: { xs: 'auto', md: 'visible' },
                  overflowY: 'hidden',
                  WebkitOverflowScrolling: 'touch',
                  scrollbarWidth: 'none',
                  '&::-webkit-scrollbar': { display: 'none' },
                  pb: { xs: 0.3, md: 0 },
                  width: '100%',
                }}
              >
              {slots.map((slot) => (
                <Box
                  key={slot.position}
                  draggable={!!slot.charm}
                  onClick={() => dispatch({ type: 'select_slot', position: slot.position })}
                  onDragStart={(e) => {
                    setDragSourceSlot(slot.position);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setDragOverSlot(slot.position);
                  }}
                  onDragLeave={() => {
                    setDragOverSlot((current) => (current === slot.position ? null : current));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragSourceSlot !== null && dragSourceSlot !== slot.position) {
                      dispatch({ type: 'swap_slots', from: dragSourceSlot, to: slot.position });
                    }
                    setDragSourceSlot(null);
                    setDragOverSlot(null);
                  }}
                  onDragEnd={() => {
                    setDragSourceSlot(null);
                    setDragOverSlot(null);
                  }}
                  sx={{
                    width: { xs: 66, sm: 72, md: '100%' },
                    minWidth: { xs: 66, sm: 72, md: 0 },
                    height: { xs: 58, sm: 62, md: 68 },
                    borderRadius: '10px',
                    border:
                      dragOverSlot === slot.position && dragSourceSlot !== null
                        ? '2px solid #36d3ff'
                        : slot.position === selectedSlot
                          ? '2px solid #333333'
                          : '1.5px solid #e0e0e0',
                    bgcolor: slot.charm ? '#ffffff' : '#f7f7f7',
                    opacity: dragSourceSlot === slot.position ? 0.4 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: slot.charm ? 'grab' : 'pointer',
                    overflow: 'hidden',
                    position: 'relative',
                    transition: 'border-color 0.15s, opacity 0.15s, box-shadow 0.15s',
                    flexShrink: 0,
                    boxShadow: slot.position === selectedSlot ? '0 0 0 1px #333' : 'none',
                  }}
                >
                  {slot.charm ? (
                    <>
                      <Box
                        component="img"
                        src={slot.charm.thumbnail_url}
                        alt={slot.charm.name}
                        onError={(event) => applyImageFallback(event.currentTarget)}
                        sx={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.32)' }}
                      />
                      <IconButton
                        size="small"
                        onClick={(event) => {
                          event.stopPropagation();
                          removeFromSlot(slot.position);
                        }}
                        sx={{
                          position: 'absolute',
                          top: 2,
                          right: 2,
                          width: 18,
                          height: 18,
                          bgcolor: 'rgba(60,60,60,0.72)',
                          color: '#fff',
                          '&:hover': { bgcolor: 'rgba(35,35,35,0.9)' },
                          zIndex: 2,
                        }}
                      >
                        <ClearRoundedIcon sx={{ fontSize: 11 }} />
                      </IconButton>
                    </>
                  ) : (
                    <Typography
                      sx={{
                        fontFamily: '"SpaceMono", monospace',
                        color: slot.position === selectedSlot ? '#333333' : '#c0c0c0',
                        fontWeight: 400,
                        fontSize: '0.68rem',
                      }}
                    >
                      {slot.position + 1}
                    </Typography>
                  )}
                </Box>
              ))}
              </Box>
            </Box>

            {!isMobile && (
              <Box
                sx={{
                  mt: { xs: 0, md: 'auto' },
                  position: { xs: 'sticky', md: 'static' },
                  bottom: { xs: 0, md: 'unset' },
                  bgcolor: { xs: '#ffffff', md: 'transparent' },
                  pt: { xs: 1, md: 0.25 },
                  pb: { xs: 1, md: 0 },
                  zIndex: { xs: 10, md: 'auto' },
                  borderTop: { xs: '1px solid #eee', md: 'none' },
                }}
              >
                <Box
                  sx={{
                    display: { xs: 'block', md: 'grid' },
                    gridTemplateColumns: { md: 'minmax(0, 1fr) auto' },
                    gap: { xs: 0, md: 1.1 },
                    alignItems: 'center',
                    borderRadius: { md: '14px' },
                    border: { md: '1px solid #ececec' },
                    bgcolor: { md: '#fafafa' },
                    px: { md: 1.1 },
                    py: { md: 0.95 },
                  }}
                >
                  <Box>
                    <motion.div key={displayTotal} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                      <Stack
                        direction="row"
                        spacing={0.9}
                        alignItems="baseline"
                        justifyContent={{ xs: 'center', md: 'flex-start' }}
                        sx={{ mb: 0.15 }}
                      >
                        {hasDiscount ? (
                          <Typography
                            sx={{
                              fontFamily: '"SpaceMono", monospace',
                              fontWeight: 400,
                              color: '#9a9a9a',
                              textDecoration: 'line-through',
                              fontSize: { xs: '1.04rem', sm: '1.1rem' },
                              letterSpacing: -0.3,
                            }}
                          >
                            {formatMoney(displaySubtotal, currencyCode)}
                          </Typography>
                        ) : null}
                        <Typography
                          sx={{
                            fontFamily: '"SpaceMono", monospace',
                            fontWeight: 400,
                            color: '#333333',
                            fontSize: { xs: '1.2rem', sm: '1.25rem' },
                            letterSpacing: -0.5,
                            textAlign: { xs: 'center', md: 'left' },
                          }}
                        >
                          {formatMoney(displayTotal, currencyCode)}
                        </Typography>
                      </Stack>
                      {hasDiscount && displayDiscountSavings ? (
                        <Box
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            mt: 0.45,
                            px: 0.75,
                            py: 0.2,
                            borderRadius: '5px',
                            bgcolor: '#e8f5e9',
                            border: '1px solid #c8e6c9',
                          }}
                        >
                          <Typography
                            sx={{
                              fontFamily: '"SpaceMono", monospace',
                              fontSize: '0.6rem',
                              color: '#2e7d32',
                              letterSpacing: 0.3,
                              lineHeight: 1.4,
                            }}
                          >
                            {'Save '}{formatMoney(Number(displayDiscountSavings), currencyCode, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}{displayDiscountLabels.length > 0 ? ` · ${displayDiscountLabels[0]}` : ''}
                          </Typography>
                        </Box>
                      ) : null}
                    </motion.div>
                    <Typography
                      sx={{
                        fontFamily: '"SpaceMono", monospace',
                        fontSize: '0.62rem',
                        color: '#888',
                        mb: cartError ? 0.4 : 0,
                        textAlign: { xs: 'center', md: 'left' },
                      }}
                    >
                      {selectedCount === 0
                        ? 'Select at least one charm to build your set.'
                        : `${selectedCount} slot${selectedCount === 1 ? '' : 's'} selected.`}
                    </Typography>
                    {cartError ? (
                      <Typography
                        sx={{
                          fontFamily: '"SpaceMono", monospace',
                          fontSize: '0.6rem',
                          color: '#b42318',
                          textAlign: { xs: 'center', md: 'left' },
                        }}
                      >
                        {cartError}
                      </Typography>
                    ) : discountStatusNotice ? (
                      <Typography
                        sx={{
                          fontFamily: '"SpaceMono", monospace',
                          fontSize: '0.6rem',
                          color: '#9a6700',
                          mt: 0.35,
                          textAlign: { xs: 'center', md: 'left' },
                        }}
                      >
                        {discountStatusNotice}
                      </Typography>
                    ) : null}
                  </Box>
                  <Button
                    fullWidth
                    variant="contained"
                    disabled={selectedCount === 0 || isSubmittingCart}
                    onClick={addAllToCart}
                    sx={{
                      bgcolor: '#333333',
                      color: '#ffffff',
                      '&:hover': { bgcolor: '#111111' },
                      '&.Mui-disabled': { bgcolor: '#eeeeee', color: '#aaaaaa' },
                      borderRadius: '10px',
                      py: { xs: 1.1, sm: 1.1 },
                      px: { md: 2.1 },
                      minWidth: { md: 260 },
                      fontFamily: '"SpaceMono", monospace',
                      fontWeight: 400,
                      fontSize: { xs: '0.72rem', sm: '0.72rem' },
                      letterSpacing: 0,
                      boxShadow: 'none',
                      '&:hover:not(:disabled)': { boxShadow: 'none' },
                    }}
                  >
                    {selectedCount === 0
                      ? 'Add at least one product'
                      : isSubmittingCart
                        ? 'Adding to cart...'
                        : `Add ${selectedCount} item${selectedCount > 1 ? 's' : ''} · ${formatMoney(displayTotal, currencyCode, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
                  </Button>
                </Box>
              </Box>
            )}

            {isMobile && (
              <Box
                sx={{
                  width: '100%',
                  mt: 1.2,
                  pt: 1.2,
                  borderTop: '1px solid #eeeeee',
                }}
              >
                <Typography
                  sx={{
                    fontFamily: '"SpaceMono", monospace',
                    fontSize: '0.64rem',
                    fontWeight: 400,
                    color: '#999',
                    letterSpacing: 1.2,
                    textTransform: 'uppercase',
                    textAlign: 'center',
                    mb: 1.2,
                  }}
                >
                  Browse Charms
                </Typography>
                {loading && sortedCharms.length === 0 ? (
                  <Box sx={{ py: 5, textAlign: 'center' }}>
                    <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                      Loading charms...
                    </Typography>
                  </Box>
                ) : sortedCharms.length === 0 ? (
                  <Box sx={{ py: 5, textAlign: 'center' }}>
                    <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                      No charms available.
                    </Typography>
                  </Box>
                ) : (
                  <Box
                    sx={{
                      display: 'grid',
                      gridAutoFlow: 'column',
                      gridAutoColumns: '142px',
                      gap: { xs: 0.85, sm: 1.05 },
                      overflowX: 'auto',
                      overflowY: 'hidden',
                      WebkitOverflowScrolling: 'touch',
                      scrollSnapType: 'x proximity',
                      pb: 0.8,
                      px: 0.1,
                      alignItems: 'start',
                      scrollbarWidth: 'none',
                      '&::-webkit-scrollbar': { display: 'none' },
                    }}
                  >
                    {sortedCharms.map((charm) => (
                      <Box
                        key={charm.id}
                        sx={{
                          width: 142,
                          minWidth: 142,
                          maxWidth: 142,
                          scrollSnapAlign: 'start',
                        }}
                      >
                        <CharmCard
                          charm={charm}
                          compact
                          onAdd={assignCharmToSlot}
                          currencyCode={currencyCode}
                          imageZoomScale={catalogImageZoomScale}
                        />
                      </Box>
                    ))}
                  </Box>
                )}
              </Box>
            )}
          </Box>

          {!isMobile && (
            <AnimatePresence>
              {!isFullView && (
                <motion.div
                  key="catalog"
                  initial={{ opacity: 0, x: 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 48, filter: 'blur(6px)' }}
                  transition={SPRING}
                  style={{ display: 'flex', minHeight: 0, height: '100%' }}
                >
                  <Box
                    sx={{
                      bgcolor: '#f2f2f2',
                      p: { xs: 1.5, sm: 2 },
                      display: 'flex',
                      flexDirection: 'column',
                      position: 'relative',
                      height: '100%',
                      minHeight: 0,
                      width: '100%',
                    }}
                  >
                    <Paper
                      elevation={0}
                      sx={{
                        px: 1.2,
                        py: 0.8,
                        mb: 1,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.8,
                        borderRadius: '14px',
                        bgcolor: '#ffffff',
                        border: '1px solid rgba(29,24,20,0.07)',
                        flexShrink: 0,
                      }}
                    >
                      <SearchRoundedIcon sx={{ fontSize: 18, color: '#7d7267' }} />
                      <InputBase
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                        placeholder="Search charms"
                        inputProps={{ 'aria-label': 'Search charms' }}
                        sx={{
                          flex: 1,
                          fontFamily: '"SpaceMono", monospace',
                          fontSize: '0.72rem',
                          color: '#1f1915',
                        }}
                      />
                    </Paper>

                    <Stack
                      direction="row"
                      spacing={0.5}
                      sx={{
                        overflowX: 'auto',
                        pb: 0.8,
                        mb: 0.6,
                        flexShrink: 0,
                        scrollbarWidth: 'none',
                        '&::-webkit-scrollbar': { display: 'none' },
                      }}
                    >
                      {categories.map((category) => {
                        const active = category === selectedCategory;
                        const label = category === 'all' ? 'All' : category;

                        return (
                          <Button
                            key={category}
                            onClick={() => setSelectedCategory(category)}
                            sx={{
                              flexShrink: 0,
                              minHeight: 30,
                              px: 1.2,
                              borderRadius: '999px',
                              color: active ? '#fffaf4' : '#4e4338',
                              bgcolor: active ? '#1f1915' : 'rgba(255,255,255,0.78)',
                              border: `1px solid ${active ? '#1f1915' : 'rgba(29,24,20,0.07)'}`,
                            }}
                          >
                            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.55rem', textTransform: 'uppercase', letterSpacing: 0.7 }}>
                              {label}
                            </Typography>
                          </Button>
                        );
                      })}
                    </Stack>

                    <Box
                      sx={{
                        overflowY: { xs: 'visible', md: 'auto' },
                        overflowX: 'hidden',
                        flex: 1,
                        minHeight: 0,
                        pr: { md: 0.55 },
                        pb: { md: 9.5 },
                        scrollbarWidth: { md: 'thin' },
                        scrollbarColor: { md: '#8f8f8f #e6e6e6' },
                        '&::-webkit-scrollbar': {
                          width: '12px',
                        },
                        '&::-webkit-scrollbar-track': {
                          backgroundColor: '#e6e6e6',
                          borderRadius: '999px',
                          boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.04)',
                        },
                        '&::-webkit-scrollbar-thumb': {
                          background: 'linear-gradient(180deg, #a8a8a8 0%, #8d8d8d 100%)',
                          borderRadius: '999px',
                          border: '2px solid #e6e6e6',
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35), 0 1px 2px rgba(0,0,0,0.08)',
                          minHeight: '56px',
                        },
                        '&::-webkit-scrollbar-thumb:hover': {
                          background: 'linear-gradient(180deg, #979797 0%, #7d7d7d 100%)',
                        },
                        '&::-webkit-scrollbar-thumb:active': {
                          background: 'linear-gradient(180deg, #848484 0%, #6f6f6f 100%)',
                        },
                        '&::-webkit-scrollbar-corner': {
                          backgroundColor: 'transparent',
                        },
                      }}
                    >
                      {loading && charms.length === 0 ? (
                        <Box sx={{ py: 6, textAlign: 'center' }}>
                          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                            Loading charms...
                          </Typography>
                        </Box>
                      ) : charms.length === 0 ? (
                        <Box sx={{ py: 6, textAlign: 'center' }}>
                          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                            No charms available.
                          </Typography>
                        </Box>
                      ) : filteredCharms.length === 0 ? (
                        <Box sx={{ py: 6, textAlign: 'center' }}>
                          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                            No charms match this filter.
                          </Typography>
                        </Box>
                      ) : (
                        <Grid
                          container
                          spacing={{ xs: 0.8, sm: 1, md: 1.2, lg: 1.35 }}
                          sx={{
                            width: '100%',
                            m: 0,
                            p: { xs: 0.45, sm: 0.6, md: 0.8, lg: 0.95 },
                            alignItems: 'flex-start',
                          }}
                        >
                          {filteredCharms.map((charm, index) => (
                            <Grid key={charm.id} size={{ xs: 6, sm: 6, md: 4, lg: 4 }}>
                              <motion.div
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ ...SPRING, delay: index * 0.025 }}
                              >
                                <CharmCard
                                  charm={charm}
                                  onAdd={assignCharmToSlot}
                                  currencyCode={currencyCode}
                                  imageZoomScale={catalogImageZoomScale}
                                />
                              </motion.div>
                            </Grid>
                          ))}
                        </Grid>
                      )}
                    </Box>
                    <Box
                      sx={{
                        display: { xs: 'none', md: 'block' },
                        position: 'absolute',
                        left: { md: 14 },
                        right: { md: 20 },
                        bottom: { md: 14 },
                        height: { md: 78 },
                        pointerEvents: 'none',
                        borderRadius: '0 0 22px 22px',
                        overflow: 'hidden',
                        '&::before': {
                          content: '""',
                          position: 'absolute',
                          inset: 0,
                          background: `
                            linear-gradient(180deg, rgba(242,242,242,0) 0%, rgba(242,242,242,0.14) 30%, rgba(242,242,242,0.48) 70%, rgba(242,242,242,0.82) 100%),
                            linear-gradient(90deg, rgba(242,242,242,0.18) 0%, rgba(242,242,242,0) 14%, rgba(242,242,242,0) 86%, rgba(242,242,242,0.22) 100%)
                          `,
                        },
                        '&::after': {
                          content: '""',
                          position: 'absolute',
                          left: '4%',
                          right: '4%',
                          bottom: 6,
                          height: 30,
                          borderRadius: '999px',
                          background: 'radial-gradient(ellipse at center, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.12) 54%, rgba(255,255,255,0) 100%)',
                          filter: 'blur(9px)',
                          opacity: 0.72,
                        },
                      }}
                    />
                  </Box>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </Paper>
      </Box>

      <AnimatePresence>
        {isResetPromptOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1700,
              background: 'rgba(10,10,10,0.36)',
              backdropFilter: 'blur(4px)',
              WebkitBackdropFilter: 'blur(4px)',
              display: 'grid',
              placeItems: 'center',
              padding: '24px',
            }}
            onClick={() => setIsResetPromptOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.98 }}
              transition={{ ...SPRING, duration: 0.22 }}
              onClick={(event) => event.stopPropagation()}
            >
              <Paper
                elevation={0}
                sx={{
                  width: 'min(420px, calc(100vw - 36px))',
                  borderRadius: '16px',
                  p: 2,
                  bgcolor: '#f9f9f9',
                  border: '1px solid #dfdfdf',
                  boxShadow: '0 18px 36px rgba(0,0,0,0.20)',
                }}
              >
                <Stack spacing={1.1}>
                  <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.05rem', color: '#1f1f1f' }}>
                    Reset stack?
                  </Typography>
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.73rem', lineHeight: 1.55, color: '#4f4f4f' }}>
                    Are you sure you want to reset your stack?
                  </Typography>
                  <Stack direction="row" spacing={0.8} sx={{ pt: 0.4 }}>
                    <Button
                      fullWidth
                      onClick={() => setIsResetPromptOpen(false)}
                      sx={{
                        minHeight: 40,
                        borderRadius: '10px',
                        border: '1px solid #d6d6d6',
                        color: '#4a4a4a',
                        bgcolor: '#ffffff',
                        fontFamily: '"SpaceMono", monospace',
                        fontSize: '0.68rem',
                        textTransform: 'uppercase',
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      fullWidth
                      onClick={() => {
                        resetAll();
                        setIsResetPromptOpen(false);
                      }}
                      sx={{
                        minHeight: 40,
                        borderRadius: '10px',
                        color: '#ffffff',
                        bgcolor: '#2b2b2b',
                        fontFamily: '"SpaceMono", monospace',
                        fontSize: '0.68rem',
                        textTransform: 'uppercase',
                        '&:hover': { bgcolor: '#151515' },
                      }}
                    >
                      Reset stack
                    </Button>
                  </Stack>
                </Stack>
              </Paper>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
