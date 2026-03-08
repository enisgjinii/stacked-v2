import { useEffect, useState } from 'react';
import type { CartItem, Charm } from '../types/database';

const CART_STORAGE_KEY = 'stacked-configurator-cart';

interface PersistedCartItem {
  charm: Charm;
  quantity: number;
}

function readPersistedCart(): CartItem[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as PersistedCartItem[];
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.flatMap((entry) => {
      const charm = entry.charm;
      const quantity = Math.max(0, Math.floor(entry.quantity));

      if (!charm || quantity === 0) {
        return [];
      }

      return [{ charm, quantity }];
    });
  } catch {
    return [];
  }
}

export function useCart() {
  const [cartItems, setCartItems] = useState<CartItem[]>(readPersistedCart);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const serialized: PersistedCartItem[] = cartItems.map((item) => ({
      charm: item.charm,
      quantity: item.quantity,
    }));

    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(serialized));
  }, [cartItems]);

  const addToCart = (charm: Charm) => {
    setCartItems((previousItems) => {
      const existing = previousItems.find((item) => item.charm.id === charm.id);

      if (existing) {
        return previousItems.map((item) => (
          item.charm.id === charm.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        ));
      }

      return [...previousItems, { charm, quantity: 1 }];
    });
  };

  const removeFromCart = (charmId: string) => {
    setCartItems((previousItems) => previousItems.filter((item) => item.charm.id !== charmId));
  };

  const updateQuantity = (charmId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(charmId);
      return;
    }

    const nextQuantity = Math.floor(quantity);

    setCartItems((previousItems) => previousItems.map((item) => (
      item.charm.id === charmId
        ? { ...item, quantity: nextQuantity }
        : item
    )));
  };

  const clearCart = () => {
    setCartItems([]);
  };

  const total = cartItems.reduce(
    (sum, item) => sum + item.charm.price * item.quantity,
    0
  );

  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return {
    cartItems,
    addToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    total,
    itemCount,
  };
}
