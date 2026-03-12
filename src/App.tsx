import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Chip,
  CssBaseline,
  Grid,
  Link,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { MaterialConfigurator } from './components/MaterialConfigurator';
import { configuratorTheme } from './configuratorTheme';

interface ShopifyModelSource {
  url?: string;
  format?: string;
  mimeType?: string;
}

interface ShopifyAdminProduct {
  title?: string;
  handle?: string;
  model_url?: string;
  model_sources?: ShopifyModelSource[];
}

interface ShopifyAdminProductsPayload {
  products?: ShopifyAdminProduct[];
}

function isShopifyAdminContext() {
  if (typeof window === 'undefined') {
    return false;
  }

  const params = new URLSearchParams(window.location.search);
  const hasHost = params.has('host');
  const hasShop = params.has('shop');
  const isEmbedded = params.get('embedded') === '1';

  const referrer = typeof document !== 'undefined' ? document.referrer : '';
  const fromShopifyAdmin = referrer.includes('admin.shopify.com');

  return (hasHost && hasShop) || isEmbedded || fromShopifyAdmin;
}

function readPreferredModelInfo(product: ShopifyAdminProduct) {
  const sources = Array.isArray(product.model_sources)
    ? product.model_sources.filter((source) => typeof source?.url === 'string' && source.url)
    : [];

  const preferredSource =
    sources.find((source) => (source.format ?? '').toLowerCase() === 'glb')
    ?? sources.find((source) => (source.format ?? '').toLowerCase() === 'usdz')
    ?? sources[0]
    ?? null;

  if (preferredSource?.url) {
    return {
      url: preferredSource.url,
      format: (preferredSource.format ?? 'model').toUpperCase(),
    };
  }

  const fallbackUrl = (product.model_url ?? '').trim();
  if (fallbackUrl) {
    return {
      url: fallbackUrl,
      format: 'MODEL',
    };
  }

  return null;
}

function AdminModelsInventory() {
  const [products, setProducts] = useState<ShopifyAdminProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const run = async () => {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch('/api/shopify/products', {
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
          },
        });

        if (!response.ok) {
          throw new Error(`Could not load Shopify products (${response.status}).`);
        }

        const payload = (await response.json()) as ShopifyAdminProductsPayload;
        if (!active) {
          return;
        }

        setProducts(Array.isArray(payload.products) ? payload.products : []);
      } catch (caughtError) {
        if (!active) {
          return;
        }

        const message = caughtError instanceof Error ? caughtError.message : 'Unknown error while loading Shopify data.';
        setError(message);
        setProducts([]);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void run();

    return () => {
      active = false;
    };
  }, []);

  const summary = useMemo(() => {
    let withModel = 0;
    const uniqueModelUrls = new Set<string>();

    products.forEach((product) => {
      const modelInfo = readPreferredModelInfo(product);
      if (!modelInfo) {
        return;
      }

      withModel += 1;
      uniqueModelUrls.add(modelInfo.url);
    });

    return {
      totalProducts: products.length,
      withModel,
      withoutModel: Math.max(products.length - withModel, 0),
      uniqueModelCount: uniqueModelUrls.size,
    };
  }, [products]);

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f6f6f7', p: { xs: 2, md: 3 } }}>
      <Stack spacing={2}>
        <Box>
          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.7rem', color: '#6d7175', textTransform: 'uppercase', letterSpacing: 1 }}>
            Stackd Configurator
          </Typography>
          <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: { xs: '1.2rem', md: '1.45rem' }, color: '#202223' }}>
            Shopify Model Inventory
          </Typography>
          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.65rem', color: '#6d7175', mt: 0.6 }}>
            Admin-only view showing which product models are currently in use.
          </Typography>
        </Box>

        <Grid container spacing={1.2}>
          <Grid size={{ xs: 6, md: 3 }}>
            <Paper sx={{ p: 1.2, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#6d7175', textTransform: 'uppercase' }}>Products</Typography>
              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.15rem', color: '#202223' }}>{summary.totalProducts}</Typography>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <Paper sx={{ p: 1.2, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#6d7175', textTransform: 'uppercase' }}>With Model</Typography>
              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.15rem', color: '#202223' }}>{summary.withModel}</Typography>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <Paper sx={{ p: 1.2, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#6d7175', textTransform: 'uppercase' }}>Without Model</Typography>
              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.15rem', color: '#202223' }}>{summary.withoutModel}</Typography>
            </Paper>
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <Paper sx={{ p: 1.2, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#6d7175', textTransform: 'uppercase' }}>Unique Models</Typography>
              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.15rem', color: '#202223' }}>{summary.uniqueModelCount}</Typography>
            </Paper>
          </Grid>
        </Grid>

        <Paper sx={{ p: 1.4, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
          {loading ? (
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.68rem', color: '#6d7175' }}>
              Loading products from Shopify...
            </Typography>
          ) : error ? (
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.68rem', color: '#b42318' }}>
              {error}
            </Typography>
          ) : products.length === 0 ? (
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.68rem', color: '#6d7175' }}>
              No products found.
            </Typography>
          ) : (
            <Stack spacing={0.8}>
              {products.map((product, index) => {
                const modelInfo = readPreferredModelInfo(product);

                return (
                  <Paper
                    key={`${product.handle ?? product.title ?? 'product'}-${index}`}
                    variant="outlined"
                    sx={{ p: 1, borderRadius: '8px', borderColor: '#e3e3e3' }}
                  >
                    <Stack spacing={0.5}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '0.95rem', color: '#202223' }}>
                          {(product.title ?? 'Untitled product').trim() || 'Untitled product'}
                        </Typography>
                        <Chip
                          size="small"
                          label={modelInfo ? 'Model Found' : 'No Model'}
                          sx={{
                            height: 20,
                            fontFamily: '"SpaceMono", monospace',
                            fontSize: '0.52rem',
                            bgcolor: modelInfo ? 'rgba(33, 114, 229, 0.12)' : 'rgba(109, 113, 117, 0.15)',
                            color: modelInfo ? '#1f69be' : '#6d7175',
                          }}
                        />
                      </Stack>

                      <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#6d7175' }}>
                        Handle: {(product.handle ?? 'n/a').trim() || 'n/a'}
                      </Typography>

                      {modelInfo ? (
                        <Stack direction="row" spacing={0.8} alignItems="center" sx={{ minWidth: 0, flexWrap: 'wrap' }}>
                          <Chip
                            size="small"
                            label={modelInfo.format}
                            sx={{ height: 18, fontFamily: '"SpaceMono", monospace', fontSize: '0.5rem', bgcolor: '#f1f5f9', color: '#334155' }}
                          />
                          <Link
                            href={modelInfo.url}
                            target="_blank"
                            rel="noreferrer"
                            underline="hover"
                            sx={{
                              fontFamily: '"SpaceMono", monospace',
                              fontSize: '0.56rem',
                              color: '#1f69be',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              minWidth: 0,
                              flex: 1,
                            }}
                          >
                            {modelInfo.url}
                          </Link>
                        </Stack>
                      ) : null}
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          )}
        </Paper>
      </Stack>
    </Box>
  );
}

function App() {
  const [adminContext] = useState(() => isShopifyAdminContext());

  return (
    <ThemeProvider theme={configuratorTheme}>
      <CssBaseline />
      {adminContext ? <AdminModelsInventory /> : <MaterialConfigurator />}
    </ThemeProvider>
  );
}

export default App;
