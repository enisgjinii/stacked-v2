import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  IconButton,
  InputBase,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import AutorenewRoundedIcon from '@mui/icons-material/AutorenewRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import CloseFullscreenRoundedIcon from '@mui/icons-material/CloseFullscreenRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import { AnimatePresence, motion } from 'framer-motion';
import type { Charm, SlotCharm } from '../types/database';
import { hasCharmThumbnail, IMAGE_PLACEHOLDER_SRC } from '../lib/charmCatalog';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { Scene3D } from './Scene3D';

const MOBILE_SPRING = { type: 'spring', stiffness: 280, damping: 30, mass: 0.9 } as const;

interface MobileMaterialConfiguratorProps {
  slots: SlotCharm[];
  selectedSlot: number;
  selectedSlotCharm: Charm | null;
  selectedCount: number;
  total: number;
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
  viewerAutoRotate: boolean;
  viewerRotateDirection: 1 | -1;
  viewerResetVersion: number;
  viewerZoomInVersion: number;
  viewerZoomOutVersion: number;
  viewerFrontVersion: number;
  viewerBackVersion: number;
  onSelectSlot: (position: number) => void;
  onAssignCharm: (charm: Charm) => void;
  onRemoveSlot: (position: number) => void;
  onShare: () => void;
  onReset: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleAutoRotate: () => void;
  onToggleRotateDirection: () => void;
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
  selectedSlot: number;
  onAdd: (charm: Charm) => void;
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
        p: 3,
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
            fontSize: '0.78rem',
            color: '#6d6358',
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

function MobileCharmTile({ charm, selectedSlot, onAdd }: MobileCharmTileProps) {
  const [imageErrored, setImageErrored] = useState(false);
  const showThumbnail = hasCharmThumbnail(charm.thumbnail_url) && !imageErrored;

  return (
    <motion.div layout transition={MOBILE_SPRING}>
      <Paper
        elevation={0}
        sx={{
          borderRadius: '6px',
          overflow: 'hidden',
          bgcolor: '#ffffff',
          border: '1px solid #ececec',
          boxShadow: 'none',
        }}
      >
        <Box sx={{ p: 1.2 }}>
          <Box
            sx={{
              position: 'relative',
              borderRadius: '6px',
              overflow: 'hidden',
              aspectRatio: '4 / 5',
              bgcolor: '#f6f6f6',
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
                  transition: 'transform .25s ease',
                  '.MuiPaper-root:hover &': {
                    transform: 'scale(1.02)',
                  },
                }}
              />
            ) : (
              <Stack
                alignItems="center"
                justifyContent="center"
                sx={{
                  width: '100%',
                  height: '100%',
                  px: 2,
                  color: '#7b7b7b',
                  textAlign: 'center',
                }}
              >
                <Box
                  sx={{
                    width: 42,
                    height: 42,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    bgcolor: 'rgba(255,255,255,0.85)',
                    border: '1px solid #d9d9d9',
                    mb: 1,
                  }}
                >
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '1rem' }}>
                    {charm.name.charAt(0).toUpperCase()}
                  </Typography>
                </Box>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', textTransform: 'uppercase', letterSpacing: 1 }}>
                  No image yet
                </Typography>
              </Stack>
            )}

            <Box
              sx={{
                position: 'absolute',
                left: 10,
                top: 10,
                px: 1.1,
                py: 0.45,
                borderRadius: '999px',
                bgcolor: 'rgba(255,255,255,0.92)',
                border: '1px solid #e2e2e2',
              }}
            >
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.5rem', letterSpacing: 0.8, textTransform: 'uppercase' }}>
                Slot {selectedSlot + 1}
              </Typography>
            </Box>
          </Box>

          <Stack direction="row" alignItems="baseline" justifyContent="space-between" spacing={1} sx={{ pt: 1.05, pb: 0.2 }}>
            <Typography
              sx={{
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.72rem',
                color: '#333333',
                lineHeight: 1.4,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {charm.name}
            </Typography>
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#333333', flexShrink: 0 }}>
              €{charm.price.toFixed(0)}
            </Typography>
          </Stack>

          <Button
            fullWidth
            variant="contained"
            onClick={() => onAdd(charm)}
            sx={{
              mt: 0.6,
              minHeight: 38,
              borderRadius: '6px',
              bgcolor: '#2b2b2b',
              color: '#ffffff',
              fontFamily: '"SpaceMono", monospace',
              fontSize: '0.66rem',
              letterSpacing: 0.4,
              textTransform: 'uppercase',
              '&:hover': { bgcolor: '#111111' },
            }}
          >
            Add
          </Button>
        </Box>
      </Paper>
    </motion.div>
  );
}

export function MobileMaterialConfigurator({
  slots,
  selectedSlot,
  selectedSlotCharm,
  selectedCount,
  total,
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
  viewerAutoRotate,
  viewerRotateDirection,
  viewerResetVersion,
  viewerZoomInVersion,
  viewerZoomOutVersion,
  viewerFrontVersion,
  viewerBackVersion,
  onSelectSlot,
  onAssignCharm,
  onRemoveSlot,
  onShare,
  onReset,
  onUndo,
  onRedo,
  onToggleAutoRotate,
  onToggleFullView,
  onAddAllToCart,
}: MobileMaterialConfiguratorProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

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

  return (
    <>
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
              background: 'linear-gradient(180deg, #f4ebdf 0%, #f8f5ee 100%)',
              padding: '18px 16px calc(20px + env(safe-area-inset-bottom))',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.2rem', color: '#1f1915' }}>
                  Full viewer
                </Typography>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#74695d' }}>
                  Slot {selectedSlot + 1} active
                </Typography>
              </Box>
              <Button
                onClick={onToggleFullView}
                endIcon={<CloseFullscreenRoundedIcon sx={{ fontSize: 16 }} />}
                sx={{ color: '#1f1915' }}
              >
                Close
              </Button>
            </Stack>

            <Paper
              elevation={0}
              sx={{
                flex: 1,
                minHeight: 0,
                borderRadius: '28px',
                overflow: 'hidden',
                bgcolor: 'rgba(255,255,255,0.82)',
                border: '1px solid rgba(29,24,20,0.08)',
              }}
            >
              <RenderErrorBoundary fallback={<ViewerFallback charm={selectedSlotCharm} />}>
                <Scene3D
                  slots={slots}
                  selectedSlot={selectedSlot}
                  onSlotClick={onSelectSlot}
                  mobileOptimized
                  autoRotate={viewerAutoRotate}
                  autoRotateDirection={viewerRotateDirection}
                  resetViewVersion={viewerResetVersion}
                  zoomInVersion={viewerZoomInVersion}
                  zoomOutVersion={viewerZoomOutVersion}
                  frontViewVersion={viewerFrontVersion}
                  backViewVersion={viewerBackVersion}
                />
              </RenderErrorBoundary>
            </Paper>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <Box
        sx={{
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          background: 'linear-gradient(180deg, #f6ecdf 0%, #f8f5ef 22%, #ffffff 54%, #f2eee9 100%)',
        }}
      >
        {/* ── TOP HALF: Viewer + Slot Rail ── */}
        <Box sx={{ flex: '0 0 50%', display: 'flex', flexDirection: 'column', overflow: 'hidden', px: 1.5, pt: 1 }}>

          {/* Compact header */}
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5, flexShrink: 0 }}>
            <Stack direction="row" alignItems="center" spacing={0.8}>
              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1rem', letterSpacing: 0.4, color: '#1f1915' }}>
                STACKED
              </Typography>
              <Box
                sx={{
                  px: 0.8,
                  py: 0.25,
                  borderRadius: '999px',
                  bgcolor: 'rgba(31,25,21,0.08)',
                }}
              >
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.52rem', textTransform: 'uppercase', letterSpacing: 0.9, color: '#1f1915' }}>
                  {selectedCount}/6
                </Typography>
              </Box>
            </Stack>
            <Stack direction="row" spacing={0.4}>
              <IconButton
                size="small"
                onClick={onShare}
                sx={{ width: 32, height: 32, color: shareFeedbackIsError ? '#b42318' : '#1f1915' }}
              >
                <ShareRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
              <IconButton size="small" onClick={onReset} sx={{ width: 32, height: 32, color: '#1f1915' }}>
                <ClearRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
              <IconButton size="small" onClick={onToggleFullView} sx={{ width: 32, height: 32, color: '#1f1915' }}>
                <OpenInFullRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Stack>
          </Stack>

          {shareFeedback ? (
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.56rem', color: shareFeedbackIsError ? '#b42318' : '#166534', mb: 0.3, textAlign: 'center' }}>
              {shareFeedback}
            </Typography>
          ) : null}

          {initialConfigNotice ? (
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.56rem', color: '#9d2d20', mb: 0.3, textAlign: 'center' }}>
              {initialConfigNotice}
            </Typography>
          ) : null}

          {/* 3D Viewer */}
          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              borderRadius: '20px',
              overflow: 'hidden',
              background: 'linear-gradient(180deg, #fbf4ea 0%, #efe3d4 100%)',
            }}
          >
            <RenderErrorBoundary fallback={<ViewerFallback charm={selectedSlotCharm} />}>
              <Scene3D
                slots={slots}
                selectedSlot={selectedSlot}
                onSlotClick={onSelectSlot}
                mobileOptimized
                autoRotate={viewerAutoRotate}
                autoRotateDirection={viewerRotateDirection}
                resetViewVersion={viewerResetVersion}
                zoomInVersion={viewerZoomInVersion}
                zoomOutVersion={viewerZoomOutVersion}
                frontViewVersion={viewerFrontVersion}
                backViewVersion={viewerBackVersion}
              />
            </RenderErrorBoundary>
          </Box>

          {/* Compact slot rail + mini tools */}
          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mt: 0.5, mb: 0.3, flexShrink: 0 }}>
            <Stack
              direction="row"
              spacing={0.4}
              sx={{
                flex: 1,
                overflowX: 'auto',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
              }}
            >
              {slots.map((slot) => (
                <Box
                  key={slot.position}
                  onClick={() => onSelectSlot(slot.position)}
                  sx={{
                    width: 44,
                    height: 38,
                    minWidth: 44,
                    borderRadius: '10px',
                    border: slot.position === selectedSlot ? '2px solid #1f1915' : '1.5px solid rgba(29,24,20,0.12)',
                    bgcolor: slot.charm ? '#fff' : '#f5f0ea',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    position: 'relative',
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
                          onRemoveSlot(slot.position);
                        }}
                        sx={{
                          position: 'absolute',
                          top: 1,
                          right: 1,
                          width: 14,
                          height: 14,
                          bgcolor: 'rgba(0,0,0,0.6)',
                          color: '#fff',
                          '&:hover': { bgcolor: 'rgba(0,0,0,0.8)' },
                        }}
                      >
                        <ClearRoundedIcon sx={{ fontSize: 9 }} />
                      </IconButton>
                    </>
                  ) : (
                    <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.5rem', color: '#b5a898' }}>
                      {slot.position + 1}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
            <Stack direction="row" spacing={0.2} sx={{ flexShrink: 0 }}>
              <IconButton size="small" onClick={onUndo} disabled={!canUndo} sx={{ width: 28, height: 28, color: '#666' }}>
                <UndoRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
              <IconButton size="small" onClick={onRedo} disabled={!canRedo} sx={{ width: 28, height: 28, color: '#666' }}>
                <RedoRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
              <IconButton
                size="small"
                onClick={onToggleAutoRotate}
                sx={{ width: 28, height: 28, color: viewerAutoRotate ? '#1b6f63' : '#666' }}
              >
                <AutorenewRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </Stack>
          </Stack>
        </Box>

        {/* ── BOTTOM HALF: Charm Catalog ── */}
        <Box sx={{ flex: '1 1 50%', display: 'flex', flexDirection: 'column', overflow: 'hidden', px: 1.5 }}>

          {/* Search + category filter */}
          <Paper
            elevation={0}
            sx={{
              px: 1,
              py: 0.4,
              mb: 0.5,
              display: 'flex',
              alignItems: 'center',
              gap: 0.6,
              borderRadius: '14px',
              bgcolor: '#ffffff',
              border: '1px solid rgba(29,24,20,0.07)',
              flexShrink: 0,
            }}
          >
            <SearchRoundedIcon sx={{ fontSize: 16, color: '#7d7267' }} />
            <InputBase
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search charms"
              inputProps={{ 'aria-label': 'Search charms' }}
              sx={{
                flex: 1,
                fontFamily: '"SpaceMono", monospace',
                fontSize: '0.68rem',
                color: '#1f1915',
              }}
            />
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.5rem', color: '#7d7267', flexShrink: 0 }}>
              {filteredCharms.length}
            </Typography>
          </Paper>

          <Stack
            direction="row"
            spacing={0.5}
            sx={{
              overflowX: 'auto',
              pb: 0.4,
              mb: 0.3,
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
                    minHeight: 28,
                    px: 1.1,
                    borderRadius: '999px',
                    color: active ? '#fffaf4' : '#4e4338',
                    bgcolor: active ? '#1f1915' : 'rgba(255,255,255,0.78)',
                    border: `1px solid ${active ? '#1f1915' : 'rgba(29,24,20,0.07)'}`,
                  }}
                >
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.52rem', textTransform: 'uppercase', letterSpacing: 0.7 }}>
                    {label}
                  </Typography>
                </Button>
              );
            })}
          </Stack>

          {/* Scrollable charm grid */}
          <Box
            sx={{
              flex: 1,
              overflowY: 'auto',
              overflowX: 'hidden',
              minHeight: 0,
              pb: 'calc(80px + env(safe-area-inset-bottom))',
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' },
            }}
          >
            {loading && charms.length === 0 ? (
              <Box sx={{ py: 5, textAlign: 'center' }}>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#7d7267' }}>
                  Loading charms...
                </Typography>
              </Box>
            ) : filteredCharms.length === 0 ? (
              <Box sx={{ py: 5, textAlign: 'center' }}>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.72rem', color: '#7d7267', lineHeight: 1.7 }}>
                  No charms match this filter.
                </Typography>
              </Box>
            ) : (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 0.8,
                }}
              >
                {filteredCharms.map((charm, index) => (
                  <motion.div
                    key={charm.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...MOBILE_SPRING, delay: Math.min(index * 0.02, 0.18) }}
                  >
                    <MobileCharmTile charm={charm} selectedSlot={selectedSlot} onAdd={onAssignCharm} />
                  </motion.div>
                ))}
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      <Paper
        elevation={0}
        sx={{
          position: 'fixed',
          left: 12,
          right: 12,
          bottom: 'calc(8px + env(safe-area-inset-bottom))',
          zIndex: 1200,
          p: 0.8,
          borderRadius: '20px',
          bgcolor: 'rgba(31,25,21,0.92)',
          color: '#fff8f1',
          border: '1px solid rgba(255,255,255,0.08)',
          boxShadow: '0 26px 34px rgba(22, 13, 7, 0.3)',
          backdropFilter: 'blur(16px)',
        }}
      >
        <Stack direction="row" spacing={0.8} alignItems="center">
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1rem' }}>
                EUR {total.toFixed(2)}
              </Typography>
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.5rem', color: 'rgba(255,248,241,0.72)' }}>
                {selectedCount === 0 ? 'No charms' : `${selectedCount} charm${selectedCount === 1 ? '' : 's'}`}
              </Typography>
            </Stack>
            {cartError ? (
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.56rem', color: '#ffb4a7', mt: 0.55 }}>
                {cartError}
              </Typography>
            ) : null}
          </Box>

          <Button
            onClick={onAddAllToCart}
            disabled={selectedCount === 0 || isSubmittingCart}
            sx={{
              minWidth: 120,
              minHeight: 44,
              px: 1.5,
              borderRadius: '14px',
              bgcolor: '#fff7ef',
              color: '#1f1915',
              '&:hover': { bgcolor: '#ffffff' },
              '&.Mui-disabled': {
                bgcolor: 'rgba(255,255,255,0.14)',
                color: 'rgba(255,248,241,0.42)',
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
    </>
  );
}
