import { useState, useEffect } from 'react';
import type { Charm } from '../types/database';
import { sortCharmsForDisplay } from '../lib/charmCatalog';
import { fetchCharmsFromShopifyStore } from '../lib/shopifyCharms';

export function useCharms() {
  const [charms, setCharms] = useState<Charm[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCharms();
  }, []);

  async function fetchCharms() {
    setLoading(true);
    setError(null);
    try {
      const dynamicCharms = await fetchCharmsFromShopifyStore();
      setCharms(sortCharmsForDisplay(dynamicCharms));
    } catch {
      setCharms([]);
      setError('Could not load products from Shopify Admin API.');
    }
    setLoading(false);
  }

  return { charms, loading, error, refetch: fetchCharms };
}
