import { useState, useEffect } from 'react';
import type { Charm } from '../types/database';
import { charmsData } from '../data/charms';
import { sortCharmsForDisplay } from '../lib/charmCatalog';
import { fetchCharmsFromShopifyStore } from '../lib/shopifyCharms';

export function useCharms() {
  const [charms, setCharms] = useState<Charm[]>(charmsData);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchCharms();
  }, []);

  async function fetchCharms() {
    setLoading(true);
    try {
      const dynamicCharms = await fetchCharmsFromShopifyStore(charmsData);
      setCharms(sortCharmsForDisplay(dynamicCharms));
    } catch {
      setCharms(sortCharmsForDisplay(charmsData));
    }
    setLoading(false);
  }

  return { charms, loading, error: null, refetch: fetchCharms };
}
