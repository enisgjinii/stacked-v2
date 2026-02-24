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

const SLOT_COUNT = 6;
const SPRING = { type: 'spring', stiffness: 240, damping: 32, mass: 0.8 } as const;

export function MaterialConfigurator() {
  const { charms } = useCharms();
  const { addToCart } = useCart();

  const [slots, setSlots] = useState<SlotCharm[]>(
    Array.from({ length: SLOT_COUNT }, (_, i) => ({ position: i, charm: null }))
  );
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [search, setSearch] = useState('');
  const [metal, setMetal] = useState<'all' | 'gold' | 'silver'>('all');
  const [styleTag, setStyleTag] = useState<'all' | 'best' | 'new' | 'zodiac' | 'evil' | 'conn'>('all');
  const [isFullView, setIsFullView] = useState(false);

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
    const isGold = charm.category.toLowerCase().includes('energy') || charm.price > 24;
    const matchesMetal = metal === 'all' || (metal === 'gold' ? isGold : !isGold);
    const matchesStyle = styleTag === 'all' ||
      (styleTag === 'best' && charm.price >= 24) ||
      (styleTag === 'new' && charm.name.toLowerCase().includes('wave')) ||
      (styleTag === 'zodiac' && charm.category.toLowerCase().includes('celestial'));
    return matchesSearch && matchesMetal && matchesStyle;
  }), [charms, search, metal, styleTag]);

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
      <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#f2f2f2', minHeight: '100vh' }}>
        <Paper
          elevation={0}
          sx={{
            borderRadius: 4,
            overflow: 'hidden',
            bgcolor: '#ffffff',
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: isFullView ? '1fr' : '44% 56%' },
            minHeight: { xs: 'auto', lg: '96vh' },
            transition: 'grid-template-columns 0.4s ease',
          }}
        >

          {/* ── LEFT: 3D + controls ── */}
          <Box sx={{ display: 'flex', flexDirection: 'column', p: { xs: 1.5, sm: 2, lg: 2.5 }, bgcolor: '#ffffff' }}>

            {/* Header row */}
            <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
              <Typography variant="h6" sx={{ fontWeight: 800, letterSpacing: 0.6, fontSize: '1rem', flex: 1 }}>
                STACKED
              </Typography>
              <Button
                size="small"
                variant="outlined"
                onClick={resetAll}
                sx={{
                  borderRadius: 6,
                  fontSize: '0.72rem',
                  px: 1.4,
                  py: 0.4,
                  borderColor: '#ddd',
                  color: '#555',
                  '&:hover': { borderColor: '#bbb', bgcolor: 'transparent' },
                }}
              >
                Reset ↺
              </Button>
            </Stack>

            <Typography variant="body2" sx={{ fontWeight: 600, mb: 2, color: '#222', fontSize: '0.95rem' }}>
              Add up to 6 charms &amp; pendants
            </Typography>

            {/* 3D viewer */}
            <motion.div
              layout
              transition={SPRING}
              style={{ borderRadius: 16, overflow: 'hidden', flex: isFullView ? 1 : undefined }}
            >
              <Box
                sx={{
                  height: {
                    xs: isFullView ? 'calc(100vh - 200px)' : 280,
                    sm: isFullView ? 'calc(100vh - 200px)' : 360,
                    lg: isFullView ? 'calc(96vh - 180px)' : 400,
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
            <Stack direction="row" alignItems="center" sx={{ mt: 1.5, mb: 2 }}>
              <Button size="small" variant="text" startIcon={<UndoRoundedIcon sx={{ fontSize: 14 }} />}
                sx={{ color: '#777', fontSize: '0.75rem', px: 0.8 }}>
                Undo
              </Button>
              <Button size="small" variant="text" startIcon={<RedoRoundedIcon sx={{ fontSize: 14 }} />}
                sx={{ color: '#777', fontSize: '0.75rem', px: 0.8 }}>
                Redo
              </Button>
              <Box sx={{ flex: 1 }} />
              <Button
                size="small"
                variant="text"
                endIcon={isFullView
                  ? <CloseFullscreenRoundedIcon sx={{ fontSize: 14 }} />
                  : <OpenInFullRoundedIcon sx={{ fontSize: 14 }} />}
                onClick={() => setIsFullView(v => !v)}
                sx={{ color: '#555', fontSize: '0.75rem', px: 0.8, fontWeight: 600 }}
              >
                {isFullView ? 'Exit full view' : 'Full view'}
              </Button>
            </Stack>

            {/* Your Selection */}
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#888', letterSpacing: 0.8, textTransform: 'uppercase', mb: 1, display: 'block' }}>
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
                    borderRadius: 2,
                    border: slot.position === selectedSlot
                      ? '2px solid #222'
                      : '2px solid #e8e8e8',
                    bgcolor: slot.charm ? '#fff' : '#f7f7f7',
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
                        sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <IconButton
                        size="small"
                        onClick={e => { e.stopPropagation(); removeFromSlot(slot.position); }}
                        sx={{
                          position: 'absolute', top: -6, right: -6,
                          width: 18, height: 18,
                          bgcolor: '#222', color: '#fff',
                          '&:hover': { bgcolor: '#000' },
                          zIndex: 2,
                        }}
                      >
                        <ClearRoundedIcon sx={{ fontSize: 11 }} />
                      </IconButton>
                    </>
                  ) : (
                    <Typography variant="caption" sx={{ color: slot.position === selectedSlot ? '#222' : '#bbb', fontWeight: 700, fontSize: '0.68rem' }}>
                      {slot.position + 1}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>

            {/* Price + CTA */}
            <Box sx={{ mt: 'auto' }}>
              <motion.div key={total} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                <Typography variant="h5" sx={{ fontWeight: 900, color: '#111', mb: 1.2, fontSize: '1.6rem' }}>
                  €{total.toFixed(2)}
                </Typography>
              </motion.div>
              <Button
                fullWidth
                variant="contained"
                disabled={selectedCount === 0}
                onClick={addAllToCart}
                sx={{
                  bgcolor: '#111',
                  color: '#fff',
                  '&:hover': { bgcolor: '#000' },
                  '&.Mui-disabled': { bgcolor: '#f0f0f0', color: '#bbb' },
                  borderRadius: 2.5,
                  py: 1.3,
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  letterSpacing: 0.3,
                  boxShadow: selectedCount > 0 ? '0 4px 18px rgba(0,0,0,0.2)' : 'none',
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
                initial={{ opacity: 0, x: 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 48, filter: 'blur(6px)' }}
                transition={SPRING}
                style={{ display: 'flex', minHeight: 0 }}
              >
                <Box sx={{
                  bgcolor: '#f7f7f7',
                  p: { xs: 1.5, sm: 2 },
                  display: 'flex',
                  flexDirection: 'column',
                  minHeight: 0,
                  width: '100%',
                  borderLeft: '1px solid #efefef',
                }}>

                  {/* Metal filter + search */}
                  <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mb: 1.4, flexWrap: 'wrap', rowGap: 0.8 }}>
                    {(['Gold', 'Silver', 'Stoneset'] as const).map(label => {
                      const key = label.toLowerCase() as 'gold' | 'silver';
                      const isActive = metal === key;
                      return (
                        <Chip
                          key={label}
                          label={label}
                          size="small"
                          onClick={() => label !== 'Stoneset' && setMetal(isActive ? 'all' : key)}
                          sx={{
                            bgcolor: isActive ? '#222' : '#ffffff',
                            color: isActive ? '#fff' : '#444',
                            border: '1px solid #e0e0e0',
                            fontWeight: 600,
                            fontSize: '0.72rem',
                            height: 28,
                            '&:hover': { bgcolor: isActive ? '#000' : '#f5f5f5' },
                          }}
                        />
                      );
                    })}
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
                          bgcolor: '#fff',
                          borderRadius: 6,
                          fontSize: '0.8rem',
                          height: 34,
                          px: 0.5,
                        },
                        '& .MuiOutlinedInput-notchedOutline': { borderColor: '#e0e0e0' },
                        '& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#ccc' },
                        '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#999', borderWidth: 1 },
                      }}
                    />
                  </Stack>

                  {/* Style tags */}
                  <Stack direction="row" spacing={0.8} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 0.8 }}>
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
                            bgcolor: active ? '#111' : '#ffffff',
                            color: active ? '#fff' : '#555',
                            border: '1px solid #e0e0e0',
                            fontWeight: active ? 700 : 500,
                            fontSize: '0.72rem',
                            height: 28,
                            '&:hover': { bgcolor: active ? '#000' : '#f0f0f0' },
                          }}
                        />
                      );
                    })}
                  </Stack>

                  {/* Product grid */}
                  <Box sx={{ overflowY: 'auto', overflowX: 'hidden', flex: 1, minHeight: 0 }}>
                    <Grid container spacing={1.2} sx={{ width: '100%', m: 0 }}>
                      {filteredCharms.map((charm, i) => (
                        <Grid key={charm.id} size={{ xs: 6, sm: 4 }}>
                          <motion.div
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ ...SPRING, delay: i * 0.025 }}
                          >
                            <Card
                              sx={{
                                borderRadius: 3,
                                position: 'relative',
                                bgcolor: '#ffffff',
                                boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                                overflow: 'visible',
                                border: '1px solid #f0f0f0',
                                transition: 'box-shadow 0.18s, transform 0.15s',
                                '&:hover': {
                                  boxShadow: '0 4px 16px rgba(0,0,0,0.1)',
                                  transform: 'translateY(-1px)',
                                },
                              }}
                            >
                              <motion.div
                                style={{ position: 'absolute', top: -12, right: -12, zIndex: 2 }}
                                whileHover={{ scale: 1.18 }}
                                whileTap={{ scale: 0.9 }}
                              >
                                <IconButton
                                  onClick={() => assignCharmToSlot(charm)}
                                  size="small"
                                  aria-label={`Add ${charm.name}`}
                                  sx={{
                                    width: 28,
                                    height: 28,
                                    bgcolor: '#1a73e8',
                                    color: '#fff',
                                    '&:hover': { bgcolor: '#1558b0' },
                                    boxShadow: '0 2px 8px rgba(26,115,232,0.4)',
                                  }}
                                >
                                  <AddRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </motion.div>

                              <CardContent sx={{ p: 1.2, pb: '10px !important' }}>
                                <Box
                                  component="img"
                                  src={charm.thumbnail_url}
                                  alt={charm.name}
                                  sx={{
                                    width: '100%',
                                    height: { xs: 100, sm: 90 },
                                    objectFit: 'contain',
                                    mb: 0.8,
                                    bgcolor: '#f8f8f8',
                                    borderRadius: 1.5,
                                  }}
                                />
                                <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.25, fontSize: '0.73rem', mb: 0.2 }}>
                                  {charm.name}
                                </Typography>
                                <Typography variant="body2" sx={{ fontWeight: 800, fontSize: '0.78rem', color: '#111' }}>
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
