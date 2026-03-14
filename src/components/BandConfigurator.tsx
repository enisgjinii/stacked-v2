import { useState } from 'react';
import { ShoppingCart, X } from 'lucide-react';
import { Scene3D } from './Scene3D';
import { CharmSelector } from './CharmSelector';
import { YourSetPanel } from './YourSetPanel';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { useCharms } from '../hooks/useCharms';
import { useCart } from '../hooks/useCart';
import type { SlotCharm, Charm } from '../types/database';
import { formatMoney, pickCurrencyCode } from '../lib/money';

export function BandConfigurator() {
  const { charms, loading } = useCharms();
  const { cartItems, addToCart, removeFromCart, updateQuantity, total, itemCount } = useCart();
  const catalogCurrencyCode = pickCurrencyCode(
    charms.find((charm) => charm.currency_code)?.currency_code,
  );
  const cartCurrencyCode = pickCurrencyCode(
    cartItems.find((item) => item.charm.currency_code)?.charm.currency_code,
    catalogCurrencyCode,
  );

  const [slots, setSlots] = useState<SlotCharm[]>(
    Array.from({ length: 6 }, (_, i) => ({ position: i, charm: null }))
  );
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [showCharmSelector, setShowCharmSelector] = useState(false);
  const [showCart, setShowCart] = useState(false);

  const handleSlotClick = (position: number) => {
    setSelectedSlot(position);
    setShowCharmSelector(true);
  };

  const handleSelectCharm = (charm: Charm) => {
    if (selectedSlot !== null) {
      setSlots(prev =>
        prev.map(slot =>
          slot.position === selectedSlot ? { ...slot, charm } : slot
        )
      );
    }
    setShowCharmSelector(false);
    setSelectedSlot(null);
  };

  const handleRemoveCharm = (position: number) => {
    setSlots(prev =>
      prev.map(slot =>
        slot.position === position ? { ...slot, charm: null } : slot
      )
    );
    if (selectedSlot === position) {
      setSelectedSlot(null);
    }
  };

  const handleAddAllToCart = () => {
    slots.forEach(slot => {
      if (slot.charm) {
        addToCart(slot.charm);
      }
    });
    setShowCart(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center">
        <div className="text-white text-xl">Loading charms...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      <header className="bg-white shadow-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900">
            Whoop Band Configurator
          </h1>
          <button
            onClick={() => setShowCart(!showCart)}
            className="relative p-3 bg-blue-500 text-white rounded-full hover:bg-blue-600 transition-colors shadow-lg"
          >
            <ShoppingCart className="w-6 h-6" />
            {itemCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center">
                {itemCount}
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 md:py-8">
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <div className="bg-white rounded-lg shadow-lg overflow-hidden">
              <div className="h-[400px] md:h-[600px]">
                <RenderErrorBoundary
                  fallback={
                    <div className="w-full h-full bg-gray-100 flex items-center justify-center px-4 text-center">
                      <p className="text-gray-700">3D preview is unavailable in this browser. You can still configure your set using the panel on the right.</p>
                    </div>
                  }
                >
                  <Scene3D
                    slots={slots}
                    onSlotClick={handleSlotClick}
                    selectedSlot={selectedSlot}
                  />
                </RenderErrorBoundary>
              </div>
              <div className="p-4 bg-gradient-to-r from-blue-500 to-blue-600 text-white">
                <p className="text-sm md:text-base">
                  <strong>Tip:</strong> Click on the slot markers on the band to add or change charms. Rotate the view by dragging.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-1">
            <YourSetPanel
              slots={slots}
              onSlotClick={handleSlotClick}
              onRemoveCharm={handleRemoveCharm}
              onAddToCart={handleAddAllToCart}
              selectedSlot={selectedSlot}
              currencyCode={catalogCurrencyCode}
            />
          </div>
        </div>
      </main>

      {showCharmSelector && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <CharmSelector
            charms={charms}
            onSelectCharm={handleSelectCharm}
            selectedSlot={selectedSlot}
            currencyCode={catalogCurrencyCode}
            onClose={() => {
              setShowCharmSelector(false);
              setSelectedSlot(null);
            }}
          />
        </div>
      )}

      {showCart && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gradient-to-r from-green-500 to-green-600">
              <h2 className="text-xl font-bold text-white">Shopping Cart</h2>
              <button
                onClick={() => setShowCart(false)}
                className="p-2 hover:bg-green-700 rounded-full transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {cartItems.length === 0 ? (
                <div className="text-center py-12">
                  <p className="text-gray-500">Your cart is empty</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {cartItems.map(item => (
                    <div key={item.charm.id} className="border border-gray-200 rounded-lg p-3 flex items-center gap-3">
                      <img
                        src={item.charm.thumbnail_url}
                        alt={item.charm.name}
                        onError={(event) => {
                          const img = event.currentTarget;
                          img.onerror = null;
                          img.src = '/images/logo.png';
                        }}
                        className="w-16 h-16 object-cover rounded"
                      />
                      <div className="flex-1">
                        <h3 className="font-semibold text-gray-900">{item.charm.name}</h3>
                        <p className="text-sm text-gray-600">{formatMoney(item.charm.price, cartCurrencyCode)} each</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => updateQuantity(item.charm.id, item.quantity - 1)}
                          className="w-8 h-8 bg-gray-200 rounded hover:bg-gray-300"
                        >
                          -
                        </button>
                        <span className="w-8 text-center font-semibold">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.charm.id, item.quantity + 1)}
                          className="w-8 h-8 bg-gray-200 rounded hover:bg-gray-300"
                        >
                          +
                        </button>
                      </div>
                      <button
                        onClick={() => removeFromCart(item.charm.id)}
                        className="p-2 text-red-500 hover:bg-red-50 rounded"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-200 space-y-3">
              <div className="flex justify-between items-center text-lg">
                <span className="font-semibold">Total:</span>
                <span className="font-bold text-2xl">{formatMoney(total, cartCurrencyCode)}</span>
              </div>
              <button
                disabled={cartItems.length === 0}
                className={`w-full py-3 rounded-lg font-bold text-white transition-all ${
                  cartItems.length > 0
                    ? 'bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700'
                    : 'bg-gray-300 cursor-not-allowed'
                }`}
              >
                Checkout with Shopify
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
