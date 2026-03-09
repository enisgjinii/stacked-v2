import { useEffect, useMemo, useReducer, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  CssBaseline,
  Grid,
  IconButton,
  Paper,
  Slider,
  Stack,
  SwipeableDrawer,
  Typography,
  useMediaQuery,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import CloseFullscreenRoundedIcon from '@mui/icons-material/CloseFullscreenRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import { AnimatePresence, motion } from 'framer-motion';
import type { Charm, SlotCharm } from '../types/database';
import { useCharms } from '../hooks/useCharms';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { Scene3D, type SlotPlacementMap } from './Scene3D';

const SLOT_COUNT = 6;
const IMAGE_FALLBACK_SRC = '/images/logo.png';
const CONFIG_STORAGE_KEY = 'stacked-configurator-config';
const CONFIG_QUERY_PARAM = 'stack';
const SPRING = { type: 'spring', stiffness: 240, damping: 32, mass: 0.8 } as const;

const PLACEMENTS_STORAGE_KEY = 'stacked-configurator-placements';

interface CharmPlacement {
  spin: number;
  tilt: number;
  scale: number;
  offsetY: number;
}

const DEFAULT_CHARM_PLACEMENT: CharmPlacement = {
  spin: 0,
  tilt: 0,
  scale: 1,
  offsetY: 0,
};

const PLACEMENT_CONTROLS = [
  { label: 'Spin', field: 'spin' as const, min: -180, max: 180, step: 1, fmt: (v: number) => `${v}°` },
  { label: 'Tilt', field: 'tilt' as const, min: -30, max: 30, step: 1, fmt: (v: number) => `${v}°` },
  { label: 'Size', field: 'scale' as const, min: 0.5, max: 2, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
  { label: 'Height', field: 'offsetY' as const, min: -0.004, max: 0.004, step: 0.0002, fmt: (v: number) => (v > 0.0001 ? '+' : v < -0.0001 ? '−' : '·') },
];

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
  addSelectionToCart?: (charms: Charm[]) => Promise<void>;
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

function serializeSnapshotToUrl(snapshot: ConfigSnapshot): string {
  return snapshot.slots.map((slot) => slot.charm?.id ?? '').join(',');
}

function buildShareUrl(snapshot: ConfigSnapshot): string | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const url = new URL(window.location.href);
  const serialized = serializeSnapshotToUrl(snapshot);

  if (snapshot.slots.every((slot) => slot.charm === null)) {
    url.searchParams.delete(CONFIG_QUERY_PARAM);
  } else {
    url.searchParams.set(CONFIG_QUERY_PARAM, serialized);
  }

  return url.toString();
}

function readUrlSnapshot(charmsById: Map<string, Charm>): UrlSnapshotResult | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const serialized = new URLSearchParams(window.location.search).get(CONFIG_QUERY_PARAM);
  if (serialized === null) {
    return null;
  }

  const charmIds = serialized.split(',').slice(0, SLOT_COUNT).map((value) => value.trim());
  const missingCharmIds: string[] = [];
  const restoredSlots = createEmptySlots().map((slot) => {
    const charmId = charmIds[slot.position];

    if (!charmId) {
      return slot;
    }

    const charm = charmsById.get(charmId) ?? null;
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
  return (
    <Card
      sx={{
        borderRadius: '6px',
        position: 'relative',
        bgcolor: '#ffffff',
        boxShadow: 'none',
        overflow: 'hidden',
      }}
    >
      <CardContent sx={{ p: compact ? 0.8 : 1.2, pb: compact ? '8px !important' : '10px !important' }}>
        <Box sx={{ position: 'relative' }}>
          <Box
            sx={{
              width: '100%',
              height: compact ? 124 : { xs: 172, sm: 156 },
              display: 'block',
              bgcolor: '#f5f5f5',
              borderRadius: '4px',
              mb: compact ? 0.6 : 0.8,
              overflow: 'hidden',
            }}
          >
            <Box
              component="img"
              src={charm.thumbnail_url}
              alt={charm.name}
              onError={(event) => applyImageFallback(event.currentTarget)}
              sx={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
                bgcolor: '#f5f5f5',
              }}
            />
          </Box>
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
                bgcolor: '#333333',
                color: '#ffffff',
                borderRadius: '50%',
                '&:hover': { bgcolor: '#111111' },
                boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
              }}
            >
              <AddRoundedIcon sx={{ fontSize: 14 }} />
            </IconButton>
          </motion.div>
        </Box>
        <Typography
          sx={{
            fontFamily: '"SpaceMono", monospace',
            fontWeight: 400,
            lineHeight: 1.3,
            fontSize: compact ? '0.62rem' : '0.7rem',
            color: '#333333',
            mb: compact ? 0.15 : 0.25,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {charm.name}
        </Typography>
        <Typography
          sx={{
            fontFamily: '"SpaceMono", monospace',
            fontWeight: 400,
            fontSize: compact ? '0.72rem' : '0.75rem',
            color: '#333333',
          }}
        >
          €{charm.price.toFixed(0)}
        </Typography>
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
  const loading = loadingOverride ?? fetchedLoading;

  const [state, dispatch] = useReducer(configuratorReducer, undefined, () => ({
    past: [],
    present: createEmptySnapshot(),
    future: [],
  }));
  const [isFullView, setIsFullView] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [hasHydratedConfig, setHasHydratedConfig] = useState(false);
  const [isSubmittingCart, setIsSubmittingCart] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [shareFeedbackIsError, setShareFeedbackIsError] = useState(false);
  const [initialConfigNotice, setInitialConfigNotice] = useState<string | null>(null);
  const [dragSourceSlot, setDragSourceSlot] = useState<number | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [placements, setPlacements] = useState<Record<number, CharmPlacement>>({});
  const isMobile = useMediaQuery('(max-width:899px)');

  const slots = state.present.slots;
  const selectedSlot = state.present.selectedSlot;
  const selectedSlotCharm = slots[selectedSlot]?.charm ?? null;
  const charmsById = useMemo(() => new Map(charms.map((charm) => [charm.id, charm])), [charms]);

  const currentPlacement = placements[selectedSlot] ?? DEFAULT_CHARM_PLACEMENT;

  const scenePlacements = useMemo<SlotPlacementMap>(() => {
    const map: SlotPlacementMap = {};
    for (const [pos, p] of Object.entries(placements)) {
      map[pos] = { x: 0, y: p.offsetY, z: 0, rx: p.tilt, ry: 0, rz: p.spin, scale: p.scale };
    }
    return map;
  }, [placements]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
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
      const rawPlacements = window.localStorage.getItem(PLACEMENTS_STORAGE_KEY);
      if (rawPlacements) {
        const parsed = JSON.parse(rawPlacements);
        if (typeof parsed === 'object' && parsed !== null) {
          setPlacements(parsed as Record<number, CharmPlacement>);
        }
      }
    } catch { /* ignore */ }
  }, [charms.length, charmsById, hasHydratedConfig]);

  useEffect(() => {
    if (!hasHydratedConfig || typeof window === 'undefined') {
      return;
    }

    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(serializeSnapshot(state.present)));
  }, [hasHydratedConfig, state.present]);

  useEffect(() => {
    if (!hasHydratedConfig || typeof window === 'undefined') return;
    window.localStorage.setItem(PLACEMENTS_STORAGE_KEY, JSON.stringify(placements));
  }, [hasHydratedConfig, placements]);

  useEffect(() => {
    setPlacements((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const key of Object.keys(next)) {
        const position = Number(key);
        if (!slots[position]?.charm) {
          delete next[position];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [slots]);

  useEffect(() => {
    if (!hasHydratedConfig || typeof window === 'undefined') {
      return;
    }

    const nextUrl = buildShareUrl(state.present);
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

  const updatePlacement = (field: keyof CharmPlacement, value: number) => {
    setPlacements((prev) => ({
      ...prev,
      [selectedSlot]: { ...(prev[selectedSlot] ?? DEFAULT_CHARM_PLACEMENT), [field]: value },
    }));
  };

  const resetPlacement = () => {
    setPlacements((prev) => {
      const next = { ...prev };
      delete next[selectedSlot];
      return next;
    });
  };

  const assignCharmToSlot = (charm: Charm) => {
    dispatch({ type: 'assign_charm', charm });
    if (isMobile) {
      setMobileDrawerOpen(false);
    }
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
      await copyTextToClipboard(shareUrl);
      setShareFeedback('Link copied');
      setShareFeedbackIsError(false);
    } catch {
      setShareFeedback('Copy failed');
      setShareFeedbackIsError(true);
    }
  };

  const addAllToCart = () => {
    const selectedCharms = slots.flatMap((slot) => (slot.charm ? [slot.charm] : []));

    if (selectedCharms.length === 0) {
      return;
    }

    if (!addSelectionToCart) {
      setCartError('Cart action is unavailable in this view.');
      return;
    }

    setCartError(null);
    setIsSubmittingCart(true);

    void addSelectionToCart(selectedCharms)
      .catch((error: unknown) => {
        setCartError(error instanceof Error ? error.message : 'Unable to add charms to cart right now.');
      })
      .finally(() => {
        setIsSubmittingCart(false);
      });
  };

  return (
    <>
      <CssBaseline />

      <AnimatePresence>
        {isFullView && isMobile && (
          <motion.div
            key="mobile-fullview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1300,
              background: '#f2f2f2',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', p: 1.2 }}>
              <Button
                size="small"
                variant="text"
                endIcon={<CloseFullscreenRoundedIcon sx={{ fontSize: 13 }} />}
                onClick={() => setIsFullView(false)}
                sx={{ color: '#333', fontSize: '0.72rem', fontFamily: '"SpaceMono", monospace' }}
              >
                Exit full view
              </Button>
            </Box>
            <Box sx={{ flex: 1, px: 1.5, pb: 2 }}>
              <Box
                sx={{
                  width: '100%',
                  height: '100%',
                  borderRadius: 4,
                  bgcolor: '#f2f2f2',
                  display: 'grid',
                  placeItems: 'center',
                  p: 2,
                }}
              >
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
            </Box>
          </motion.div>
        )}
      </AnimatePresence>

      {isMobile && (
        <SwipeableDrawer
          anchor="bottom"
          open={mobileDrawerOpen}
          onClose={() => setMobileDrawerOpen(false)}
          onOpen={() => setMobileDrawerOpen(true)}
          disableSwipeToOpen={false}
          swipeAreaWidth={20}
          PaperProps={{
            sx: {
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              maxHeight: '85vh',
              overflow: 'hidden',
            },
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1, pb: 0.5, cursor: 'grab' }}>
            <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: '#ccc' }} />
          </Box>
          <Typography
            sx={{
              fontFamily: '"SpaceMono", monospace',
              fontSize: '0.72rem',
              fontWeight: 400,
              color: '#999',
              letterSpacing: 1.2,
              textTransform: 'uppercase',
              px: 2,
              pb: 1,
            }}
          >
            Browse Charms
          </Typography>
          <Box
            sx={{
              bgcolor: '#f5f5f5',
              p: 2,
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              overflow: 'hidden',
            }}
          >
            <Box sx={{ overflowY: 'auto', flex: 1, minHeight: 0, WebkitOverflowScrolling: 'touch' }}>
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
              ) : (
                <Grid container spacing={1.2} sx={{ width: '100%', m: 0 }}>
                  {charms.map((charm) => (
                    <Grid key={charm.id} size={{ xs: 4, sm: 4 }}>
                      <CharmCard charm={charm} compact onAdd={assignCharmToSlot} />
                    </Grid>
                  ))}
                </Grid>
              )}
            </Box>
          </Box>
        </SwipeableDrawer>
      )}

      <Box sx={{ p: { xs: 0, sm: 1, md: 1.5 }, bgcolor: '#f2f2f2', minHeight: '100dvh' }}>
        <Paper
          elevation={0}
          sx={{
            borderRadius: { xs: 0, sm: '12px' },
            overflow: 'hidden',
            bgcolor: '#ffffff',
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: isFullView ? '1fr' : '44% 56%' },
            minHeight: { xs: '100dvh', md: '96vh' },
            transition: 'grid-template-columns 0.4s ease',
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', p: { xs: 1.5, sm: 2, lg: 2.5 }, bgcolor: '#ffffff', minHeight: 0 }}>
            <Stack direction="row" alignItems="center" spacing={0.8} sx={{ mb: 1 }}>
              <Typography
                sx={{
                  fontFamily: '"Title", sans-serif',
                  fontWeight: 700,
                  fontSize: { xs: '0.9rem', sm: '1.05rem' },
                  letterSpacing: 0.2,
                  color: '#333333',
                  flex: 1,
                }}
              >
                STACKED
              </Typography>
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
                  '&:hover': { borderColor: shareFeedbackIsError ? '#b42318' : '#999', bgcolor: 'transparent' },
                }}
              >
                {shareFeedback ?? 'Share link'}
              </Button>
              <Button
                size="small"
                variant="outlined"
                onClick={resetAll}
                sx={{
                  borderRadius: '4px',
                  fontSize: '0.68rem',
                  px: 1,
                  py: 0.3,
                  minHeight: 0,
                  borderColor: '#cccccc',
                  color: '#333333',
                  fontFamily: '"SpaceMono", monospace',
                  '&:hover': { borderColor: '#999', bgcolor: 'transparent' },
                }}
              >
                Reset
              </Button>
            </Stack>

            <Typography
              sx={{
                fontFamily: '"Title", sans-serif',
                fontWeight: 400,
                fontSize: { xs: '0.95rem', sm: '1.1rem' },
                color: '#333333',
                mb: 0.4,
                lineHeight: 1.3,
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
                }}
              >
                {initialConfigNotice}
              </Typography>
            ) : null}

            <motion.div
              layout
              transition={SPRING}
              style={{ borderRadius: 16, overflow: 'hidden', flex: !isMobile && isFullView ? 1 : undefined }}
            >
              <Box
                sx={{
                  height: {
                    xs: 'calc(42dvh - 20px)',
                    sm: 320,
                    md: isFullView ? 'calc(96vh - 180px)' : 400,
                  },
                  minHeight: { xs: 220, sm: 280 },
                  maxHeight: { xs: 380, md: 'none' },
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
                      placements={scenePlacements}
                    />
                  </RenderErrorBoundary>
                </Box>
              </Box>
            </motion.div>

            <Stack direction="row" alignItems="center" spacing={0.3} sx={{ mt: 0.5, mb: 0.8 }}>
              <IconButton
                size="small"
                onClick={() => dispatch({ type: 'undo' })}
                disabled={!canUndo}
                aria-label="Undo"
                sx={{ width: 28, height: 28, color: '#666' }}
              >
                <UndoRoundedIcon sx={{ fontSize: 15 }} />
              </IconButton>
              <IconButton
                size="small"
                onClick={() => dispatch({ type: 'redo' })}
                disabled={!canRedo}
                aria-label="Redo"
                sx={{ width: 28, height: 28, color: '#666' }}
              >
                <RedoRoundedIcon sx={{ fontSize: 15 }} />
              </IconButton>
              <Box sx={{ flex: 1 }} />
              {isMobile && (
                <IconButton
                  size="small"
                  onClick={() => setMobileDrawerOpen((open) => !open)}
                  aria-label="Browse charms"
                  sx={{ width: 28, height: 28, color: '#333' }}
                >
                  {mobileDrawerOpen ? <ExpandLessRoundedIcon sx={{ fontSize: 15 }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 15 }} />}
                </IconButton>
              )}
              <IconButton
                size="small"
                onClick={() => setIsFullView((current) => !current)}
                aria-label={isFullView ? 'Exit full view' : 'Full view'}
                sx={{ width: 28, height: 28, color: '#333' }}
              >
                {isFullView ? <CloseFullscreenRoundedIcon sx={{ fontSize: 15 }} /> : <OpenInFullRoundedIcon sx={{ fontSize: 15 }} />}
              </IconButton>
            </Stack>

            <Typography
              sx={{
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.58rem',
                fontWeight: 400,
                color: '#999999',
                letterSpacing: 1.2,
                textTransform: 'uppercase',
                mb: 0.4,
              }}
            >
              Your Selection
            </Typography>
            <Stack
              direction="row"
              spacing={0.5}
              sx={{
                mb: 1,
                flexWrap: 'nowrap',
                overflowX: 'auto',
                overflowY: 'hidden',
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
                pb: 0.3,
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
                    width: { xs: 38, sm: 42, md: 44 },
                    height: { xs: 34, sm: 38, md: 40 },
                    borderRadius: '6px',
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
                        sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <IconButton
                        size="small"
                        onClick={(event) => {
                          event.stopPropagation();
                          removeFromSlot(slot.position);
                        }}
                        sx={{
                          position: 'absolute',
                          top: 1,
                          right: 1,
                          width: 14,
                          height: 14,
                          bgcolor: 'rgba(0,0,0,0.55)',
                          color: '#fff',
                          '&:hover': { bgcolor: 'rgba(0,0,0,0.8)' },
                          zIndex: 2,
                        }}
                      >
                        <ClearRoundedIcon sx={{ fontSize: 9 }} />
                      </IconButton>
                    </>
                  ) : (
                    <Typography
                      sx={{
                        fontFamily: '"SpaceMono", monospace',
                        color: slot.position === selectedSlot ? '#333333' : '#c0c0c0',
                        fontWeight: 400,
                        fontSize: '0.62rem',
                      }}
                    >
                      {slot.position + 1}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>

            <AnimatePresence>
              {selectedSlotCharm && (
                <motion.div
                  key="placement-controls"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  style={{ overflow: 'hidden' }}
                >
                  <Box sx={{ mb: 1, pt: 0.3 }}>
                    <Stack direction="row" alignItems="center" sx={{ mb: 0.3 }}>
                      <Typography
                        sx={{
                          fontFamily: '"SpaceMono", monospace',
                          fontSize: '0.58rem',
                          fontWeight: 400,
                          color: '#999999',
                          letterSpacing: 1.2,
                          textTransform: 'uppercase',
                        }}
                      >
                        Placement
                      </Typography>
                      <Box sx={{ flex: 1 }} />
                      <Button
                        size="small"
                        onClick={resetPlacement}
                        sx={{
                          fontFamily: '"SpaceMono", monospace',
                          fontSize: '0.54rem',
                          color: '#999',
                          textTransform: 'none',
                          minWidth: 0,
                          px: 0.8,
                          py: 0,
                          '&:hover': { color: '#333', bgcolor: 'transparent' },
                        }}
                      >
                        Reset
                      </Button>
                    </Stack>
                    <Grid container spacing={1.5} sx={{ px: 0.2 }}>
                      {PLACEMENT_CONTROLS.map((ctrl) => (
                        <Grid key={ctrl.field} size={{ xs: 6 }}>
                          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: -0.5 }}>
                            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.54rem', color: '#777' }}>
                              {ctrl.label}
                            </Typography>
                            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.5rem', color: '#aaa' }}>
                              {ctrl.fmt(currentPlacement[ctrl.field])}
                            </Typography>
                          </Stack>
                          <Slider
                            value={currentPlacement[ctrl.field]}
                            min={ctrl.min}
                            max={ctrl.max}
                            step={ctrl.step}
                            onChange={(_, val) => updatePlacement(ctrl.field, val as number)}
                            size="small"
                            sx={{
                              color: '#333',
                              height: 3,
                              '& .MuiSlider-thumb': {
                                width: 10,
                                height: 10,
                                bgcolor: '#333',
                                '&:hover, &.Mui-focusVisible': { boxShadow: '0 0 0 5px rgba(51,51,51,0.12)' },
                              },
                              '& .MuiSlider-track': { border: 'none' },
                              '& .MuiSlider-rail': { bgcolor: '#e0e0e0' },
                            }}
                          />
                        </Grid>
                      ))}
                    </Grid>
                  </Box>
                </motion.div>
              )}
            </AnimatePresence>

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
                  style={{ display: 'flex', minHeight: 0 }}
                >
                  <Box
                    sx={{
                      bgcolor: '#f5f5f5',
                      p: { xs: 1.5, sm: 2 },
                      display: 'flex',
                      flexDirection: 'column',
                      minHeight: { xs: 'auto', md: 0 },
                      width: '100%',
                    }}
                  >
                    <Box sx={{ overflowY: { xs: 'visible', md: 'auto' }, overflowX: 'hidden', flex: { xs: 'none', md: 1 }, minHeight: 0 }}>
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
                      ) : (
                        <Grid container spacing={1.2} sx={{ width: '100%', m: 0 }}>
                          {charms.map((charm, index) => (
                            <Grid key={charm.id} size={{ xs: 6, sm: 4, md: 6, lg: 4 }}>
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
    </>
  );
}
