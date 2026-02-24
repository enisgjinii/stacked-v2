import { useMemo, useState } from 'react';
import {
  AppBar,
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  CssBaseline,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  Grid,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import CloseIcon from '@mui/icons-material/Close';
import type { Charm, SlotCharm } from '../types/database';
import { useCharms } from '../hooks/useCharms';
import { useCart } from '../hooks/useCart';

export function MaterialConfigurator() {
  const { charms } = useCharms();
  const { cartItems, addToCart, removeFromCart, total, itemCount } = useCart();

  const [slots, setSlots] = useState<SlotCharm[]>(
    Array.from({ length: 6 }, (_, index) => ({ position: index, charm: null }))
  );
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  const selectedCount = useMemo(() => slots.filter(slot => slot.charm).length, [slots]);

  const openPicker = (position: number) => {
    setSelectedSlot(position);
    setPickerOpen(true);
  };

  const selectCharm = (charm: Charm) => {
    if (selectedSlot === null) {
      return;
    }

    setSlots(previous =>
      previous.map(slot => (slot.position === selectedSlot ? { ...slot, charm } : slot))
    );

    setPickerOpen(false);
    setSelectedSlot(null);
  };

  const clearSlot = (position: number) => {
    setSlots(previous =>
      previous.map(slot => (slot.position === position ? { ...slot, charm: null } : slot))
    );
  };

  const addSelectedToCart = () => {
    slots.forEach(slot => {
      if (slot.charm) {
        addToCart(slot.charm);
      }
    });
    setCartOpen(true);
  };

  return (
    <>
      <CssBaseline />
      <AppBar position="sticky" color="default" elevation={1}>
        <Toolbar>
          <Typography variant="h6" sx={{ flexGrow: 1, fontWeight: 700 }}>
            Material UI Band Configurator
          </Typography>
          <IconButton color="inherit" onClick={() => setCartOpen(true)}>
            <Badge badgeContent={itemCount} color="primary">
              <ShoppingCartIcon />
            </Badge>
          </IconButton>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 8 }}>
            <Card variant="outlined" sx={{ mb: 2 }}>
              <CardContent>
                <Typography variant="h6" sx={{ mb: 1 }}>
                  Band Slots
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Pick a charm for each slot.
                </Typography>

                <Grid container spacing={2}>
                  {slots.map(slot => (
                    <Grid key={slot.position} size={{ xs: 12, sm: 6, md: 4 }}>
                      <Card
                        variant="outlined"
                        sx={{
                          borderColor: slot.charm ? 'success.main' : 'divider',
                        }}
                      >
                        <CardContent>
                          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                            <Typography variant="subtitle2">Slot {slot.position + 1}</Typography>
                            {slot.charm ? (
                              <Chip size="small" color="success" label="Selected" />
                            ) : (
                              <Chip size="small" label="Empty" />
                            )}
                          </Stack>

                          <Typography variant="body2" sx={{ minHeight: 42 }}>
                            {slot.charm ? slot.charm.name : 'No charm selected'}
                          </Typography>

                          <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                            <Button
                              fullWidth
                              variant="contained"
                              startIcon={<AddCircleOutlineIcon />}
                              onClick={() => openPicker(slot.position)}
                            >
                              {slot.charm ? 'Change' : 'Add'}
                            </Button>
                            <Button
                              variant="outlined"
                              color="error"
                              startIcon={<DeleteOutlineIcon />}
                              disabled={!slot.charm}
                              onClick={() => clearSlot(slot.position)}
                            >
                              Clear
                            </Button>
                          </Stack>
                        </CardContent>
                      </Card>
                    </Grid>
                  ))}
                </Grid>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, md: 4 }}>
            <Card variant="outlined">
              <CardContent>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  Your Set
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {selectedCount} of {slots.length} slots filled
                </Typography>
                <Typography variant="h5" sx={{ mb: 2, fontWeight: 700 }}>
                  ${slots.reduce((sum, slot) => sum + (slot.charm?.price || 0), 0).toFixed(2)}
                </Typography>
                <Button
                  fullWidth
                  variant="contained"
                  disabled={selectedCount === 0}
                  onClick={addSelectedToCart}
                >
                  Add Selected to Cart
                </Button>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Container>

      <Dialog open={pickerOpen} onClose={() => setPickerOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Select a charm</DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2}>
            {charms.map(charm => (
              <Grid key={charm.id} size={{ xs: 12, sm: 6, md: 4 }}>
                <Card variant="outlined" sx={{ height: '100%' }}>
                  <Box
                    component="img"
                    src={charm.thumbnail_url}
                    alt={charm.name}
                    sx={{ width: '100%', height: 180, objectFit: 'cover' }}
                  />
                  <CardContent>
                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                      {charm.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      {charm.description}
                    </Typography>
                    <Typography variant="h6" sx={{ mb: 1 }}>${charm.price.toFixed(2)}</Typography>
                    <Button fullWidth variant="contained" onClick={() => selectCharm(charm)}>
                      Select
                    </Button>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPickerOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Drawer anchor="right" open={cartOpen} onClose={() => setCartOpen(false)}>
        <Box sx={{ width: 360 }} role="presentation">
          <Toolbar sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Typography variant="h6">Cart</Typography>
            <IconButton onClick={() => setCartOpen(false)}>
              <CloseIcon />
            </IconButton>
          </Toolbar>
          <Divider />

          <List>
            {cartItems.length === 0 && (
              <ListItem>
                <ListItemText primary="Your cart is empty" />
              </ListItem>
            )}

            {cartItems.map(item => (
              <ListItem
                key={item.charm.id}
                secondaryAction={
                  <IconButton edge="end" color="error" onClick={() => removeFromCart(item.charm.id)}>
                    <DeleteOutlineIcon />
                  </IconButton>
                }
              >
                <ListItemText
                  primary={`${item.charm.name} × ${item.quantity}`}
                  secondary={`$${(item.charm.price * item.quantity).toFixed(2)}`}
                />
              </ListItem>
            ))}
          </List>

          <Divider />
          <Box sx={{ p: 2 }}>
            <Typography variant="h6">Total: ${total.toFixed(2)}</Typography>
          </Box>
        </Box>
      </Drawer>
    </>
  );
}
