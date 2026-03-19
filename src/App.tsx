import { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Box,
  Chip,
  CssBaseline,
  Divider,
  Grid,
  InputBase,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { MaterialConfigurator } from './components/MaterialConfigurator';
import { configuratorTheme } from './configuratorTheme';
import {
  hasConfiguratorHiddenTag,
  toggleConfiguratorHiddenTag,
} from '../shared/configuratorVisibility';

interface ShopifyModelSource {
  url?: string;
  format?: string;
  mimeType?: string;
}

interface ShopifyAdminProduct {
  id?: string;
  title?: string;
  handle?: string;
  model_url?: string;
  tags?: string;
  model_sources?: ShopifyModelSource[];
}

interface ShopifyAdminProductsPayload {
  products?: ShopifyAdminProduct[];
}

interface ShopifyWindowShape {
  shop?: string;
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

function readShopDomainFromContext() {
  if (typeof window === 'undefined') {
    return undefined;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const queryShop = (params.get('shop') ?? '').trim();
    if (queryShop) {
      return queryShop;
    }
  } catch {
    // Ignore malformed search params.
  }

  const shopifyWindow = window as typeof window & { Shopify?: ShopifyWindowShape };
  const windowShop = shopifyWindow.Shopify?.shop?.trim();
  return windowShop || undefined;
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
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'with' | 'without'>('all');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [savingProductIds, setSavingProductIds] = useState<string[]>([]);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionNoticeIsError, setActionNoticeIsError] = useState(false);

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
        setLoadedAt(new Date());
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

  useEffect(() => {
    if (!actionNotice) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setActionNotice(null);
      setActionNoticeIsError(false);
    }, 2600);

    return () => window.clearTimeout(timeoutId);
  }, [actionNotice]);

  const rows = useMemo(() => (
    products.map((product, index) => {
      const modelInfo = readPreferredModelInfo(product);
      return {
        id: `${product.handle ?? product.title ?? 'product'}-${index}`,
        productId: product.id ?? '',
        title: (product.title ?? 'Untitled product').trim() || 'Untitled product',
        handle: (product.handle ?? 'n/a').trim() || 'n/a',
        modelInfo,
        hasModel: Boolean(modelInfo),
        isHiddenFromConfigurator: hasConfiguratorHiddenTag(product.tags),
      };
    })
  ), [products]);

  const summary = useMemo(() => {
    let withModel = 0;
    let hiddenFromConfigurator = 0;
    const uniqueModelUrls = new Set<string>();
    const formatMap = new Map<string, number>();
    const modelUseCount = new Map<string, number>();

    rows.forEach((row) => {
      if (row.isHiddenFromConfigurator) {
        hiddenFromConfigurator += 1;
      }

      const modelInfo = row.modelInfo;
      if (!modelInfo) {
        return;
      }

      withModel += 1;
      uniqueModelUrls.add(modelInfo.url);

      const formatKey = (modelInfo.format || 'MODEL').toUpperCase();
      formatMap.set(formatKey, (formatMap.get(formatKey) ?? 0) + 1);
      modelUseCount.set(modelInfo.url, (modelUseCount.get(modelInfo.url) ?? 0) + 1);
    });

    const duplicateModels = Array.from(modelUseCount.entries())
      .filter(([, count]) => count > 1)
      .sort((a, b) => b[1] - a[1]);

    const coverage = products.length > 0
      ? Math.round((withModel / products.length) * 100)
      : 0;

    const formats = Array.from(formatMap.entries())
      .sort((a, b) => b[1] - a[1]);

    const missingProducts = rows.filter((row) => !row.hasModel);

    return {
      totalProducts: products.length,
      withModel,
      withoutModel: Math.max(products.length - withModel, 0),
      uniqueModelCount: uniqueModelUrls.size,
      coverage,
      hiddenFromConfigurator,
      visibleInConfigurator: Math.max(products.length - hiddenFromConfigurator, 0),
      formats,
      duplicateModels,
      missingProducts,
    };
  }, [products, rows]);

  const filteredRows = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return rows.filter((row) => {
      if (statusFilter === 'with' && !row.hasModel) {
        return false;
      }

      if (statusFilter === 'without' && row.hasModel) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      return row.title.toLowerCase().includes(normalizedSearch)
        || row.handle.toLowerCase().includes(normalizedSearch)
        || (row.modelInfo?.url.toLowerCase().includes(normalizedSearch) ?? false);
    });
  }, [rows, searchTerm, statusFilter]);

  const handleVisibilityToggle = async (productId: string, hidden: boolean) => {
    if (!productId) {
      return;
    }

    setSavingProductIds((current) => [...current, productId]);
    setActionNotice(null);
    setActionNoticeIsError(false);

    try {
      const response = await fetch('/api/shopify/product-visibility', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ productId, hidden }),
      });

      const payload = (await response.json().catch(() => null)) as { error?: string; tags?: string[] } | null;

      if (!response.ok) {
        throw new Error(payload?.error || `Could not update product visibility (${response.status}).`);
      }

      setProducts((current) => current.map((product) => {
        if (product.id !== productId) {
          return product;
        }

        const nextTags = Array.isArray(payload?.tags)
          ? payload.tags
          : toggleConfiguratorHiddenTag(product.tags, hidden);

        return {
          ...product,
          tags: nextTags.join(','),
        };
      }));
      setLoadedAt(new Date());
      setActionNotice(hidden ? 'Product hidden from configurator.' : 'Product shown in configurator.');
      setActionNoticeIsError(false);
    } catch (caughtError) {
      setActionNotice(caughtError instanceof Error ? caughtError.message : 'Could not update product visibility.');
      setActionNoticeIsError(true);
    } finally {
      setSavingProductIds((current) => current.filter((id) => id !== productId));
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f6f6f7', p: { xs: 2, md: 3 } }}>
      <Stack spacing={2.2}>
        <Box>
          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.7rem', color: '#6d7175', textTransform: 'uppercase', letterSpacing: 1 }}>
            Stackd Configurator
          </Typography>
          <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: { xs: '1.2rem', md: '1.45rem' }, color: '#202223' }}>
            Shopify Model Inventory
          </Typography>
          <Stack direction="row" flexWrap="wrap" spacing={1} sx={{ mt: 0.8 }}>
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.65rem', color: '#6d7175' }}>
              Admin-only dashboard for model coverage, quality, and configurator visibility.
            </Typography>
            <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.65rem', color: '#6d7175' }}>
              Last sync: {loadedAt ? loadedAt.toLocaleTimeString() : 'not yet synced'}
            </Typography>
          </Stack>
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
              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#6d7175', textTransform: 'uppercase' }}>Coverage</Typography>
              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1.15rem', color: '#202223' }}>{summary.coverage}%</Typography>
            </Paper>
          </Grid>
        </Grid>

        <Paper sx={{ p: 1.3, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ xs: 'stretch', md: 'center' }}>
            <Paper
              variant="outlined"
              sx={{
                p: 0.7,
                borderRadius: '8px',
                borderColor: '#d8d8d8',
                display: 'flex',
                alignItems: 'center',
                flex: 1,
                minHeight: 38,
              }}
            >
              <InputBase
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search by title, handle, or model URL"
                inputProps={{ 'aria-label': 'Search products' }}
                sx={{
                  width: '100%',
                  fontFamily: '"SpaceMono", monospace',
                  fontSize: '0.72rem',
                  color: '#202223',
                }}
              />
            </Paper>

            <Stack direction="row" spacing={0.6}>
              <Button
                size="small"
                variant={statusFilter === 'all' ? 'contained' : 'outlined'}
                onClick={() => setStatusFilter('all')}
                sx={{
                  textTransform: 'none',
                  fontFamily: '"SpaceMono", monospace',
                  fontSize: '0.64rem',
                  minHeight: 34,
                }}
              >
                All
              </Button>
              <Button
                size="small"
                variant={statusFilter === 'with' ? 'contained' : 'outlined'}
                onClick={() => setStatusFilter('with')}
                sx={{
                  textTransform: 'none',
                  fontFamily: '"SpaceMono", monospace',
                  fontSize: '0.64rem',
                  minHeight: 34,
                }}
              >
                With model
              </Button>
              <Button
                size="small"
                variant={statusFilter === 'without' ? 'contained' : 'outlined'}
                onClick={() => setStatusFilter('without')}
                sx={{
                  textTransform: 'none',
                  fontFamily: '"SpaceMono", monospace',
                  fontSize: '0.64rem',
                  minHeight: 34,
                }}
              >
                Missing model
              </Button>
            </Stack>
          </Stack>
        </Paper>

        <Grid container spacing={1.2}>
          <Grid size={{ xs: 12, md: 8 }}>
            <Paper sx={{ p: 1.4, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '1rem', color: '#202223' }}>
                  Product Coverage
                </Typography>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#6d7175' }}>
                  Showing {filteredRows.length} of {rows.length}
                </Typography>
              </Stack>

              {loading ? (
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.68rem', color: '#6d7175' }}>
                  Loading products from Shopify...
                </Typography>
              ) : error ? (
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.68rem', color: '#b42318' }}>
                  {error}
                </Typography>
              ) : filteredRows.length === 0 ? (
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.68rem', color: '#6d7175' }}>
                  No products match the current filters.
                </Typography>
              ) : (
                <Stack spacing={0.8}>
                  {actionNotice ? (
                    <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.64rem', color: actionNoticeIsError ? '#b42318' : '#027a48' }}>
                      {actionNotice}
                    </Typography>
                  ) : null}
                  <TableContainer
                    sx={{
                      border: '1px solid #e3e3e3',
                      borderRadius: '10px',
                      maxHeight: { xs: 540, md: 640 },
                    }}
                  >
                    <Table stickyHeader size="small" aria-label="Shopify product coverage table">
                      <TableHead>
                        <TableRow>
                          <TableCell sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#4b5563', bgcolor: '#f8fafc', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                            Product
                          </TableCell>
                          <TableCell sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#4b5563', bgcolor: '#f8fafc', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                            Handle
                          </TableCell>
                          <TableCell sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#4b5563', bgcolor: '#f8fafc', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                            Model URL
                          </TableCell>
                          <TableCell sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#4b5563', bgcolor: '#f8fafc', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                            Model
                          </TableCell>
                          <TableCell sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#4b5563', bgcolor: '#f8fafc', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                            Visibility
                          </TableCell>
                          <TableCell align="right" sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#4b5563', bgcolor: '#f8fafc', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                            Action
                          </TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {filteredRows.map((row) => (
                          <TableRow
                            key={row.id}
                            hover
                            sx={{ '& td': { borderBottomColor: '#eef0f2' } }}
                          >
                            <TableCell sx={{ maxWidth: 260 }}>
                              <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '0.9rem', color: '#202223', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {row.title}
                              </Typography>
                            </TableCell>
                            <TableCell sx={{ maxWidth: 180 }}>
                              <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.6rem', color: '#6d7175', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {row.handle}
                              </Typography>
                            </TableCell>
                            <TableCell sx={{ maxWidth: 360 }}>
                              {row.modelInfo ? (
                                <Stack direction="row" spacing={0.6} alignItems="center" sx={{ minWidth: 0 }}>
                                  <Chip
                                    size="small"
                                    label={row.modelInfo.format}
                                    sx={{ height: 18, fontFamily: '"SpaceMono", monospace', fontSize: '0.5rem', bgcolor: '#f1f5f9', color: '#334155', flexShrink: 0 }}
                                  />
                                  <Link
                                    href={row.modelInfo.url}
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
                                    }}
                                  >
                                    {row.modelInfo.url}
                                  </Link>
                                </Stack>
                              ) : (
                                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.58rem', color: '#9ca3af' }}>
                                  —
                                </Typography>
                              )}
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={row.hasModel ? 'Model Found' : 'No Model'}
                                sx={{
                                  height: 20,
                                  fontFamily: '"SpaceMono", monospace',
                                  fontSize: '0.52rem',
                                  bgcolor: row.hasModel ? 'rgba(33, 114, 229, 0.12)' : 'rgba(180, 35, 24, 0.12)',
                                  color: row.hasModel ? '#1f69be' : '#b42318',
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                label={row.isHiddenFromConfigurator ? 'Hidden' : 'Visible'}
                                sx={{
                                  height: 20,
                                  fontFamily: '"SpaceMono", monospace',
                                  fontSize: '0.52rem',
                                  bgcolor: row.isHiddenFromConfigurator ? 'rgba(180, 35, 24, 0.12)' : 'rgba(2, 122, 72, 0.12)',
                                  color: row.isHiddenFromConfigurator ? '#b42318' : '#027a48',
                                }}
                              />
                            </TableCell>
                            <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                              <Button
                                size="small"
                                variant={row.isHiddenFromConfigurator ? 'contained' : 'outlined'}
                                disabled={!row.productId || savingProductIds.includes(row.productId)}
                                onClick={() => {
                                  void handleVisibilityToggle(row.productId, !row.isHiddenFromConfigurator);
                                }}
                                sx={{
                                  textTransform: 'none',
                                  fontFamily: '"SpaceMono", monospace',
                                  fontSize: '0.62rem',
                                  minHeight: 30,
                                  borderRadius: '8px',
                                  px: 1.1,
                                  bgcolor: row.isHiddenFromConfigurator ? '#202223' : undefined,
                                  '&:hover': {
                                    bgcolor: row.isHiddenFromConfigurator ? '#111213' : undefined,
                                  },
                                }}
                              >
                                {!row.productId
                                  ? 'Unavailable'
                                  : savingProductIds.includes(row.productId)
                                    ? 'Saving...'
                                    : row.isHiddenFromConfigurator
                                      ? 'Show'
                                      : 'Hide'}
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Stack>
              )}
            </Paper>
          </Grid>

          <Grid size={{ xs: 12, md: 4 }}>
            <Stack spacing={1.2}>
              <Paper sx={{ p: 1.4, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
                <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '0.95rem', color: '#202223', mb: 0.8 }}>
                  Configurator Visibility
                </Typography>
                <Stack spacing={0.7}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#4b5563' }}>
                      Visible products
                    </Typography>
                    <Chip
                      size="small"
                      label={summary.visibleInConfigurator}
                      sx={{ height: 18, fontFamily: '"SpaceMono", monospace', fontSize: '0.52rem', bgcolor: '#ecfdf3', color: '#027a48' }}
                    />
                  </Stack>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#4b5563' }}>
                      Hidden products
                    </Typography>
                    <Chip
                      size="small"
                      label={summary.hiddenFromConfigurator}
                      sx={{ height: 18, fontFamily: '"SpaceMono", monospace', fontSize: '0.52rem', bgcolor: '#fef3f2', color: '#b42318' }}
                    />
                  </Stack>
                </Stack>
              </Paper>

              <Paper sx={{ p: 1.4, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
                <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '0.95rem', color: '#202223', mb: 0.8 }}>
                  Model Formats
                </Typography>
                {summary.formats.length === 0 ? (
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.64rem', color: '#6d7175' }}>
                    No model formats detected yet.
                  </Typography>
                ) : (
                  <Stack spacing={0.7}>
                    {summary.formats.map(([format, count]) => (
                      <Stack key={format} direction="row" justifyContent="space-between" alignItems="center">
                        <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#4b5563' }}>
                          {format}
                        </Typography>
                        <Chip
                          size="small"
                          label={count}
                          sx={{ height: 18, fontFamily: '"SpaceMono", monospace', fontSize: '0.52rem', bgcolor: '#eef2ff', color: '#4338ca' }}
                        />
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Paper>

              <Paper sx={{ p: 1.4, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
                <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '0.95rem', color: '#202223', mb: 0.8 }}>
                  Duplicate Model URLs
                </Typography>
                {summary.duplicateModels.length === 0 ? (
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.64rem', color: '#6d7175' }}>
                    No duplicate URLs found.
                  </Typography>
                ) : (
                  <Stack spacing={0.8}>
                    {summary.duplicateModels.slice(0, 4).map(([url, count]) => (
                      <Box key={url}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.6rem', color: '#4b5563' }}>
                            Used {count}x
                          </Typography>
                        </Stack>
                        <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.56rem', color: '#1f69be', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {url}
                        </Typography>
                        <Divider sx={{ mt: 0.8 }} />
                      </Box>
                    ))}
                  </Stack>
                )}
              </Paper>

              <Paper sx={{ p: 1.4, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
                <Typography sx={{ fontFamily: '"Title", sans-serif', fontSize: '0.95rem', color: '#202223', mb: 0.8 }}>
                  Needs Attention
                </Typography>
                <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#6d7175', mb: 0.8 }}>
                  {summary.withoutModel} product{summary.withoutModel === 1 ? '' : 's'} missing model data.
                </Typography>
                {summary.missingProducts.length > 0 ? (
                  <Stack spacing={0.5}>
                    {summary.missingProducts.slice(0, 5).map((row) => (
                      <Typography
                        key={row.id}
                        sx={{
                          fontFamily: '"SpaceMono", monospace',
                          fontSize: '0.6rem',
                          color: '#b42318',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {row.title}
                      </Typography>
                    ))}
                  </Stack>
                ) : (
                  <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#027a48' }}>
                    Everything is covered.
                  </Typography>
                )}
              </Paper>
            </Stack>
          </Grid>
        </Grid>

        <Paper sx={{ p: 1.2, borderRadius: '10px', border: '1px solid #e3e3e3' }}>
          <Typography sx={{ fontFamily: '"SpaceMono", monospace', fontSize: '0.62rem', color: '#6d7175' }}>
            Unique model URLs in use: {summary.uniqueModelCount}
          </Typography>
        </Paper>
      </Stack>
    </Box>
  );
}

function App() {
  const [adminContext] = useState(() => isShopifyAdminContext());
  const [shopDomain] = useState(() => readShopDomainFromContext());

  return (
    <ThemeProvider theme={configuratorTheme}>
      <CssBaseline />
      {adminContext ? (
        <AdminModelsInventory />
      ) : (
        <MaterialConfigurator
          discountRulesEndpoint="/api/shopify/discounts"
          shopDomain={shopDomain}
        />
      )}
    </ThemeProvider>
  );
}

export default App;
