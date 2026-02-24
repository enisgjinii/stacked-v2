import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import type { Charm } from '../types/database';

export function useCharms() {
  const [charms, setCharms] = useState<Charm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCharms();
  }, []);

  async function fetchCharms() {
    try {
      setLoading(true);
      const { data, error: fetchError } = await supabase
        .from('charms')
        .select('*')
        .eq('in_stock', true)
        .order('name');

      if (fetchError) throw fetchError;
      setCharms(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch charms');
    } finally {
      setLoading(false);
    }
  }

  return { charms, loading, error, refetch: fetchCharms };
}
