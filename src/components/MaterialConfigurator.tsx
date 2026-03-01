import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CssBaseline,
  Grid,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import CloseFullscreenRoundedIcon from '@mui/icons-material/CloseFullscreenRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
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
const SPRING = { type: 'spring', stiffness: 240, damping: 32, mass: 0.8 } as const;

export function MaterialConfigurator() {
  const { charms } = useCharms();
  const { addToCart } = useCart();

  const [slots, setSlots] = useState<SlotCharm[]>(
    Array.from({ length: SLOT_COUNT }, (_, i) => ({ position: i, charm: null }))
  );
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [search, setSearch] = useState('');
  const [styleTag, setStyleTag] = useState<'all' | 'best' | 'new' | 'zodiac' | 'evil' | 'conn'>('all');
  const [isFullView, setIsFullView] = useState(false);
  const isMobile = useMediaQuery('(max-width:899px)');

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsFullView(false); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const selectedCount = useMemo(() => slots.filter(s => s.charm !== null).length, [slots]);
  const total = useMemo(() => slots.reduce((sum, s) => sum + (s.charm?.price || 0), 0), [slots]);

  const filteredCharms = useMemo(() => charms.filter(charm => {
    const matchesSearch = charm.name.toLowerCase().includes(search.toLowerCase()) ||
      charm.description.toLowerCase().includes(search.toLowerCase());
    const matchesStyle = styleTag === 'all' ||
      (styleTag === 'best' && charm.price >= 24) ||
      (styleTag === 'new' && charm.name.toLowerCase().includes('wave')) ||
      (styleTag === 'zodiac' && charm.category.toLowerCase().includes('celestial'));
    return matchesSearch && matchesStyle;
  }), [charms, search, styleTag]);

  const assignCharmToSlot = (charm: Charm) => {
    setSlots(prev => prev.map(s => s.position === selectedSlot ? { ...s, charm } : s));
    const next = slots.find(s => s.charm === null && s.position !== selectedSlot);
    if (next) setSelectedSlot(next.position);
  };

  const removeFromSlot = (position: number) => {
    setSlots(prev => prev.map(s => s.position === position ? { ...s, charm: null } : s));
  };

  const resetAll = () => {
    setSlots(Array.from({ length: SLOT_COUNT }, (_, i) => ({ position: i, charm: null })));
    setSelectedSlot(0);
  };

  const addAllToCart = () => slots.forEach(s => { if (s.charm) addToCart(s.charm); });

  return (
    <>
      <CssBaseline />
      {/* ── Mobile full-view overlay ── */}
      <AnimatePresence>
        {isFullView && isMobile && (
          <motion.div
            key="mobile-fullview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            style={{
              position: 'fixed', inset: 0, zIndex: 1300,
              background: '#f2f2f2',
              display: 'flex', flexDirection: 'column',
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
                <Scene3D slots={slots} selectedSlot={selectedSlot} onSlotClick={setSelectedSlot} />
              </RenderErrorBoundary>
            </Box>
          </motion.div>
        )}
      </AnimatePresence>

      <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#f2f2f2', minHeight: '100vh' }}>
        <Paper
          elevation={0}
          sx={{
            borderRadius: '12px',
            overflow: 'hidden',
            bgcolor: '#ffffff',
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: isFullView ? '1fr' : '44% 56%' },
            minHeight: { xs: 'auto', md: '96vh' },
            transition: 'grid-template-columns 0.4s ease',
          }}
        >

          {/* ── LEFT: 3D + controls ── */}
          <Box sx={{ display: 'flex', flexDirection: 'column', p: { xs: 1.5, sm: 2, lg: 2.5 }, bgcolor: '#ffffff' }}>

            {/* Header row */}
            <Stack direction="row" alignItems="center" sx={{ mb: 1.5 }}>
              <Typography sx=
                {{
                  fontFamily: '"Title", sans-serif',
                  fontWeight: 700,
                  fontSize: '1.05rem',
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
                onClick={resetAll}
                sx={{
                  borderRadius: '4px',
                  fontSize: '0.72rem',
                  px: 1.2,
                  py: 0.35,
                  minHeight: 0,
                  borderColor: '#cccccc',
                  color: '#333333',
                  fontFamily: '"SpaceMono", monospace',
                  '&:hover': { borderColor: '#999', bgcolor: 'transparent' },
                }}
              >
                Reset ↺
              </Button>
            </Stack>

            <Typography
              sx={{
                fontFamily: '"Title", sans-serif',
                fontWeight: 400,
                fontSize: '1.1rem',
                color: '#333333',
                mb: 1.8,
                lineHeight: 1.3,
              }}
            >
              Add up to 6 charms &amp; pendants
            </Typography>

            {/* 3D viewer */}
            <motion.div
              layout
              transition={SPRING}
              style={{ borderRadius: 16, overflow: 'hidden', flex: (!isMobile && isFullView) ? 1 : undefined }}
            >
              <Box
                sx={{
                  height: {
                    xs: 260,
                    sm: 320,
                    md: isFullView ? 'calc(96vh - 180px)' : 400,
                  },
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
                  <Scene3D slots={slots} selectedSlot={selectedSlot} onSlotClick={setSelectedSlot} />
                </RenderErrorBoundary>
              </Box>
            </motion.div>

            {/* Undo / Redo / Full view */}
            <Stack direction="row" alignItems="center" sx={{ mt: 1.2, mb: 1.8 }}>
              <Button size="small" variant="text" startIcon={<UndoRoundedIcon sx={{ fontSize: 13 }} />}
                sx={{ color: '#666', fontSize: '0.72rem', px: 0.6, fontFamily: '"SpaceMono", monospace' }}>
                Undo
              </Button>
              <Button size="small" variant="text" startIcon={<RedoRoundedIcon sx={{ fontSize: 13 }} />}
                sx={{ color: '#666', fontSize: '0.72rem', px: 0.6, fontFamily: '"SpaceMono", monospace' }}>
                Redo
              </Button>
              <Box sx={{ flex: 1 }} />
              <Button
                size="small"
                variant="text"
                endIcon={isFullView
                  ? <CloseFullscreenRoundedIcon sx={{ fontSize: 13 }} />
                  : <OpenInFullRoundedIcon sx={{ fontSize: 13 }} />}
                onClick={() => setIsFullView(v => !v)}
                sx={{ color: '#333', fontSize: '0.72rem', px: 0.6, fontFamily: '"SpaceMono", monospace' }}
              >
                {isFullView ? 'Exit full view' : 'Full view'}
              </Button>
            </Stack>

            {/* Your Selection */}
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.65rem', fontWeight: 400, color: '#999999', letterSpacing: 1.2, textTransform: 'uppercase', mb: 0.8, display: 'block' }}>
              Your Selection
            </Typography>
            <Stack direction="row" spacing={0.8} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 0.8 }}>
              {slots.map(slot => (
                <Box
                  key={slot.position}
                  onClick={() => setSelectedSlot(slot.position)}
                  sx={{
                    width: 52,
                    height: 48,
                    borderRadius: '4px',
                    border: slot.position === selectedSlot
                      ? '2px solid #333333'
                      : '2px solid transparent',
                    bgcolor: slot.charm ? '#fff' : '#f0f0f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    position: 'relative',
                    transition: 'border-color 0.15s',
                  }}
                >
                  {slot.charm ? (
                    <>
                      <Box
                        component="img"
                        src={slot.charm.thumbnail_url}
                        alt={slot.charm.name}
                        onError={(event) => {
                          const img = event.currentTarget;
                          img.onerror = null;
                          img.src = IMAGE_FALLBACK_SRC;
                        }}
                        sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <IconButton
                        size="small"
                        onClick={e => { e.stopPropagation(); removeFromSlot(slot.position); }}
                        sx={{
                          position: 'absolute', top: 2, right: 2,
                          width: 16, height: 16,
                          bgcolor: '#333333', color: '#fff',
                          '&:hover': { bgcolor: '#000' },
                          zIndex: 2,
                        }}
                      >
                        <ClearRoundedIcon sx={{ fontSize: 10 }} />
                      </IconButton>
                    </>
                  ) : (
                    <Typography sx={{ fontFamily: '"SpaceMono", monospace', color: slot.position === selectedSlot ? '#333333' : '#cccccc', fontWeight: 400, fontSize: '0.68rem' }}>
                      {slot.position + 1}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>

            {/* Price + CTA */}
            <Box
              sx={{
                mt: { xs: 0, md: 'auto' },
                position: { xs: 'sticky', md: 'static' },
                bottom: { xs: 0, md: 'unset' },
                bgcolor: { xs: '#ffffff', md: 'transparent' },
                pt: { xs: 1.5, md: 0 },
                pb: { xs: 0.5, md: 0 },
                zIndex: { xs: 10, md: 'auto' },
              }}
            >
              <motion.div key={total} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontWeight: 400, color: '#333333', mb: 1, fontSize: '1.45rem', letterSpacing: -0.5 }}>
                  €{total.toFixed(2)}
                </Typography>
              </motion.div>
              <Button
                fullWidth
                variant="contained"
                disabled={selectedCount === 0}
                onClick={addAllToCart}
                sx={{
                  bgcolor: '#333333',
                  color: '#ffffff',
                  '&:hover': { bgcolor: '#111111' },
                  '&.Mui-disabled': { bgcolor: '#eeeeee', color: '#aaaaaa' },
                  borderRadius: '4px',
                  py: 1.3,
                  fontFamily: '"SpaceMono", monospace',
                  fontWeight: 400,
                  fontSize: '0.78rem',
                  letterSpacing: 0,
                  boxShadow: 'none',
                  '&:hover:not(:disabled)': { boxShadow: 'none' },
                }}
              >
                {selectedCount === 0
                  ? 'Add at least one product'
                  : `Add ${selectedCount} item${selectedCount > 1 ? 's' : ''} to cart  ·  €${total.toFixed(0)}`}
              </Button>
            </Box>
          </Box>

          {/* ── RIGHT: Catalog ── */}
          <AnimatePresence>
            {!isFullView && (
              <motion.div
                key="catalog"
                initial={isMobile ? { opacity: 0, y: 20 } : { opacity: 0, x: 40 }}
                animate={isMobile ? { opacity: 1, y: 0 } : { opacity: 1, x: 0 }}
                exit={isMobile ? { opacity: 0, y: 16 } : { opacity: 0, x: 48, filter: 'blur(6px)' }}
                transition={SPRING}
                style={{ display: 'flex', minHeight: 0 }}
              >
                <Box sx={{
                  bgcolor: '#f5f5f5',
                  p: { xs: 1.5, sm: 2 },
                  display: 'flex',
                  flexDirection: 'column',
                  minHeight: { xs: 'auto', md: 0 },
                  width: '100%',
                }}>

                  {/* Search */}
                  <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: 1.4, flexWrap: 'wrap', rowGap: 0.8 }}>
                    <Box sx={{ flex: 1 }} />
                    <TextField
                      value={search}
                      onChange={e => setSearch(e.target.value)}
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

                  {/* Style tags */}
                  <Stack direction="row" spacing={0.8} sx={{ mb: 1.6, flexWrap: 'wrap', rowGap: 0.8 }}>
                    {[
                      { label: 'All', value: 'all' },
                      { label: 'Best Sellers', value: 'best' },
                      { label: 'New Arrivals', value: 'new' },
                      { label: 'Zodiac', value: 'zodiac' },
                      { label: 'Evil Eye', value: 'evil' },
                      { label: 'Connoisseur', value: 'conn' },
                    ].map(({ label, value }) => {
                      const active = styleTag === value;
                      return (
                        <Chip
                          key={value}
                          label={label}
                          size="small"
                          onClick={() => setStyleTag(value as typeof styleTag)}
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

                  {/* Product grid */}
                  <Box sx={{ overflowY: { xs: 'visible', md: 'auto' }, overflowX: 'hidden', flex: { xs: 'none', md: 1 }, minHeight: 0 }}>
                    <Grid container spacing={1.2} sx={{ width: '100%', m: 0 }}>
                      {filteredCharms.map((charm, i) => (
                        <Grid key={charm.id} size={{ xs: 6, sm: 4, md: 6, lg: 4 }}>
                          <motion.div
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ ...SPRING, delay: i * 0.025 }}
                          >
                            <Card
                              sx={{
                                borderRadius: '6px',
                                position: 'relative',
                                bgcolor: '#ffffff',
                                boxShadow: 'none',
                                overflow: 'hidden',
                              }}
                            >
                              <CardContent sx={{ p: 1.2, pb: '10px !important' }}>
                                <Box sx={{ position: 'relative' }}>
                                  <Box
                                    sx={{
                                      width: '100%',
                                      height: { xs: 100, sm: 90 },
                                      display: 'block',
                                      bgcolor: '#f5f5f5',
                                      borderRadius: '4px',
                                      mb: 0.8,
                                      overflow: 'hidden',
                                    }}
                                  >
                                    {i < MAX_ACTIVE_3D_THUMBNAILS ? (
                                      <RenderErrorBoundary
                                        fallback={
                                          <Box
                                            component="img"
                                            src={charm.thumbnail_url}
                                            alt={charm.name}
                                            onError={(event) => {
                                              const img = event.currentTarget;
                                              img.onerror = null;
                                              img.src = IMAGE_FALLBACK_SRC;
                                            }}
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
                                        onError={(event) => {
                                          const img = event.currentTarget;
                                          img.onerror = null;
                                          img.src = IMAGE_FALLBACK_SRC;
                                        }}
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
                                    style={{ position: 'absolute', top: 6, right: 6, zIndex: 2 }}
                                    whileHover={{ scale: 1.18 }}
                                    whileTap={{ scale: 0.9 }}
                                  >
                                    <IconButton
                                      onClick={() => assignCharmToSlot(charm)}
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
                                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontWeight: 400, lineHeight: 1.3, fontSize: '0.7rem', color: '#333333', mb: 0.25 }}>
                                  {charm.name}
                                </Typography>
                                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontWeight: 400, fontSize: '0.75rem', color: '#333333' }}>
                                  €{charm.price.toFixed(0)}
                                </Typography>
                              </CardContent>
                            </Card>
                          </motion.div>
                        </Grid>
                      ))}
                    </Grid>
                  </Box>
                </Box>
              </motion.div>
            )}
          </AnimatePresence>

        </Paper>
      </Box>
    </>
  );
}
