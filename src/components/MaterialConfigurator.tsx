import { useEffect, useMemo, useReducer, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CssBaseline,
  Divider,
  Drawer,
  Grid,
  IconButton,
  Paper,
  Stack,
  SwipeableDrawer,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import CloseFullscreenRoundedIcon from '@mui/icons-material/CloseFullscreenRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import ShoppingCartRoundedIcon from '@mui/icons-material/ShoppingCartRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import { AnimatePresence, motion } from 'framer-motion';
import type { Charm, SlotCharm } from '../types/database';
import { useCharms } from '../hooks/useCharms';
import { useCart } from '../hooks/useCart';
import { Scene3D } from './Scene3D';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { CharmModelThumbnail } from './CharmModelThumbnail';

const SLOT_COUNT = 6;
const MAX_ACTIVE_3D_THUMBNAILS = 8;
const IMAGE_FALLBACK_SRC = '/images/logo.png';
const CONFIG_STORAGE_KEY = 'stacked-configurator-config';
const CONFIG_QUERY_PARAM = 'stack';
const SPRING = { type: 'spring', stiffness: 240, damping: 32, mass: 0.8 } as const;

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
  | { type: 'reset' }
  | { type: 'undo' }
  | { type: 'redo' };

interface CharmCardProps {
  charm: Charm;
  index: number;
  compact?: boolean;
  onAdd: (charm: Charm) => void;
}

interface MaterialConfiguratorProps {
  charmsOverride?: Charm[];
  loadingOverride?: boolean;
  bandModelUrl?: string;
  mobileOptimized3D?: boolean;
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

function formatFilterLabel(value: string): string {
  if (value === 'all') {
    return 'All';
  }

  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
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

function CharmCard({ charm, index, compact = false, onAdd }: CharmCardProps) {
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
              height: compact ? 80 : { xs: 100, sm: 90 },
              display: 'block',
              bgcolor: '#f5f5f5',
              borderRadius: '4px',
              mb: compact ? 0.6 : 0.8,
              overflow: 'hidden',
            }}
          >
            {index < MAX_ACTIVE_3D_THUMBNAILS ? (
              <RenderErrorBoundary
                fallback={
                  <Box
                    component="img"
                    src={charm.thumbnail_url}
                    alt={charm.name}
                    onError={(event) => applyImageFallback(event.currentTarget)}
                    sx={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      display: 'block',
                      bgcolor: '#f5f5f5',
                    }}
                  />
                }
              >
                <CharmModelThumbnail modelUrl={charm.model_url} />
              </RenderErrorBoundary>
            ) : (
              <Box
                component="img"
                src={charm.thumbnail_url}
                alt={charm.name}
                onError={(event) => applyImageFallback(event.currentTarget)}
                sx={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  display: 'block',
                  bgcolor: '#f5f5f5',
                }}
              />
            )}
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
  bandModelUrl,
  mobileOptimized3D = false,
  addSelectionToCart,
}: MaterialConfiguratorProps) {
  const { charms: fetchedCharms, loading: fetchedLoading } = useCharms();
  const {
    cartItems,
    addToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    total: cartTotal,
    itemCount,
  } = useCart();
  const charms = charmsOverride ?? fetchedCharms;
  const loading = loadingOverride ?? fetchedLoading;
  const usesExternalCart = typeof addSelectionToCart === 'function';

  const [state, dispatch] = useReducer(configuratorReducer, undefined, () => ({
    past: [],
    present: createEmptySnapshot(),
    future: [],
  }));
  const [search, setSearch] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [isFullView, setIsFullView] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [hasHydratedConfig, setHasHydratedConfig] = useState(false);
  const [isSubmittingCart, setIsSubmittingCart] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [shareFeedbackIsError, setShareFeedbackIsError] = useState(false);
  const [initialConfigNotice, setInitialConfigNotice] = useState<string | null>(null);
  const isMobile = useMediaQuery('(max-width:899px)');

  const slots = state.present.slots;
  const selectedSlot = state.present.selectedSlot;
  const charmsById = useMemo(() => new Map(charms.map((charm) => [charm.id, charm])), [charms]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsFullView(false);
        setCartDrawerOpen(false);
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

  const filterOptions = useMemo(() => {
    const categories = Array.from(new Set(charms.map((charm) => charm.category))).sort();
    return [
      { value: 'all', label: 'All' },
      ...categories.map((category) => ({
        value: category,
        label: formatFilterLabel(category),
      })),
    ];
  }, [charms]);

  useEffect(() => {
    if (!filterOptions.some((option) => option.value === selectedFilter)) {
      setSelectedFilter('all');
    }
  }, [filterOptions, selectedFilter]);

  const filteredCharms = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return charms.filter((charm) => {
      const matchesSearch = normalizedSearch === ''
        || charm.name.toLowerCase().includes(normalizedSearch)
        || charm.description.toLowerCase().includes(normalizedSearch);
      const matchesFilter = selectedFilter === 'all' || charm.category === selectedFilter;

      return matchesSearch && matchesFilter;
    });
  }, [charms, search, selectedFilter]);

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

    if (usesExternalCart && addSelectionToCart) {
      setCartError(null);
      setIsSubmittingCart(true);

      void addSelectionToCart(selectedCharms)
        .catch((error: unknown) => {
          setCartError(error instanceof Error ? error.message : 'Unable to add charms to cart right now.');
        })
        .finally(() => {
          setIsSubmittingCart(false);
        });
      return;
    }

    selectedCharms.forEach((charm) => {
      addToCart(charm);
    });

    setCartDrawerOpen(true);
  };

  const cartDrawerAnchor = isMobile ? 'bottom' : 'right';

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
              <RenderErrorBoundary
                fallback={
                  <Box sx={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', p: 2 }}>
                    <Typography variant="body2" color="text.secondary" align="center">
                      3D preview unavailable in this browser.
                    </Typography>
                  </Box>
                }
              >
                <Scene3D
                  slots={slots}
                  selectedSlot={selectedSlot}
                  onSlotClick={(position) => dispatch({ type: 'select_slot', position })}
                  bandModelUrl={bandModelUrl}
                  mobileOptimized={mobileOptimized3D}
                />
              </RenderErrorBoundary>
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
            <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: 1.4 }}>
              <TextField
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search"
                size="small"
                slotProps={{
                  input: {
                    startAdornment: <SearchRoundedIcon fontSize="small" sx={{ mr: 0.6, color: '#aaa', fontSize: 16 }} />,
                    endAdornment: search ? (
                      <IconButton size="small" onClick={() => setSearch('')} sx={{ p: 0.2 }}>
                        <ClearRoundedIcon sx={{ fontSize: 14, color: '#aaa' }} />
                      </IconButton>
                    ) : null,
                  },
                }}
                sx={{
                  width: '100%',
                  '& .MuiInputBase-root': {
                    bgcolor: '#fff',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontFamily: '"SpaceMono", monospace',
                    height: 36,
                    px: 0.5,
                  },
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#ccc' },
                }}
              />
            </Stack>
            <Stack direction="row" spacing={0.8} sx={{ mb: 1.6, flexWrap: 'wrap', rowGap: 0.8 }}>
              {filterOptions.map((option) => {
                const active = selectedFilter === option.value;
                return (
                  <Chip
                    key={option.value}
                    label={option.label}
                    size="small"
                    onClick={() => setSelectedFilter(option.value)}
                    sx={{
                      bgcolor: active ? '#333' : 'transparent',
                      color: active ? '#fff' : '#555',
                      borderRadius: '4px',
                      fontFamily: '"SpaceMono", monospace',
                      fontWeight: 400,
                      fontSize: '0.7rem',
                      height: 28,
                      '& .MuiChip-label': { px: 1.2 },
                      '&:hover': { bgcolor: active ? '#111' : '#f0f0f0' },
                    }}
                  />
                );
              })}
            </Stack>
            <Typography
              sx={{
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.62rem',
                color: '#888',
                mb: 1,
              }}
            >
              {filteredCharms.length} charm{filteredCharms.length === 1 ? '' : 's'} available
            </Typography>
            <Box sx={{ overflowY: 'auto', flex: 1, minHeight: 0, WebkitOverflowScrolling: 'touch' }}>
              {loading && charms.length === 0 ? (
                <Box sx={{ py: 6, textAlign: 'center' }}>
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                    Loading charms...
                  </Typography>
                </Box>
              ) : filteredCharms.length === 0 ? (
                <Box sx={{ py: 6, textAlign: 'center' }}>
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                    No charms match this search yet.
                  </Typography>
                </Box>
              ) : (
                <Grid container spacing={1.2} sx={{ width: '100%', m: 0 }}>
                  {filteredCharms.map((charm, index) => (
                    <Grid key={charm.id} size={{ xs: 4, sm: 4 }}>
                      <CharmCard charm={charm} index={index} compact onAdd={assignCharmToSlot} />
                    </Grid>
                  ))}
                </Grid>
              )}
            </Box>
          </Box>
        </SwipeableDrawer>
      )}

      {!usesExternalCart && (
        <Drawer
          anchor={cartDrawerAnchor}
          open={cartDrawerOpen}
          onClose={() => setCartDrawerOpen(false)}
          PaperProps={{
            sx: {
              width: { xs: '100%', sm: cartDrawerAnchor === 'right' ? 380 : '100%' },
              maxWidth: '100%',
              height: cartDrawerAnchor === 'bottom' ? 'min(82vh, 640px)' : '100%',
              borderTopLeftRadius: cartDrawerAnchor === 'bottom' ? 16 : 0,
              borderTopRightRadius: cartDrawerAnchor === 'bottom' ? 16 : 0,
            },
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 2, py: 1.5, borderBottom: '1px solid #ececec' }}>
            <ShoppingCartRoundedIcon sx={{ fontSize: 18, color: '#333' }} />
            <Typography sx={{ flex: 1, fontFamily: '"Title", sans-serif', fontSize: '1rem', color: '#333' }}>
              Cart
            </Typography>
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
              {itemCount} item{itemCount === 1 ? '' : 's'}
            </Typography>
            <IconButton size="small" onClick={() => setCartDrawerOpen(false)}>
              <ClearRoundedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Stack>

          <Box sx={{ flex: 1, overflowY: 'auto', px: 2, py: 1.5 }}>
            {cartItems.length === 0 ? (
              <Box sx={{ py: 10, textAlign: 'center' }}>
                <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1rem', color: '#333', mb: 0.8 }}>
                  Your cart is empty
                </Typography>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                  Add charms from your configuration to keep them here.
                </Typography>
              </Box>
            ) : (
              <Stack spacing={1.2}>
                {cartItems.map((item) => (
                  <Box
                    key={item.charm.id}
                    sx={{
                      border: '1px solid #ececec',
                      borderRadius: '8px',
                      p: 1.2,
                      bgcolor: '#fff',
                    }}
                  >
                    <Stack direction="row" spacing={1.2}>
                      <Box
                        component="img"
                        src={item.charm.thumbnail_url}
                        alt={item.charm.name}
                        onError={(event) => applyImageFallback(event.currentTarget)}
                        sx={{
                          width: 64,
                          height: 64,
                          borderRadius: '6px',
                          objectFit: 'cover',
                          bgcolor: '#f5f5f5',
                          flexShrink: 0,
                        }}
                      />
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography
                          sx={{
                            fontFamily: '"SpaceMono", monospace',
                            fontSize: '0.72rem',
                            color: '#333',
                            mb: 0.4,
                          }}
                        >
                          {item.charm.name}
                        </Typography>
                        <Typography
                          sx={{
                            fontFamily: '"SpaceMono", monospace',
                            fontSize: '0.68rem',
                            color: '#777',
                            mb: 1,
                          }}
                        >
                          €{item.charm.price.toFixed(2)} each
                        </Typography>
                        <Stack direction="row" alignItems="center" spacing={0.6}>
                          <IconButton
                            size="small"
                            onClick={() => updateQuantity(item.charm.id, item.quantity - 1)}
                            sx={{ bgcolor: '#f4f4f4', borderRadius: '4px' }}
                          >
                            <RemoveRoundedIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                          <Typography sx={{ minWidth: 24, textAlign: 'center', fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem' }}>
                            {item.quantity}
                          </Typography>
                          <IconButton
                            size="small"
                            onClick={() => updateQuantity(item.charm.id, item.quantity + 1)}
                            sx={{ bgcolor: '#f4f4f4', borderRadius: '4px' }}
                          >
                            <AddRoundedIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                          <Box sx={{ flex: 1 }} />
                          <IconButton size="small" onClick={() => removeFromCart(item.charm.id)}>
                            <ClearRoundedIcon sx={{ fontSize: 16, color: '#555' }} />
                          </IconButton>
                        </Stack>
                      </Box>
                    </Stack>
                  </Box>
                ))}
              </Stack>
            )}
          </Box>

          <Box sx={{ borderTop: '1px solid #ececec', px: 2, py: 1.5 }}>
            <Stack direction="row" alignItems="center" sx={{ mb: 1.1 }}>
              <Typography sx={{ flex: 1, fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#555' }}>
                Subtotal
              </Typography>
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '1rem', color: '#333' }}>
                €{cartTotal.toFixed(2)}
              </Typography>
            </Stack>
            <Button
              fullWidth
              variant="outlined"
              disabled={cartItems.length === 0}
              onClick={clearCart}
              sx={{
                borderRadius: '4px',
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.72rem',
                borderColor: '#ccc',
                color: '#333',
                '&:hover': { borderColor: '#999', bgcolor: 'transparent' },
              }}
            >
              Clear cart
            </Button>
            <Typography sx={{ mt: 1, fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#999', textAlign: 'center' }}>
              Cart contents are saved locally in this demo.
            </Typography>
          </Box>
          </Box>
        </Drawer>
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
              {!usesExternalCart && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setCartDrawerOpen(true)}
                  startIcon={<ShoppingCartRoundedIcon sx={{ fontSize: 14 }} />}
                  sx={{
                    borderRadius: '4px',
                    fontSize: '0.68rem',
                    px: 1,
                    py: 0.3,
                    minHeight: 0,
                    borderColor: itemCount > 0 ? '#333333' : '#cccccc',
                    color: '#333333',
                    fontFamily: '"SpaceMono", monospace',
                    '&:hover': { borderColor: '#999', bgcolor: 'transparent' },
                  }}
                >
                  Cart {itemCount > 0 ? `(${itemCount})` : ''}
                </Button>
              )}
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
                fontSize: '0.68rem',
                color: '#777',
                mb: 1.2,
              }}
            >
              Editing slot {selectedSlot + 1}. Your configuration is saved automatically on this device and can be shared by link.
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
                <RenderErrorBoundary
                  fallback={
                    <Box sx={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', p: 2 }}>
                      <Typography variant="body2" color="text.secondary" align="center">
                        3D preview unavailable in this browser.
                      </Typography>
                    </Box>
                  }
                >
                  <Scene3D
                    slots={slots}
                    selectedSlot={selectedSlot}
                    onSlotClick={(position) => dispatch({ type: 'select_slot', position })}
                    bandModelUrl={bandModelUrl}
                    mobileOptimized={mobileOptimized3D}
                  />
                </RenderErrorBoundary>
              </Box>
            </motion.div>

            <Stack direction="row" alignItems="center" sx={{ mt: 1, mb: 1.2 }}>
              <Button
                size="small"
                variant="text"
                startIcon={<UndoRoundedIcon sx={{ fontSize: 13 }} />}
                onClick={() => dispatch({ type: 'undo' })}
                disabled={!canUndo}
                sx={{ color: '#666', fontSize: '0.68rem', px: 0.5, fontFamily: '"SpaceMono", monospace' }}
              >
                Undo
              </Button>
              <Button
                size="small"
                variant="text"
                startIcon={<RedoRoundedIcon sx={{ fontSize: 13 }} />}
                onClick={() => dispatch({ type: 'redo' })}
                disabled={!canRedo}
                sx={{ color: '#666', fontSize: '0.68rem', px: 0.5, fontFamily: '"SpaceMono", monospace' }}
              >
                Redo
              </Button>
              <Box sx={{ flex: 1 }} />
              {isMobile && (
                <Button
                  size="small"
                  variant="text"
                  endIcon={mobileDrawerOpen ? <ExpandLessRoundedIcon sx={{ fontSize: 13 }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 13 }} />}
                  onClick={() => setMobileDrawerOpen((open) => !open)}
                  sx={{ color: '#333', fontSize: '0.68rem', px: 0.5, fontFamily: '"SpaceMono", monospace' }}
                >
                  Browse
                </Button>
              )}
              <Button
                size="small"
                variant="text"
                endIcon={isFullView ? <CloseFullscreenRoundedIcon sx={{ fontSize: 13 }} /> : <OpenInFullRoundedIcon sx={{ fontSize: 13 }} />}
                onClick={() => setIsFullView((current) => !current)}
                sx={{ color: '#333', fontSize: '0.68rem', px: 0.5, fontFamily: '"SpaceMono", monospace' }}
              >
                {isFullView ? 'Exit' : 'Full view'}
              </Button>
            </Stack>

            <Typography
              sx={{
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.62rem',
                fontWeight: 400,
                color: '#999999',
                letterSpacing: 1.2,
                textTransform: 'uppercase',
                mb: 0.6,
              }}
            >
              Your Selection
            </Typography>
            <Stack direction="row" spacing={0.6} sx={{ mb: 1.5, flexWrap: 'wrap', rowGap: 0.6 }}>
              {slots.map((slot) => (
                <Box
                  key={slot.position}
                  onClick={() => dispatch({ type: 'select_slot', position: slot.position })}
                  sx={{
                    width: { xs: 42, sm: 48, md: 52 },
                    height: { xs: 38, sm: 44, md: 48 },
                    borderRadius: '4px',
                    border: slot.position === selectedSlot ? '2px solid #333333' : '2px solid transparent',
                    bgcolor: slot.charm ? '#fff' : '#f0f0f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    position: 'relative',
                    transition: 'border-color 0.15s',
                    flexShrink: 0,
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
                          top: 2,
                          right: 2,
                          width: 16,
                          height: 16,
                          bgcolor: '#333333',
                          color: '#fff',
                          '&:hover': { bgcolor: '#000' },
                          zIndex: 2,
                        }}
                      >
                        <ClearRoundedIcon sx={{ fontSize: 10 }} />
                      </IconButton>
                    </>
                  ) : (
                    <Typography
                      sx={{
                        fontFamily: '"SpaceMono", monospace',
                        color: slot.position === selectedSlot ? '#333333' : '#cccccc',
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
                  : usesExternalCart
                    ? `${selectedCount} slot${selectedCount === 1 ? '' : 's'} selected. Ready to add these charms to Shopify cart.`
                    : `${selectedCount} slot${selectedCount === 1 ? '' : 's'} selected. Cart currently holds ${itemCount} item${itemCount === 1 ? '' : 's'}.`}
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
                    <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: 1.4, flexWrap: 'wrap', rowGap: 0.8 }}>
                      <Box sx={{ flex: 1 }} />
                      <TextField
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search"
                        size="small"
                        slotProps={{
                          input: {
                            startAdornment: <SearchRoundedIcon fontSize="small" sx={{ mr: 0.6, color: '#aaa', fontSize: 16 }} />,
                            endAdornment: search ? (
                              <IconButton size="small" onClick={() => setSearch('')} sx={{ p: 0.2 }}>
                                <ClearRoundedIcon sx={{ fontSize: 14, color: '#aaa' }} />
                              </IconButton>
                            ) : null,
                          },
                        }}
                        sx={{
                          width: { xs: '100%', sm: 200 },
                          '& .MuiInputBase-root': {
                            bgcolor: '#ffffff',
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            fontFamily: '"SpaceMono", monospace',
                            height: 32,
                            px: 0.5,
                          },
                          '& .MuiOutlinedInput-notchedOutline': { borderColor: '#cccccc' },
                          '& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#999999' },
                          '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#333333', borderWidth: 1 },
                        }}
                      />
                    </Stack>

                    <Stack direction="row" spacing={0.8} sx={{ mb: 1.2, flexWrap: 'wrap', rowGap: 0.8 }}>
                      {filterOptions.map((option) => {
                        const active = selectedFilter === option.value;
                        return (
                          <Chip
                            key={option.value}
                            label={option.label}
                            size="small"
                            onClick={() => setSelectedFilter(option.value)}
                            sx={{
                              bgcolor: active ? '#333333' : 'transparent',
                              color: active ? '#ffffff' : '#555555',
                              borderRadius: '4px',
                              fontFamily: '"SpaceMono", monospace',
                              fontWeight: 400,
                              fontSize: '0.7rem',
                              height: 28,
                              '& .MuiChip-label': { px: 1.2 },
                              '&:hover': { bgcolor: active ? '#111' : '#f0f0f0' },
                            }}
                          />
                        );
                      })}
                    </Stack>

                    <Stack direction="row" alignItems="center" sx={{ mb: 1.2 }}>
                      <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.66rem', color: '#777' }}>
                        {filteredCharms.length} charm{filteredCharms.length === 1 ? '' : 's'} shown
                      </Typography>
                      <Box sx={{ flex: 1 }} />
                      <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.66rem', color: '#999' }}>
                        Click a charm to place it in slot {selectedSlot + 1}
                      </Typography>
                    </Stack>
                    <Divider sx={{ mb: 1.2, borderColor: '#ebebeb' }} />

                    <Box sx={{ overflowY: { xs: 'visible', md: 'auto' }, overflowX: 'hidden', flex: { xs: 'none', md: 1 }, minHeight: 0 }}>
                      {loading && charms.length === 0 ? (
                        <Box sx={{ py: 6, textAlign: 'center' }}>
                          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                            Loading charms...
                          </Typography>
                        </Box>
                      ) : filteredCharms.length === 0 ? (
                        <Box sx={{ py: 6, textAlign: 'center' }}>
                          <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '0.95rem', color: '#333', mb: 0.6 }}>
                            No matches found
                          </Typography>
                          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#777' }}>
                            Try a different search term or filter.
                          </Typography>
                        </Box>
                      ) : (
                        <Grid container spacing={1.2} sx={{ width: '100%', m: 0 }}>
                          {filteredCharms.map((charm, index) => (
                            <Grid key={charm.id} size={{ xs: 6, sm: 4, md: 6, lg: 4 }}>
                              <motion.div
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ ...SPRING, delay: index * 0.025 }}
                              >
                                <CharmCard charm={charm} index={index} onAdd={assignCharmToSlot} />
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
