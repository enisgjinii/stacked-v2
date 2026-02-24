import { useState } from 'react';
import type { CartItem, Charm } from '../types/database';

export function useCart() {
  const [cartItems, setCartItems] = useState<CartItem[]>([]);

  const addToCart = (charm: Charm) => {
    setCartItems(prev => {
      const existing = prev.find(item => item.charm.id === charm.id);
      if (existing) {
        return prev.map(item =>
          item.charm.id === charm.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { charm, quantity: 1 }];
    });
  };

  const removeFromCart = (charmId: string) => {
    setCartItems(prev => prev.filter(item => item.charm.id !== charmId));
  };

  const updateQuantity = (charmId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(charmId);
      return;
    }
    setCartItems(prev =>
      prev.map(item =>
        item.charm.id === charmId ? { ...item, quantity } : item
      )
    );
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
