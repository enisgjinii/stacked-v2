import { useState, useEffect } from 'react';
import type { Charm } from '../types/database';
import { charmsData } from '../data/charms';

export function useCharms() {
  const [charms, setCharms] = useState<Charm[]>(charmsData);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchCharms();
  }, []);

  async function fetchCharms() {
    setLoading(true);
    const sorted = [...charmsData]
      .filter(charm => charm.in_stock)
      .sort((a, b) => a.name.localeCompare(b.name));
    setCharms(sorted);
    setLoading(false);
  }

  return { charms, loading, error: null, refetch: fetchCharms };
}
