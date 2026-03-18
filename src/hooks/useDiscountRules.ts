import { useEffect, useState } from 'react';
import { fetchDiscountRulesFromShopifyStore, type QuantityDiscountRule } from '../lib/shopifyDiscounts';

export function useDiscountRules(endpoint?: string, shopDomain?: string) {
  const [rules, setRules] = useState<QuantityDiscountRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!endpoint) {
      setRules([]);
      setError(null);
      setLoading(false);
      return;
    }

    let active = true;

    const run = async () => {
      setLoading(true);
      setError(null);

      try {
        const nextRules = await fetchDiscountRulesFromShopifyStore(endpoint, shopDomain);
        if (!active) {
          return;
        }

        setRules(nextRules);
      } catch (error) {
        if (!active) {
          return;
        }

        setRules([]);
        setError(error instanceof Error ? error.message : 'Could not load discounts from Shopify Admin API.');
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
  }, [endpoint, shopDomain]);

  return { rules, loading, error };
}
