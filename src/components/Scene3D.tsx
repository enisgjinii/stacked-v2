import type { SlotCharm } from '../types/database';

interface Scene3DProps {
  slots: SlotCharm[];
  onSlotClick: (position: number) => void;
  selectedSlot: number | null;
}

export function Scene3D({ slots, onSlotClick, selectedSlot }: Scene3DProps) {
  return (
    <div className="w-full h-full bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center">
      <div className="relative w-[320px] h-[320px] sm:w-[420px] sm:h-[420px]">
        <div className="absolute inset-8 rounded-full border-[22px] border-gray-700" />

        {slots.map((slot) => {
          const angle = (slot.position / slots.length) * Math.PI * 2 - Math.PI / 2;
          const radius = 42;
          const x = 50 + Math.cos(angle) * radius;
          const y = 50 + Math.sin(angle) * radius;
          const isSelected = selectedSlot === slot.position;

          return (
            <button
              key={slot.position}
              onClick={() => onSlotClick(slot.position)}
              style={{ left: `${x}%`, top: `${y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full border-2 transition-all ${
                isSelected
                  ? 'bg-blue-500 border-blue-300 scale-110'
                  : slot.charm
                  ? 'bg-green-500 border-green-300'
                  : 'bg-gray-500 border-gray-300'
              }`}
              title={`Slot ${slot.position + 1}`}
            >
              <span className="text-xs font-bold text-white">{slot.position + 1}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
