import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Collapse,
  IconButton,
  InputBase,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import ReplyRoundedIcon from '@mui/icons-material/ReplyRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import { AnimatePresence, motion } from 'framer-motion';
import type { Charm, SlotCharm } from '../types/database';
import { hasCharmThumbnail, IMAGE_PLACEHOLDER_SRC } from '../lib/charmCatalog';
import { formatMoney } from '../lib/money';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { Scene3D } from './Scene3D';

const MOBILE_SPRING = { type: 'spring', stiffness: 280, damping: 30, mass: 0.9 } as const;
const MOBILE_ACTION_PILL_SX = {
  minWidth: 0,
  px: 1.15,
  py: 0.4,
  minHeight: 34,
  borderRadius: '999px',
  bgcolor: 'rgba(255,255,255,0.94)',
  border: '1px solid rgba(0,0,0,0.08)',
  color: '#2f2f2f',
  fontFamily: '"SpaceMono", monospace',
  fontSize: '0.62rem',
  textTransform: 'none',
  boxShadow: '0 8px 18px rgba(0,0,0,0.08)',
  backdropFilter: 'blur(10px)',
  WebkitBackdropFilter: 'blur(10px)',
  '&:hover': {
    bgcolor: 'rgba(255,255,255,0.98)',
  },
} as const;

interface MobileMaterialConfiguratorProps {
  slots: SlotCharm[];
  selectedSlot: number;
  cameraFocusSlot: number;
  bandModelUrl?: string;
  bandSummary?: string;
  bandUsageNotice?: string;
  bandUploadFeedback?: string | null;
  bandUploadFeedbackIsError?: boolean;
  isBandUploadPending?: boolean;
  isUsingCustomBand?: boolean;
  isBandUploadEnabled?: boolean;
  selectedSlotCharm: Charm | null;
  selectedCount: number;
  total: number;
  discountSubtotal?: number;
  discountedTotal?: number;
  hasDiscount?: boolean;
  discountSavings?: string | null;
  discountLabels?: string[];
  discountStatusNotice?: string | null;
  currencyCode?: string | null;
  imageZoomScale?: number;
  loading: boolean;
  charms: Charm[];
  initialConfigNotice: string | null;
  shareFeedback: string | null;
  shareFeedbackIsError: boolean;
  cartError: string | null;
  isSubmittingCart: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isFullView: boolean;
  viewerResetVersion: number;
  viewerZoomInVersion: number;
  viewerZoomOutVersion: number;
  viewerFrontVersion: number;
  viewerBackVersion: number;
  onSelectSlot: (position: number) => void;
  onAssignCharm: (charm: Charm) => void;
  onRemoveSlot: (position: number) => void;
  onChooseBandFile?: () => void;
  onResetBand?: () => void;
  onShare: () => void;
  onReset: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFrontView: () => void;
  onBackView: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onToggleFullView: () => void;
  onAddAllToCart: () => void;
}

interface MobileCharmTileProps {
  charm: Charm;
  onAdd: (charm: Charm) => void;
  currencyCode?: string | null;
  imageZoomScale?: number;
}

function applyImageFallback(image: HTMLImageElement) {
  image.onerror = null;
  image.src = IMAGE_PLACEHOLDER_SRC;
}

function ViewerFallback({ charm }: { charm: Charm | null }) {
  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        display: 'grid',
        placeItems: 'center',
        p: 2,
      }}
    >
      {charm ? (
        <Box
          component="img"
          src={charm.thumbnail_url}
          alt={charm.name}
          onError={(event) => applyImageFallback(event.currentTarget)}
          sx={{ width: '100%', height: '100%', objectFit: 'contain', maxWidth: 360 }}
        />
      ) : (
        <Typography
          sx={{
            fontFamily: '"SpaceMono", monospace',
            fontSize: '0.72rem',
            color: '#6a6a6a',
            textAlign: 'center',
            maxWidth: 240,
            lineHeight: 1.6,
          }}
        >
          Pick a slot, then tap any charm below to start building your stack.
        </Typography>
      )}
    </Box>
  );
}

function MobileCharmTile({ charm, onAdd, currencyCode, imageZoomScale = 1.5 }: MobileCharmTileProps) {
  const [imageErrored, setImageErrored] = useState(false);
  const showThumbnail = hasCharmThumbnail(charm.thumbnail_url) && !imageErrored;
  const imageZoom = 2.15;
  void imageZoomScale;

  return (
    <motion.div layout transition={MOBILE_SPRING}>
      <Box
        sx={{
          position: 'relative',
          borderRadius: '16px',
          overflow: 'hidden',
          bgcolor: '#ffffff',
          boxShadow: '0 10px 24px rgba(0,0,0,0.14)',
          display: 'flex',
          flexDirection: 'column',
          transition: 'box-shadow 180ms ease',
          '&:active': {
            boxShadow: '0 6px 16px rgba(0,0,0,0.12)',
          },
        }}
      >
        {/* Image area */}
        <Box
          sx={{
            position: 'relative',
            aspectRatio: '1 / 0.82',
            overflow: 'hidden',
            bgcolor: '#ffffff',
            flexShrink: 0,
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
                transform: `scale(${imageZoom})`,
                transformOrigin: 'center',
                transition: 'transform 350ms ease',
              }}
            />
          ) : (
            <Stack
              alignItems="center"
              justifyContent="center"
              sx={{ width: '100%', height: '100%', color: '#7a7a7a' }}
            >
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '1.1rem' }}>
                {charm.name.charAt(0).toUpperCase()}
              </Typography>
            </Stack>
          )}
        </Box>

        {/* Info area */}
        <Box sx={{ px: 1, pt: 0.55, pb: 0.7 }}>
          <Stack direction="row" alignItems="baseline" justifyContent="space-between" spacing={0.5}>
            <Typography
              sx={{
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.72rem',
                color: '#121212',
                lineHeight: 1.2,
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
                fontSize: '0.72rem',
                color: '#121212',
                flexShrink: 0,
              }}
            >
              {formatMoney(charm.price, currencyCode ?? charm.currency_code, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
            </Typography>
          </Stack>
        </Box>

        {/* Floating + button */}
        <IconButton
          onClick={() => onAdd(charm)}
          sx={{
            position: 'absolute',
            top: 6,
            right: 6,
            width: 32,
            height: 32,
            bgcolor: '#1A73E8',
            color: '#ffffff',
            '&:hover': { bgcolor: '#1A73E8', transform: 'scale(1.08)' },
            transition: 'background-color 0.2s ease, transform 0.15s ease',
            zIndex: 4,
          }}
        >
          <AddRoundedIcon sx={{ fontSize: 17 }} />
        </IconButton>
      </Box>
    </motion.div>
  );
}

export function MobileMaterialConfigurator({
  slots,
  selectedSlot,
  cameraFocusSlot,
  bandModelUrl,
  bandSummary = '',
  bandUsageNotice = '',
  bandUploadFeedback = null,
  bandUploadFeedbackIsError = false,
  isBandUploadPending = false,
  isUsingCustomBand = false,
  isBandUploadEnabled = false,
  selectedSlotCharm,
  selectedCount,
  total,
  discountSubtotal,
  discountedTotal,
  hasDiscount = false,
  discountSavings,
  discountLabels = [],
  discountStatusNotice,
  currencyCode,
  imageZoomScale = 1.5,
  loading,
  charms,
  initialConfigNotice,
  shareFeedback,
  shareFeedbackIsError,
  cartError,
  isSubmittingCart,
  canUndo,
  canRedo,
  isFullView,
  viewerResetVersion,
  viewerZoomInVersion,
  viewerZoomOutVersion,
  viewerFrontVersion,
  viewerBackVersion,
  onSelectSlot,
  onAssignCharm,
  onRemoveSlot,
  onChooseBandFile,
  onResetBand,
  onShare,
  onReset,
  onUndo,
  onRedo,
  onToggleFullView,
  onAddAllToCart,
}: MobileMaterialConfiguratorProps) {
  const showViewerControls = true;
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [slotsExpanded, setSlotsExpanded] = useState(true);
  const [isResetPromptOpen, setIsResetPromptOpen] = useState(false);

  const categories = useMemo(() => (
    ['all', ...Array.from(new Set(charms.map((charm) => charm.category).filter(Boolean)))]
  ), [charms]);

  const filteredCharms = useMemo(() => {
    const normalizedQuery = searchTerm.trim().toLowerCase();

    return charms.filter((charm) => {
      const matchesCategory = selectedCategory === 'all' || charm.category === selectedCategory;
      const matchesQuery = normalizedQuery.length === 0
        || charm.name.toLowerCase().includes(normalizedQuery)
        || charm.description.toLowerCase().includes(normalizedQuery);

      return matchesCategory && matchesQuery;
    });
  }, [charms, searchTerm, selectedCategory]);

  const displaySubtotal = discountSubtotal ?? total;
  const displayTotal = discountedTotal ?? total;
  const showBandCard = Boolean(bandSummary || bandUploadFeedback || bandUsageNotice || isBandUploadEnabled);

  return (
    <>
      {/* ── FULL-SCREEN VIEWER OVERLAY ── */}
      <AnimatePresence>
        {isFullView ? (
          <motion.div
            key="mobile-viewer-overlay"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.24 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1400,
              background: '#f3f3f3',
              padding: '14px 12px calc(16px + env(safe-area-inset-bottom))',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.1rem', color: '#2c2c2c' }}>
                  Full viewer
                </Typography>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.7rem', color: '#707070' }}>
                  Slot {selectedSlot + 1} active
                </Typography>
              </Box>
              <Button
                onClick={onToggleFullView}
                sx={{
                  ...MOBILE_ACTION_PILL_SX,
                  minHeight: 32,
                  px: 1.2,
                  bgcolor: 'rgba(255,255,255,0.96)',
                }}
              >
                Close X
              </Button>
            </Stack>

            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                display: 'grid',
                placeItems: 'center',
                px: 0.2,
              }}
            >
              <Paper
                elevation={0}
                sx={{
                  width: '100%',
                  maxWidth: 560,
                  aspectRatio: '1 / 1.18',
                  maxHeight: 'calc(100dvh - 118px)',
                  borderRadius: '16px',
                  overflow: 'hidden',
                  bgcolor: '#ffffff',
                  border: '1px solid #e9e9e9',
                }}
              >
                <RenderErrorBoundary fallback={<ViewerFallback charm={selectedSlotCharm} />}>
                  <Scene3D
                    slots={slots}
                    selectedSlot={selectedSlot}
                    cameraFocusSlot={cameraFocusSlot}
                    bandModelUrl={bandModelUrl}
                    onSlotClick={onSelectSlot}
                    mobileOptimized
                    fullView
                    autoRotate={false}
                    autoRotateDirection={1}
                    resetViewVersion={viewerResetVersion}
                    zoomInVersion={viewerZoomInVersion}
                    zoomOutVersion={viewerZoomOutVersion}
                    frontViewVersion={viewerFrontVersion}
                    backViewVersion={viewerBackVersion}
                  />
                </RenderErrorBoundary>
              </Paper>
            </Box>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* ── MAIN LAYOUT ── */}
      <Box
        sx={{
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          background: '#f2f2f2',
        }}
      >
        {/* ── HEADER ── */}
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{ px: 1.25, pt: 0.9, pb: 0.45, flexShrink: 0, overflow: 'visible' }}
        >
          <Stack direction="row" alignItems="center" spacing={0.9} sx={{ minWidth: 0 }}>
            <Box
              component="img"
              src="/images/logo.png"
              alt="STACKED"
              sx={{
                width: 104,
                maxWidth: '100%',
                height: 38,
                objectFit: 'contain',
                display: 'block',
                flexShrink: 0,
                objectPosition: 'center',
              }}
            />
          </Stack>

          <Stack direction="row" alignItems="center" spacing={0.65} sx={{ minWidth: 0, mr: '96px' }}>
            <Button
              size="small"
              onClick={onShare}
              startIcon={<ReplyRoundedIcon sx={{ fontSize: 15, transform: 'scaleX(-1)' }} />}
              sx={{
                ...MOBILE_ACTION_PILL_SX,
                px: 1.1,
                minHeight: 32,
                bgcolor: shareFeedbackIsError ? '#f8d7d3' : MOBILE_ACTION_PILL_SX.bgcolor,
                color: shareFeedbackIsError ? '#8f2d2d' : '#2f2f2f',
                whiteSpace: 'nowrap',
                boxShadow: '0 8px 18px rgba(0,0,0,0.08)',
                '&:hover': {
                  bgcolor: shareFeedbackIsError ? '#f3c7c0' : '#e3e3e3',
                },
              }}
            >
              {shareFeedback ?? 'Share your stack'}
            </Button>
          </Stack>
        </Stack>

        {!isFullView ? (
          <IconButton
            aria-label="Open full screen"
            onClick={onToggleFullView}
            sx={{
              position: 'fixed',
              top: 'calc(56px + env(safe-area-inset-top))',
              right: 12,
              width: 32,
              height: 32,
              color: '#2f2f2f',
              bgcolor: 'rgba(255,255,255,0.94)',
              border: '1px solid rgba(0,0,0,0.08)',
              boxShadow: '0 8px 18px rgba(0,0,0,0.08)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              zIndex: 1250,
              '&:hover': {
                bgcolor: 'rgba(255,255,255,0.98)',
              },
            }}
          >
            <OpenInFullRoundedIcon sx={{ fontSize: 17 }} />
          </IconButton>
        ) : null}

        {shareFeedback && shareFeedback !== 'Share your stack' ? (
          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.7rem', color: shareFeedbackIsError ? '#8f2d2d' : '#4c4c4c', px: 1.25, pb: 0.2, textAlign: 'center' }}>
            {shareFeedback}
          </Typography>
        ) : null}

        {initialConfigNotice ? (
          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.7rem', color: '#7a4a4a', px: 1.25, pb: 0.2, textAlign: 'center' }}>
            {initialConfigNotice}
          </Typography>
        ) : null}

        {/* ── 3D VIEWER (sticky, outside scroll) ── */}
        <Box sx={{ px: 1.25, pb: 0.75, flexShrink: 0 }}>
          <Box
            sx={{
              position: 'relative',
              width: '100%',
              maxWidth: 540,
              mx: 'auto',
              aspectRatio: '1 / 0.72',
              minHeight: { xs: 220, sm: 270 },
              maxHeight: { xs: 280, sm: 340 },
              borderRadius: '14px',
              overflow: 'hidden',
              background: '#e9e9e9',
            }}
          >
            <RenderErrorBoundary fallback={<ViewerFallback charm={selectedSlotCharm} />}>
              <Scene3D
                slots={slots}
                selectedSlot={selectedSlot}
                cameraFocusSlot={cameraFocusSlot}
                bandModelUrl={bandModelUrl}
                onSlotClick={onSelectSlot}
                mobileOptimized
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
                  insetInline: 10,
                  bottom: 10,
                  zIndex: 2,
                  display: 'grid',
                  gridTemplateColumns: '1fr',
                  alignItems: 'center',
                  gap: 0.75,
                }}
              >
                <Stack
                  direction="row"
                  spacing={0.45}
                  sx={{
                    justifySelf: 'start',
                    alignItems: 'center',
                  }}
                >
                  <Button
                    size="small"
                    onClick={() => setIsResetPromptOpen(true)}
                    endIcon={<RestartAltRoundedIcon sx={{ fontSize: 15 }} />}
                    sx={{
                      ...MOBILE_ACTION_PILL_SX,
                    }}
                  >
                    Reset
                  </Button>
                  <IconButton
                    size="small"
                    onClick={onUndo}
                    disabled={!canUndo}
                    sx={{
                      width: 32,
                      height: 32,
                      color: '#4a4a4a',
                      bgcolor: 'rgba(255,255,255,0.92)',
                      border: '1px solid rgba(0,0,0,0.08)',
                      backdropFilter: 'blur(6px)',
                      WebkitBackdropFilter: 'blur(6px)',
                      '&:hover': { bgcolor: 'rgba(255,255,255,0.98)' },
                    }}
                  >
                    <UndoRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={onRedo}
                    disabled={!canRedo}
                    sx={{
                      width: 32,
                      height: 32,
                      color: '#4a4a4a',
                      bgcolor: 'rgba(255,255,255,0.92)',
                      border: '1px solid rgba(0,0,0,0.08)',
                      backdropFilter: 'blur(6px)',
                      WebkitBackdropFilter: 'blur(6px)',
                      '&:hover': { bgcolor: 'rgba(255,255,255,0.98)' },
                    }}
                  >
                    <RedoRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Stack>

              </Stack>
            ) : null}
          </Box>
        </Box>

        {/* ── SCROLLABLE BODY ── */}
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            pb: 'calc(76px + env(safe-area-inset-bottom))',
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {/* ── YOUR SELECTION (collapsible) ── */}
          <Box sx={{ px: 1.5, pt: 0.85, pb: 0.8 }}>
            {showBandCard ? (
              <Paper
                elevation={0}
                sx={{
                  borderRadius: '14px',
                  bgcolor: '#ffffff',
                  border: '1px solid #e9e9e9',
                  p: 1.2,
                  mb: 0.9,
                }}
              >
                {bandSummary ? (
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.68rem', color: '#2c2c2c', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                    {bandSummary}
                  </Typography>
                ) : null}
                {bandUploadFeedback || bandUsageNotice ? (
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: bandUploadFeedbackIsError ? '#8f2d2d' : '#6b7280', mt: bandSummary ? 0.4 : 0, lineHeight: 1.5 }}>
                    {bandUploadFeedback ?? bandUsageNotice}
                  </Typography>
                ) : null}
                {isBandUploadEnabled ? (
                  <Stack direction="row" spacing={0.7} sx={{ mt: 0.9 }}>
                    <Button
                      size="small"
                      onClick={onChooseBandFile}
                      disabled={isBandUploadPending || !onChooseBandFile}
                      startIcon={<UploadFileRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{
                        ...MOBILE_ACTION_PILL_SX,
                        minHeight: 30,
                        px: 1.05,
                      }}
                    >
                      {isBandUploadPending ? 'Checking...' : 'Upload band'}
                    </Button>
                    <Button
                      size="small"
                      onClick={onResetBand}
                      disabled={!onResetBand || !isUsingCustomBand}
                      sx={{
                        ...MOBILE_ACTION_PILL_SX,
                        minHeight: 30,
                        px: 1.05,
                      }}
                    >
                      Use original
                    </Button>
                  </Stack>
                ) : null}
              </Paper>
            ) : null}

            <Paper
              elevation={0}
              sx={{
                borderRadius: '14px',
                bgcolor: '#ffffff',
                border: '1px solid #e9e9e9',
                overflow: 'hidden',
              }}
            >
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                onClick={() => setSlotsExpanded((prev) => !prev)}
                sx={{
                  px: 1.5,
                  py: 1.2,
                  cursor: 'pointer',
                  userSelect: 'none',
                  '&:active': { bgcolor: '#fafafa' },
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.8rem', fontWeight: 600, color: '#2c2c2c', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                    Your Selection
                  </Typography>
                  <Box sx={{ px: 0.7, py: 0.2, borderRadius: '999px', bgcolor: '#eee' }}>
                    <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.65rem', color: '#555' }}>
                      {selectedCount}/6
                    </Typography>
                  </Box>
                </Stack>
                {slotsExpanded
                  ? <ExpandLessRoundedIcon sx={{ fontSize: 22, color: '#888' }} />
                  : <ExpandMoreRoundedIcon sx={{ fontSize: 22, color: '#888' }} />}
              </Stack>

              <Collapse in={slotsExpanded} timeout={250}>
                <Box sx={{ px: 1.5, pb: 1.5 }}>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
                      gap: 0.55,
                      width: '100%',
                    }}
                  >
                    {slots.map((slot) => (
                      <Box
                        key={slot.position}
                        onClick={() => onSelectSlot(slot.position)}
                        sx={{
                          width: '100%',
                          minWidth: 0,
                          aspectRatio: '1 / 1',
                          borderRadius: '10px',
                          border: slot.position === selectedSlot ? '2px solid #2f2f2f' : '1.5px solid #d8d8d8',
                          bgcolor: slot.charm ? '#ffffff' : '#f5f5f5',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          overflow: 'hidden',
                          position: 'relative',
                          flexShrink: 0,
                          transition: 'border-color 0.15s ease',
                        }}
                      >
                        {slot.charm ? (
                          <>
                            <Box
                              component="img"
                              src={slot.charm.thumbnail_url}
                              alt={slot.charm.name}
                              onError={(event) => applyImageFallback(event.currentTarget)}
                              sx={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.72)' }}
                            />
                            <IconButton
                              size="small"
                              onClick={(event) => {
                                event.stopPropagation();
                                onRemoveSlot(slot.position);
                              }}
                              sx={{
                                position: 'absolute',
                                top: 1,
                                right: 1,
                                width: 16,
                                height: 16,
                                bgcolor: 'rgba(0,0,0,0.6)',
                                color: '#fff',
                                '&:hover': { bgcolor: 'rgba(0,0,0,0.8)' },
                              }}
                            >
                              <ClearRoundedIcon sx={{ fontSize: 10 }} />
                            </IconButton>
                          </>
                        ) : (
                          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#8a8a8a' }}>
                            {slot.position + 1}
                          </Typography>
                        )}
                      </Box>
                    ))}
                  </Box>
                </Box>
              </Collapse>
            </Paper>
          </Box>

          {/* ── CHARM CATALOG ── */}
          <Box sx={{ px: 1.5, pb: 1 }}>
            <Paper
              elevation={0}
              sx={{
                borderRadius: '14px',
                bgcolor: '#ffffff',
                border: '1px solid #e9e9e9',
                overflow: 'hidden',
              }}
            >
              <Stack
                direction="row"
                alignItems="center"
                sx={{ px: 1.5, py: 1.2 }}
              >
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.8rem', fontWeight: 600, color: '#2c2c2c', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                  Charms
                </Typography>
              </Stack>

              <Box sx={{ px: 1.5, pb: 1.5 }}>
                  {/* Search bar */}
                  <Paper
                    elevation={0}
                    sx={{
                      px: 1.2,
                      py: 0.6,
                      mb: 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.8,
                      borderRadius: '10px',
                      bgcolor: '#f6f6f6',
                      border: '1px solid #e4e4e4',
                    }}
                  >
                    <SearchRoundedIcon sx={{ fontSize: 20, color: '#7d7267' }} />
                    <InputBase
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      placeholder="Search charms"
                      inputProps={{ 'aria-label': 'Search charms' }}
                      sx={{
                        flex: 1,
                        fontFamily: '"SpaceMono", monospace',
                        fontSize: '0.8rem',
                        color: '#2c2c2c',
                      }}
                    />
                    {searchTerm && (
                      <IconButton size="small" onClick={() => setSearchTerm('')} sx={{ width: 28, height: 28 }}>
                        <ClearRoundedIcon sx={{ fontSize: 16, color: '#999' }} />
                      </IconButton>
                    )}
                  </Paper>

                  {/* Category pills */}
                  <Stack
                    direction="row"
                    spacing={0.6}
                    sx={{
                      overflowX: 'auto',
                      pb: 0.5,
                      mb: 1,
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
                            minHeight: 32,
                            px: 1.4,
                            borderRadius: '999px',
                            color: active ? '#ffffff' : '#555555',
                            bgcolor: active ? '#2f2f2f' : '#f3f3f3',
                            border: `1px solid ${active ? '#2f2f2f' : '#dedede'}`,
                          }}
                        >
                          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                            {label}
                          </Typography>
                        </Button>
                      );
                    })}
                  </Stack>

                  {/* Charm grid */}
                  {loading && charms.length === 0 ? (
                    <Box sx={{ py: 4, textAlign: 'center' }}>
                      <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.85rem', color: '#7d7267' }}>
                        Loading charms...
                      </Typography>
                    </Box>
                  ) : filteredCharms.length === 0 ? (
                    <Box sx={{ py: 4, textAlign: 'center' }}>
                      <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.8rem', color: '#7d7267', lineHeight: 1.7 }}>
                        No charms match this filter.
                      </Typography>
                    </Box>
                  ) : (
                    <Box
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: { xs: 0.9, sm: 0.78 },
                        alignItems: 'start',
                      }}
                    >
                      {filteredCharms.map((charm, index) => (
                        <motion.div
                          key={charm.id}
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ ...MOBILE_SPRING, delay: Math.min(index * 0.02, 0.18) }}
                        >
                          <MobileCharmTile
                            charm={charm}
                            onAdd={onAssignCharm}
                            currencyCode={currencyCode}
                            imageZoomScale={imageZoomScale}
                          />
                        </motion.div>
                      ))}
                    </Box>
                  )}
                </Box>
            </Paper>
          </Box>
        </Box>
      </Box>

      {/* ── FIXED BOTTOM BAR ── */}
      <Paper
        elevation={0}
        sx={{
          position: 'fixed',
          left: 12,
          right: 12,
          bottom: 'calc(8px + env(safe-area-inset-bottom))',
          zIndex: 1200,
          px: 1.5,
          py: 1,
          borderRadius: '14px',
          bgcolor: '#2b2b2b',
          color: '#f5f5f5',
          border: '1px solid #3a3a3a',
          boxShadow: '0 10px 18px rgba(0, 0, 0, 0.2)',
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" spacing={1} alignItems="baseline">
              {hasDiscount ? (
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.88rem', color: '#9e9e9e', textDecoration: 'line-through' }}>
                  {formatMoney(displaySubtotal, currencyCode)}
                </Typography>
              ) : null}
              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.05rem' }}>
                {formatMoney(displayTotal, currencyCode)}
              </Typography>
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.65rem', color: '#bcbcbc' }}>
                {selectedCount === 0 ? 'No charms' : `${selectedCount} charm${selectedCount === 1 ? '' : 's'}`}
              </Typography>
            </Stack>
            {hasDiscount && discountSavings ? (
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  mt: 0.35,
                  px: 0.65,
                  py: 0.15,
                  borderRadius: '4px',
                  bgcolor: 'rgba(76,175,80,0.15)',
                  border: '1px solid rgba(76,175,80,0.28)',
                }}
              >
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#81c784', letterSpacing: 0.3, lineHeight: 1.4 }}>
                  {'Save '}{formatMoney(Number(discountSavings), currencyCode, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}{discountLabels.length > 0 ? ` · ${discountLabels[0]}` : ''}
                </Typography>
              </Box>
            ) : null}
            {cartError ? (
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.65rem', color: '#ffb4a7', mt: 0.3 }}>
                {cartError}
              </Typography>
            ) : discountStatusNotice ? (
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#ffd08a', mt: 0.3, lineHeight: 1.45 }}>
                {discountStatusNotice}
              </Typography>
            ) : null}
          </Box>

            <Button
              onClick={onAddAllToCart}
              disabled={selectedCount === 0 || isSubmittingCart}
              sx={{
                minWidth: 120,
                minHeight: 42,
                px: 2,
                borderRadius: '10px',
                bgcolor: '#efefef',
                color: '#1f1f1f',
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.75rem',
                fontWeight: 600,
                '&:hover': { bgcolor: '#ffffff' },
                '&.Mui-disabled': {
                  bgcolor: 'rgba(255,255,255,0.16)',
                  color: 'rgba(255,255,255,0.38)',
                },
              }}
            >
              {selectedCount === 0
                ? 'Select charms'
                : isSubmittingCart
                  ? 'Adding...'
                  : 'Add to cart'}
            </Button>
        </Stack>
      </Paper>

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
              transition={{ ...MOBILE_SPRING, duration: 0.22 }}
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
                        onReset();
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
