import { useEffect, useMemo, useReducer, useState } from 'react';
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
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import CloseFullscreenRoundedIcon from '@mui/icons-material/CloseFullscreenRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import AutorenewRoundedIcon from '@mui/icons-material/AutorenewRounded';
import RotateLeftRoundedIcon from '@mui/icons-material/RotateLeftRounded';
import RotateRightRoundedIcon from '@mui/icons-material/RotateRightRounded';
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded';
import ZoomOutRoundedIcon from '@mui/icons-material/ZoomOutRounded';
import CenterFocusStrongRoundedIcon from '@mui/icons-material/CenterFocusStrongRounded';
import FlipToFrontRoundedIcon from '@mui/icons-material/FlipToFrontRounded';
import FlipToBackRoundedIcon from '@mui/icons-material/FlipToBackRounded';
import { AnimatePresence, motion } from 'framer-motion';
import type { Charm, SlotCharm } from '../types/database';
import { useCharms } from '../hooks/useCharms';
import { hasCharmThumbnail, IMAGE_PLACEHOLDER_SRC, sortCharmsForDisplay } from '../lib/charmCatalog';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { MobileMaterialConfigurator } from './MobileMaterialConfigurator';
import { Scene3D } from './Scene3D';

const SLOT_COUNT = 6;
const IMAGE_FALLBACK_SRC = IMAGE_PLACEHOLDER_SRC;
const CONFIG_STORAGE_KEY = 'stacked-configurator-config';
const CONFIG_QUERY_PARAM = 'stack';
const CONFIG_QUERY_V2_PREFIX = 'v2.';
const SHARE_BASE_QUERY_PARAM = 'stack_share_base';
const SPRING = { type: 'spring', stiffness: 240, damping: 32, mass: 0.8 } as const;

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
}

interface MaterialConfiguratorProps {
  charmsOverride?: Charm[];
  loadingOverride?: boolean;
  addSelectionToCart?: (slots: SlotCharm[]) => Promise<void>;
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

function CharmCard({ charm, compact = false, onAdd }: CharmCardProps) {
  const [imageErrored, setImageErrored] = useState(false);
  const showThumbnail = hasCharmThumbnail(charm.thumbnail_url) && !imageErrored;
  return (
    <Card
      sx={{
        width: '100%',
        borderRadius: '16px',
        position: 'relative',
        bgcolor: '#ffffff',
        boxShadow: '0 2px 10px rgba(0,0,0,0.04)',
        overflow: 'hidden',
        border: '1px solid #efefef',
      }}
    >
      <CardContent sx={{ p: compact ? 0.65 : 1, pb: compact ? '7px !important' : '9px !important' }}>
        <Box sx={{ position: 'relative' }}>
          <Box
            sx={{
              width: '100%',
              aspectRatio: compact ? '1 / 1' : '1 / 1',
              display: 'block',
              bgcolor: '#f3f3f3',
              borderRadius: '14px',
              mb: compact ? 0.4 : 0.5,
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
                  objectFit: 'cover',
                  objectPosition: 'center',
                  display: 'block',
                  bgcolor: '#f3f3f3',
                  p: 0,
                  transform: compact ? 'scale(1.34)' : 'scale(1.28)',
                  transition: 'transform .25s ease',
                  '.MuiCard-root:hover &': {
                    transform: compact ? 'scale(1.4)' : 'scale(1.34)',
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
                  background: '#f6f6f6',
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
            style={{ position: 'absolute', top: compact ? 4 : 6, right: compact ? 4 : 6, zIndex: 2 }}
            whileHover={compact ? undefined : { scale: 1.18 }}
            whileTap={{ scale: 0.9 }}
          >
            <IconButton
              onClick={() => onAdd(charm)}
              size="small"
              aria-label={`Add ${charm.name}`}
              sx={{
                width: 26,
                height: 26,
                bgcolor: '#2a7de1',
                color: '#ffffff',
                borderRadius: '50%',
                '&:hover': { bgcolor: '#1f69be' },
                boxShadow: '0 3px 8px rgba(42, 125, 225, 0.35)',
              }}
            >
              <AddRoundedIcon sx={{ fontSize: 14 }} />
            </IconButton>
          </motion.div>

        </Box>

        {/* name + price row */}
        <Stack direction="row" alignItems="baseline" justifyContent="space-between" spacing={0.5} sx={{ mt: compact ? 0.5 : 0.6 }}>
          <Typography
            sx={{
              fontFamily: '"SpaceMono", monospace',
              fontWeight: 400,
              lineHeight: 1.3,
              fontSize: compact ? '0.62rem' : '0.72rem',
              color: '#2d2d2d',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
              flex: 1,
            }}
          >
            {charm.name}
          </Typography>
          <Typography
            sx={{
              fontFamily: '"SpaceMono", monospace',
              fontWeight: 400,
              fontSize: compact ? '0.68rem' : '0.72rem',
              color: '#2d2d2d',
              flexShrink: 0,
            }}
          >
            €{charm.price.toFixed(0)}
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
}: MaterialConfiguratorProps) {
  const { charms: fetchedCharms, loading: fetchedLoading } = useCharms();
  const charms = charmsOverride ?? fetchedCharms;
  const sortedCharms = useMemo(() => sortCharmsForDisplay(charms), [charms]);
  const loading = loadingOverride ?? fetchedLoading;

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
  const [viewerAutoRotate, setViewerAutoRotate] = useState(false);
  const [viewerRotateDirection, setViewerRotateDirection] = useState<1 | -1>(1);
  const [viewerResetVersion, setViewerResetVersion] = useState(0);
  const [viewerZoomInVersion, setViewerZoomInVersion] = useState(0);
  const [viewerZoomOutVersion, setViewerZoomOutVersion] = useState(0);
  const [viewerFrontVersion, setViewerFrontVersion] = useState(0);
  const [viewerBackVersion, setViewerBackVersion] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const isMobile = useMediaQuery('(max-width:899px)');

  const slots = state.present.slots;
  const selectedSlot = state.present.selectedSlot;
  const selectedSlotCharm = slots[selectedSlot]?.charm ?? null;
  const charmsById = useMemo(() => new Map(sortedCharms.map((charm) => [charm.id, charm])), [sortedCharms]);
  const categories = useMemo(
    () => ['all', ...Array.from(new Set(sortedCharms.map((charm) => charm.category).filter(Boolean)))],
    [sortedCharms]
  );
  const filteredCharms = useMemo(
    () => sortedCharms.filter((charm) => {
      const term = searchTerm.trim().toLowerCase();
      const matchesSearch = term.length === 0
        || charm.name.toLowerCase().includes(term)
        || charm.description.toLowerCase().includes(term);
      const matchesCategory = selectedCategory === 'all' || charm.category === selectedCategory;

      return matchesSearch && matchesCategory;
    }),
    [searchTerm, selectedCategory, sortedCharms]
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

  const selectedCount = useMemo(
    () => slots.filter((slot) => slot.charm !== null).length,
    [slots]
  );
  const total = useMemo(
    () => slots.reduce((sum, slot) => sum + (slot.charm?.price ?? 0), 0),
    [slots]
  );

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  const viewerButtonSx = {
    width: 28,
    height: 28,
    color: '#4a4a4a',
    borderRadius: '999px',
    border: '1px solid #d6d6d6',
    bgcolor: '#ffffff',
    '&:hover': { bgcolor: '#f2f2f2', borderColor: '#bdbdbd', color: '#242424' },
    '&.Mui-disabled': { color: '#bdbdbd', borderColor: '#e4e4e4', bgcolor: '#f7f7f7' },
  } as const;

  const assignCharmToSlot = (charm: Charm) => {
    dispatch({ type: 'assign_charm', charm });
  };

  const removeFromSlot = (position: number) => {
    dispatch({ type: 'remove_charm', position });
  };

  const resetAll = () => {
    dispatch({ type: 'reset' });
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
        <MobileMaterialConfigurator
          slots={slots}
          selectedSlot={selectedSlot}
          selectedSlotCharm={selectedSlotCharm}
          selectedCount={selectedCount}
          total={total}
          loading={loading}
          charms={sortedCharms}
          initialConfigNotice={initialConfigNotice}
          shareFeedback={shareFeedback}
          shareFeedbackIsError={shareFeedbackIsError}
          cartError={cartError}
          isSubmittingCart={isSubmittingCart}
          canUndo={canUndo}
          canRedo={canRedo}
          isFullView={isFullView}
          viewerAutoRotate={viewerAutoRotate}
          viewerRotateDirection={viewerRotateDirection}
          viewerResetVersion={viewerResetVersion}
          viewerZoomInVersion={viewerZoomInVersion}
          viewerZoomOutVersion={viewerZoomOutVersion}
          viewerFrontVersion={viewerFrontVersion}
          viewerBackVersion={viewerBackVersion}
          onSelectSlot={(position) => dispatch({ type: 'select_slot', position })}
          onAssignCharm={assignCharmToSlot}
          onRemoveSlot={removeFromSlot}
          onShare={() => {
            void shareCurrentConfiguration();
          }}
          onReset={resetAll}
          onUndo={() => dispatch({ type: 'undo' })}
          onRedo={() => dispatch({ type: 'redo' })}
          onToggleRotateDirection={() => setViewerRotateDirection((current) => (current === 1 ? -1 : 1))}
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

      <Box sx={{ p: { xs: 0, sm: 1, md: 1.5 }, bgcolor: '#f2f2f2', height: '100dvh', overflow: 'hidden' }}>
        <Paper
          elevation={0}
          sx={{
            borderRadius: { xs: 0, sm: '12px' },
            overflow: 'hidden',
            bgcolor: '#ffffff',
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: isFullView ? '1fr' : '50% 50%' },
            height: { xs: 'auto', md: 'calc(100dvh - 24px)' },
            transition: 'grid-template-columns 0.4s ease',
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', p: { xs: 1.5, sm: 2, lg: 2.5 }, bgcolor: '#ffffff', minHeight: 0, height: { md: '100%' }, overflowY: { md: 'auto' }, overflowX: 'hidden', alignItems: 'stretch' }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              alignItems={{ xs: 'stretch', sm: 'center' }}
              spacing={0.8}
              sx={{ mb: 1, width: '100%' }}
            >
              <Typography
                sx={{
                  fontFamily: '"Title", sans-serif',
                  fontWeight: 700,
                  fontSize: { xs: '0.9rem', sm: '1.05rem' },
                  letterSpacing: 0.2,
                  color: '#333333',
                  flex: 1,
                  textAlign: { xs: 'center', sm: 'left' },
                }}
              >
                STACKED
              </Typography>
              <Stack direction="row" spacing={0.8} justifyContent={{ xs: 'center', sm: 'flex-end' }} sx={{ width: { xs: '100%', sm: 'auto' } }}>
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
                    fontSize: '0.68rem',
                    px: 1,
                    py: 0.3,
                    minHeight: 0,
                    borderColor: shareFeedbackIsError ? '#b42318' : shareFeedback ? '#166534' : '#cccccc',
                    color: shareFeedbackIsError ? '#b42318' : shareFeedback ? '#166534' : '#333333',
                    fontFamily: '"SpaceMono", monospace',
                    minWidth: { xs: 116, sm: 'auto' },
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
                    fontSize: '0.68rem',
                    px: 1,
                    py: 0.3,
                    minHeight: 0,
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

            <Typography
              sx={{
                fontFamily: '"Title", sans-serif',
                fontWeight: 400,
                fontSize: { xs: '0.95rem', sm: '1.1rem' },
                color: '#333333',
                mb: 0.4,
                lineHeight: 1.3,
                textAlign: { xs: 'center', md: 'left' },
              }}
            >
              Add up to 6 charms &amp; pendants
            </Typography>
            <Typography
              sx={{
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.6rem',
                color: '#999',
                mb: 0.8,
                textAlign: { xs: 'center', md: 'left' },
              }}
            >
              Slot {selectedSlot + 1} · Saved on device · Shareable via link
            </Typography>
            {initialConfigNotice ? (
              <Typography
                sx={{
                  fontFamily: '"SpaceMono", monospace',
                  fontSize: '0.62rem',
                  color: '#b42318',
                  mb: 1,
                  textAlign: { xs: 'center', md: 'left' },
                }}
              >
                {initialConfigNotice}
              </Typography>
            ) : null}

            <motion.div
              layout
              transition={SPRING}
              style={{ borderRadius: 16, overflow: 'hidden', flex: !isMobile && isFullView ? 1 : undefined, width: '100%' }}
            >
              <Box
                sx={{
                  height: {
                    xs: 370,
                    sm: 320,
                    md: isFullView ? 'calc(100dvh - 280px)' : 'clamp(200px, calc(100dvh - 420px), 500px)',
                  },
                  minHeight: { xs: 220, sm: 280, md: 180 },
                  maxHeight: { xs: 370, md: 'none' },
                  borderRadius: 4,
                  bgcolor: '#f2f2f2',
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
                      onSlotClick={(position) => dispatch({ type: 'select_slot', position })}
                      autoRotate={viewerAutoRotate}
                      autoRotateDirection={viewerRotateDirection}
                      resetViewVersion={viewerResetVersion}
                      zoomInVersion={viewerZoomInVersion}
                      zoomOutVersion={viewerZoomOutVersion}
                      frontViewVersion={viewerFrontVersion}
                      backViewVersion={viewerBackVersion}
                    />
                  </RenderErrorBoundary>

                  <Stack
                    direction="column"
                    spacing={0.35}
                    sx={{
                      position: 'absolute',
                      right: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      zIndex: 5,
                      p: 0.45,
                      borderRadius: '999px',
                      bgcolor: 'rgba(255,255,255,0.88)',
                      border: '1px solid rgba(0,0,0,0.08)',
                      backdropFilter: 'blur(8px)',
                      WebkitBackdropFilter: 'blur(8px)',
                    }}
                  >
                    <Tooltip title="Undo" arrow placement="left">
                      <span>
                        <IconButton
                          size="small"
                          onClick={() => dispatch({ type: 'undo' })}
                          disabled={!canUndo}
                          aria-label="Undo"
                          sx={viewerButtonSx}
                        >
                          <UndoRoundedIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="Redo" arrow placement="left">
                      <span>
                        <IconButton
                          size="small"
                          onClick={() => dispatch({ type: 'redo' })}
                          disabled={!canRedo}
                          aria-label="Redo"
                          sx={viewerButtonSx}
                        >
                          <RedoRoundedIcon sx={{ fontSize: 15 }} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Box sx={{ width: 16, height: 1, bgcolor: '#d8d8d8', mx: 'auto', my: 0.15 }} />
                    <Tooltip title={viewerAutoRotate ? 'Stop auto rotate' : 'Start auto rotate'} arrow placement="left">
                      <IconButton
                        size="small"
                        onClick={() => setViewerAutoRotate((current) => !current)}
                        aria-label={viewerAutoRotate ? 'Stop auto rotate' : 'Start auto rotate'}
                        sx={{
                          ...viewerButtonSx,
                          bgcolor: viewerAutoRotate ? '#2f2f2f' : '#ffffff',
                          color: viewerAutoRotate ? '#ffffff' : '#666666',
                          borderColor: viewerAutoRotate ? '#2f2f2f' : '#d6d6d6',
                          '&:hover': {
                            bgcolor: viewerAutoRotate ? '#1f1f1f' : '#eeeeee',
                            borderColor: viewerAutoRotate ? '#1f1f1f' : '#bdbdbd',
                            color: viewerAutoRotate ? '#ffffff' : '#2d2d2d',
                          },
                        }}
                      >
                        <AutorenewRoundedIcon sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={viewerRotateDirection === 1 ? 'Spin right' : 'Spin left'} arrow placement="left">
                      <IconButton
                        size="small"
                        onClick={() => setViewerRotateDirection((current) => (current === 1 ? -1 : 1))}
                        aria-label={viewerRotateDirection === 1 ? 'Spin right' : 'Spin left'}
                        sx={viewerButtonSx}
                      >
                        {viewerRotateDirection === 1 ? <RotateRightRoundedIcon sx={{ fontSize: 15 }} /> : <RotateLeftRoundedIcon sx={{ fontSize: 15 }} />}
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Front view" arrow placement="left">
                      <IconButton
                        size="small"
                        onClick={() => setViewerFrontVersion((current) => current + 1)}
                        aria-label="Front view"
                        sx={viewerButtonSx}
                      >
                        <FlipToFrontRoundedIcon sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Back view" arrow placement="left">
                      <IconButton
                        size="small"
                        onClick={() => setViewerBackVersion((current) => current + 1)}
                        aria-label="Back view"
                        sx={viewerButtonSx}
                      >
                        <FlipToBackRoundedIcon sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Zoom in" arrow placement="left">
                      <IconButton
                        size="small"
                        onClick={() => setViewerZoomInVersion((current) => current + 1)}
                        aria-label="Zoom in"
                        sx={viewerButtonSx}
                      >
                        <ZoomInRoundedIcon sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Zoom out" arrow placement="left">
                      <IconButton
                        size="small"
                        onClick={() => setViewerZoomOutVersion((current) => current + 1)}
                        aria-label="Zoom out"
                        sx={viewerButtonSx}
                      >
                        <ZoomOutRoundedIcon sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Reset camera" arrow placement="left">
                      <IconButton
                        size="small"
                        onClick={() => setViewerResetVersion((current) => current + 1)}
                        aria-label="Reset camera"
                        sx={viewerButtonSx}
                      >
                        <CenterFocusStrongRoundedIcon sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                    <Box sx={{ width: 16, height: 1, bgcolor: '#d8d8d8', mx: 'auto', my: 0.15 }} />
                    <Tooltip title={isFullView ? 'Exit full view' : 'Full view'} arrow placement="left">
                      <IconButton
                        size="small"
                        onClick={() => setIsFullView((current) => !current)}
                        aria-label={isFullView ? 'Exit full view' : 'Full view'}
                        sx={viewerButtonSx}
                      >
                        {isFullView ? <CloseFullscreenRoundedIcon sx={{ fontSize: 15 }} /> : <OpenInFullRoundedIcon sx={{ fontSize: 15 }} />}
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </Box>
              </Box>
            </motion.div>

            <Typography
              sx={{
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.64rem',
                fontWeight: 400,
                color: '#999999',
                letterSpacing: 1.2,
                textTransform: 'uppercase',
                mb: 0.4,
                textAlign: { xs: 'center', md: 'left' },
                width: '100%',
              }}
            >
              Your Selection
            </Typography>
            <Stack
              direction="row"
              spacing={0.6}
              sx={{
                mb: 1,
                flexWrap: 'nowrap',
                overflowX: 'auto',
                overflowY: 'hidden',
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
                pb: 0.3,
                width: '100%',
                justifyContent: 'flex-start',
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
                    width: { xs: 66, sm: 76, md: 84 },
                    height: { xs: 58, sm: 68, md: 76 },
                    borderRadius: '9px',
                    border:
                      dragOverSlot === slot.position && dragSourceSlot !== null
                        ? '2px solid #36d3ff'
                        : slot.position === selectedSlot
                          ? '2px solid #333333'
                          : '1.5px solid #e0e0e0',
                    bgcolor: slot.charm ? '#fff' : '#f5f5f5',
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
                        sx={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.42)' }}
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
                          bgcolor: 'rgba(0,0,0,0.55)',
                          color: '#fff',
                          '&:hover': { bgcolor: 'rgba(0,0,0,0.8)' },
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
            </Stack>

            {!isMobile && (
              <Box
                sx={{
                  mt: { xs: 0, md: 'auto' },
                  position: { xs: 'sticky', md: 'static' },
                  bottom: { xs: 0, md: 'unset' },
                  bgcolor: { xs: '#ffffff', md: 'transparent' },
                  pt: { xs: 1, md: 0 },
                  pb: { xs: 1, md: 0 },
                  zIndex: { xs: 10, md: 'auto' },
                  borderTop: { xs: '1px solid #eee', md: 'none' },
                }}
              >
                <motion.div key={total} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                  <Typography
                    sx={{
                      fontFamily: '"SpaceMono", monospace',
                      fontWeight: 400,
                      color: '#333333',
                      mb: 0.35,
                      fontSize: { xs: '1.2rem', sm: '1.45rem' },
                      letterSpacing: -0.5,
                      textAlign: { xs: 'center', md: 'left' },
                    }}
                  >
                    €{total.toFixed(2)}
                  </Typography>
                </motion.div>
                <Typography
                  sx={{
                    fontFamily: '"SpaceMono", monospace',
                    fontSize: '0.66rem',
                    color: '#888',
                    mb: 0.8,
                    textAlign: { xs: 'center', md: 'left' },
                  }}
                >
                  {selectedCount === 0
                    ? 'Select at least one charm to build your set.'
                    : `${selectedCount} slot${selectedCount === 1 ? '' : 's'} selected. Ready to add these charms to Shopify cart.`}
                </Typography>
                {cartError ? (
                  <Typography
                    sx={{
                      fontFamily: '"SpaceMono", monospace',
                      fontSize: '0.62rem',
                      color: '#b42318',
                      mb: 0.8,
                    }}
                  >
                    {cartError}
                  </Typography>
                ) : null}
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
                    borderRadius: '4px',
                    py: { xs: 1.1, sm: 1.3 },
                    fontFamily: '"SpaceMono", monospace',
                    fontWeight: 400,
                    fontSize: { xs: '0.72rem', sm: '0.78rem' },
                    letterSpacing: 0,
                    boxShadow: 'none',
                    '&:hover:not(:disabled)': { boxShadow: 'none' },
                  }}
                >
                  {selectedCount === 0
                    ? 'Add at least one product'
                    : isSubmittingCart
                      ? 'Adding to cart...'
                      : `Add ${selectedCount} item${selectedCount > 1 ? 's' : ''} to cart  ·  €${total.toFixed(0)}`}
                </Button>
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
                      gap: 1.2,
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
                        <CharmCard charm={charm} compact onAdd={assignCharmToSlot} />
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
                      bgcolor: '#f5f5f5',
                      p: { xs: 1.5, sm: 2 },
                      display: 'flex',
                      flexDirection: 'column',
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
                      <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#7d7267', flexShrink: 0 }}>
                        {filteredCharms.length}
                      </Typography>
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

                    <Box sx={{ overflowY: { xs: 'visible', md: 'auto' }, overflowX: 'hidden', flex: 1, minHeight: 0 }}>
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
                        <Grid container spacing={1.2} sx={{ width: '100%', m: 0 }}>
                          {filteredCharms.map((charm, index) => (
                            <Grid key={charm.id} size={{ xs: 6, sm: 6, md: 6, lg: 4 }}>
                              <motion.div
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ ...SPRING, delay: index * 0.025 }}
                              >
                                <CharmCard charm={charm} onAdd={assignCharmToSlot} />
                              </motion.div>
                            </Grid>
                          ))}
                        </Grid>
                      )}
                    </Box>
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
