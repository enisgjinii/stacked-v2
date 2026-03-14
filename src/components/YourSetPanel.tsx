import { Trash2, Plus, ShoppingCart } from 'lucide-react';
import type { SlotCharm } from '../types/database';
import { formatMoney, pickCurrencyCode } from '../lib/money';

interface YourSetPanelProps {
  slots: SlotCharm[];
  onSlotClick: (position: number) => void;
  onRemoveCharm: (position: number) => void;
  onAddToCart: () => void;
  selectedSlot: number | null;
  currencyCode?: string | null;
}

export function YourSetPanel({
  slots,
  onSlotClick,
  onRemoveCharm,
  onAddToCart,
  selectedSlot,
  currencyCode,
}: YourSetPanelProps) {
  const filledSlots = slots.filter(slot => slot.charm !== null);
  const totalPrice = filledSlots.reduce((sum, slot) => sum + (slot.charm?.price || 0), 0);
  const resolvedCurrencyCode = pickCurrencyCode(
    currencyCode,
    filledSlots.find((slot) => slot.charm?.currency_code)?.charm?.currency_code,
  );

  return (
    <div className="bg-white rounded-lg shadow-lg p-4 md:p-6">
      <h2 className="text-2xl font-bold text-gray-900 mb-4">Your Set</h2>

      <div className="space-y-3 mb-6">
        {slots.map((slot) => (
          <div
            key={slot.position}
            className={`border-2 rounded-lg p-3 transition-all ${
              selectedSlot === slot.position
                ? 'border-blue-500 bg-blue-50'
                : slot.charm
                ? 'border-green-200 bg-green-50'
                : 'border-gray-200 bg-gray-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 flex-1">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                  selectedSlot === slot.position
                    ? 'bg-blue-500 text-white'
                    : slot.charm
                    ? 'bg-green-500 text-white'
                    : 'bg-gray-300 text-gray-600'
                }`}>
                  {slot.position + 1}
                </div>
                {slot.charm ? (
                  <div className="flex-1">
                    <p className="font-semibold text-gray-900">{slot.charm.name}</p>
                    <p className="text-sm text-green-600 font-medium">{formatMoney(slot.charm.price, resolvedCurrencyCode)}</p>
                  </div>
                ) : (
                  <p className="text-gray-500 italic">Empty slot</p>
                )}
              </div>
              <div className="flex gap-2">
                {slot.charm ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveCharm(slot.position);
                    }}
                    className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                    aria-label="Remove charm"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    onClick={() => onSlotClick(slot.position)}
                    className="p-2 text-blue-500 hover:bg-blue-50 rounded-lg transition-colors"
                    aria-label="Add charm"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t-2 border-gray-200 pt-4 space-y-3">
        <div className="flex justify-between items-center text-lg">
          <span className="font-semibold text-gray-700">Total:</span>
          <span className="font-bold text-gray-900 text-xl">{formatMoney(totalPrice, resolvedCurrencyCode)}</span>
        </div>

        <button
          onClick={onAddToCart}
          disabled={filledSlots.length === 0}
          className={`w-full py-3 rounded-lg font-bold text-white transition-all flex items-center justify-center gap-2 ${
            filledSlots.length > 0
              ? 'bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 shadow-md hover:shadow-lg'
              : 'bg-gray-300 cursor-not-allowed'
          }`}
        >
          <ShoppingCart className="w-5 h-5" />
          Add to Cart ({filledSlots.length} {filledSlots.length === 1 ? 'charm' : 'charms'})
        </button>

        {filledSlots.length === 0 && (
          <p className="text-center text-sm text-gray-500">
            Click on empty slots to add charms
          </p>
        )}
      </div>
    </div>
  );
}
