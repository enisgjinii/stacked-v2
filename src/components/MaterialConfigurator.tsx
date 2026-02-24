import { useMemo, useState } from 'react';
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
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import { AnimatePresence, motion } from 'framer-motion';
import type { Charm, SlotCharm } from '../types/database';
import { useCharms } from '../hooks/useCharms';
import { useCart } from '../hooks/useCart';
import { Scene3D } from './Scene3D';
import { RenderErrorBoundary } from './RenderErrorBoundary';

const SLOT_COUNT = 6;

export function MaterialConfigurator() {
  const { charms } = useCharms();
  const { addToCart } = useCart();

  const [slots, setSlots] = useState<SlotCharm[]>(
    Array.from({ length: SLOT_COUNT }, (_, index) => ({ position: index, charm: null }))
  );
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [search, setSearch] = useState('');
  const [metal, setMetal] = useState<'all' | 'gold' | 'silver'>('all');
  const [styleTag, setStyleTag] = useState<'all' | 'best' | 'new' | 'zodiac'>('all');
  const [isFullView, setIsFullView] = useState(false);

  const selectedCount = useMemo(
    () => slots.filter(slot => slot.charm !== null).length,
    [slots]
  );

  const total = useMemo(
    () => slots.reduce((sum, slot) => sum + (slot.charm?.price || 0), 0),
    [slots]
  );

  const filteredCharms = useMemo(() => {
    return charms.filter(charm => {
      const matchesSearch =
        charm.name.toLowerCase().includes(search.toLowerCase()) ||
        charm.description.toLowerCase().includes(search.toLowerCase());

      const isGold = charm.category.toLowerCase().includes('energy') || charm.price > 24;
      const matchesMetal =
        metal === 'all' || (metal === 'gold' ? isGold : !isGold);

      const matchesStyle =
        styleTag === 'all' ||
        (styleTag === 'best' && charm.price >= 24) ||
        (styleTag === 'new' && charm.name.toLowerCase().includes('wave')) ||
        (styleTag === 'zodiac' && charm.category.toLowerCase().includes('celestial'));

      return matchesSearch && matchesMetal && matchesStyle;
    });
  }, [charms, search, metal, styleTag]);

  const assignCharmToSlot = (charm: Charm) => {
    setSlots(previous =>
      previous.map(slot =>
        slot.position === selectedSlot ? { ...slot, charm } : slot
      )
    );

    const nextEmpty = slots.find(slot => slot.charm === null && slot.position !== selectedSlot);
    if (nextEmpty) {
      setSelectedSlot(nextEmpty.position);
    }
  };

  const resetAll = () => {
    setSlots(Array.from({ length: SLOT_COUNT }, (_, index) => ({ position: index, charm: null })));
    setSelectedSlot(0);
  };

  const addAllToCart = () => {
    slots.forEach(slot => {
      if (slot.charm) {
        addToCart(slot.charm);
      }
    });
  };

  return (
    <>
      <CssBaseline />
      <Box sx={{ px: { xs: 1, sm: 1.5 }, py: { xs: 1, sm: 1.5 }, bgcolor: '#ffffff', minHeight: '100vh' }}>
        <motion.div
          layout
          transition={{ type: 'spring', stiffness: 190, damping: 28, mass: 0.8 }}
          style={{ maxWidth: '110rem', marginInline: 'auto' }}
        >
          <Paper
            elevation={0}
            sx={{
              borderRadius: { xs: 2.5, sm: 4 },
              overflow: 'hidden',
              bgcolor: '#ffffff',
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', xl: isFullView ? '1fr' : '47% 53%' },
              minHeight: { xs: 'auto', xl: '92vh' },
            }}
          >
          <motion.div layout transition={{ type: 'spring', stiffness: 200, damping: 30 }}>
          <Box sx={{ p: { xs: 1.25, sm: 2, lg: 2.5 }, bgcolor: '#ffffff' }}>
            <Typography variant="h5" sx={{ mb: 2.5, fontWeight: 700 }}>
              Add up to 6 charms & pendants
            </Typography>

            <motion.div
              layout
              transition={{ type: 'spring', stiffness: 180, damping: 26 }}
              animate={isFullView ? { scale: 1.01 } : { scale: 1 }}
            >
            <Box
              sx={{
                height: {
                  xs: isFullView ? 'calc(100vh - 220px)' : 290,
                  sm: isFullView ? 'calc(100vh - 250px)' : 360,
                  md: isFullView ? 'calc(100vh - 290px)' : 420,
                },
                borderRadius: 3,
                bgcolor: '#f7f7f7',
                overflow: 'hidden',
              }}
            >
              <RenderErrorBoundary
                fallback={
                  <Box sx={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', p: 2 }}>
                    <Typography variant="body2" color="text.secondary" align="center">
                      3D preview unavailable in this browser. You can still configure your set below.
                    </Typography>
                  </Box>
                }
              >
                <Scene3D
                  slots={slots}
                  selectedSlot={selectedSlot}
                  onSlotClick={position => setSelectedSlot(position)}
                />
              </RenderErrorBoundary>
            </Box>
            </motion.div>

            <Stack direction="row" spacing={1.2} sx={{ mt: 2, flexWrap: 'wrap', rowGap: 1 }}>
              <Button size="small" variant="text" onClick={resetAll}>
                Reset
              </Button>
              <Button size="small" variant="text" startIcon={<UndoRoundedIcon />}>
                Undo
              </Button>
              <Button size="small" variant="text" startIcon={<RedoRoundedIcon />}>
                Redo
              </Button>
              <Box sx={{ flexGrow: 1 }} />
              <Button
                size="small"
                variant="text"
                endIcon={<OpenInFullRoundedIcon />}
                onClick={() => setIsFullView(previous => !previous)}
              >
                {isFullView ? 'Exit full view' : 'Full view'}
              </Button>
            </Stack>
            
            <Box sx={{ my: 2.5 }} />

            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.2 }}>
              Your Selection
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mb: 2.5, overflowX: 'auto', pb: 0.5 }}>
              {slots.map(slot => (
                <Box
                  key={slot.position}
                  onClick={() => setSelectedSlot(slot.position)}
                  sx={{
                    flex: '0 0 auto',
                    width: 52,
                    height: 44,
                    borderRadius: 1.5,
                    bgcolor: slot.charm ? '#ffffff' : '#f7f7f7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    overflow: 'hidden',
                  }}
                >
                  {slot.charm ? (
                    <Box
                      component="img"
                      src={slot.charm.thumbnail_url}
                      alt={slot.charm.name}
                      sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <Typography variant="caption" color="text.secondary">
                      {slot.position + 1}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>

            <Typography variant="h6" sx={{ fontWeight: 800, mb: 1.2 }}>
              €{total.toFixed(2)}
            </Typography>

            <Button
              fullWidth
              variant="contained"
              disabled={selectedCount === 0}
              onClick={addAllToCart}
              sx={{
                bgcolor: '#333333',
                color: '#ffffff',
                '&:hover': { bgcolor: '#111111' },
                borderRadius: 2,
                py: 1.2,
                fontWeight: 700,
              }}
            >
              {selectedCount === 0 ? 'Add at least one product' : 'Add selection to cart'}
            </Button>
          </Box>
          </motion.div>

          <AnimatePresence initial={false} mode="wait">
          {!isFullView && (
          <motion.div
            key="catalog-panel"
            initial={{ opacity: 0, x: 24, filter: 'blur(4px)' }}
            animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, x: 32, filter: 'blur(4px)' }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            style={{ minHeight: 0, display: 'flex' }}
          >
          <Box sx={{ p: { xs: 1.25, sm: 2 }, bgcolor: '#f7f7f7', display: 'flex', flexDirection: 'column', minHeight: 0, width: '100%' }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5, flexWrap: 'wrap', rowGap: 1 }}>
              <Chip
                label="Gold"
                color={metal === 'gold' ? 'primary' : 'default'}
                onClick={() => setMetal(metal === 'gold' ? 'all' : 'gold')}
                size="small"
              />
              <Chip
                label="Silver"
                color={metal === 'silver' ? 'primary' : 'default'}
                onClick={() => setMetal(metal === 'silver' ? 'all' : 'silver')}
                size="small"
              />
              <Chip label="Stoneset" size="small" />
              <Box sx={{ flexGrow: { xs: 0, sm: 1 } }} />
              <TextField
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search"
                size="small"
                slotProps={{
                  input: {
                    startAdornment: <SearchRoundedIcon fontSize="small" sx={{ mr: 0.8, color: 'text.secondary' }} />,
                  },
                }}
                sx={{
                  width: { xs: '100%', sm: 220 },
                  bgcolor: '#ffffff',
                  color: '#333333',
                  borderRadius: 2,
                  '& .MuiInputBase-input': { color: '#333333' },
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
                  '& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
                  '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
                }}
              />
            </Stack>

            <Stack direction="row" spacing={1} sx={{ mb: 1.8, flexWrap: 'wrap', rowGap: 1 }}>
              <Chip
                label="Best Sellers"
                onClick={() => setStyleTag(styleTag === 'best' ? 'all' : 'best')}
                sx={{
                  bgcolor: styleTag === 'best' ? '#333333' : '#ffffff',
                  color: styleTag === 'best' ? '#ffffff' : '#333333',
                }}
              />
              <Chip label="New Arrivals" onClick={() => setStyleTag(styleTag === 'new' ? 'all' : 'new')} />
              <Chip label="Zodiac" onClick={() => setStyleTag(styleTag === 'zodiac' ? 'all' : 'zodiac')} />
              <Chip label="Evil Eye" />
              <Chip label="Connoisseur" />
            </Stack>

            <Box sx={{ overflowY: 'auto', overflowX: 'hidden', pr: { xs: 0, sm: 0.5 } }}>
              <Grid container spacing={1.5} sx={{ width: '100%', m: 0 }}>
                {filteredCharms.map(charm => (
                  <Grid key={charm.id} size={{ xs: 12, sm: 6, xl: 4 }}>
                    <Card
                      sx={{
                        borderRadius: 3,
                        position: 'relative',
                        bgcolor: '#f5f5f5',
                        boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                        overflow: 'visible',
                      }}
                    >
                      <IconButton
                        onClick={() => assignCharmToSlot(charm)}
                        size="medium"
                        aria-label={`Add ${charm.name}`}
                        sx={{
                          position: 'absolute',
                          top: -16,
                          right: -16,
                          width: 34,
                          height: 34,
                          bgcolor: '#3e9cf3',
                          color: '#ffffff',
                          '&:hover': { bgcolor: '#3188d8' },
                          boxShadow: '0 4px 10px rgba(62,156,243,0.4)',
                          zIndex: 2,
                        }}
                      >
                        <AddRoundedIcon sx={{ fontSize: 20 }} />
                      </IconButton>

                      <CardContent sx={{ p: 1.2 }}>
                        <Box
                          component="img"
                          src={charm.thumbnail_url}
                          alt={charm.name}
                          sx={{ width: '100%', height: { xs: 130, sm: 110 }, objectFit: 'contain', mb: 1, bgcolor: '#ebebeb', borderRadius: 1.5 }}
                        />

                        <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.25, minHeight: 34 }}>
                          {charm.name}
                        </Typography>
                        <Typography variant="body2" sx={{ fontWeight: 800 }}>
                          €{charm.price.toFixed(0)}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                ))}
              </Grid>
            </Box>
          </Box>
          </motion.div>
          )}
          </AnimatePresence>
        </Paper>
        </motion.div>
      </Box>
    </>
  );
}
