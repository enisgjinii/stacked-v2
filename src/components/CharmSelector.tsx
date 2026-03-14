import { useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Charm } from '../types/database';
import { formatMoney, pickCurrencyCode } from '../lib/money';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { CharmModelThumbnail } from './CharmModelThumbnail';

interface CharmSelectorProps {
  charms: Charm[];
  onSelectCharm: (charm: Charm) => void;
  selectedSlot: number | null;
  onClose: () => void;
  currencyCode?: string | null;
}

export function CharmSelector({ charms, onSelectCharm, selectedSlot, onClose, currencyCode }: CharmSelectorProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const resolvedCurrencyCode = pickCurrencyCode(
    currencyCode,
    charms.find((charm) => charm.currency_code)?.currency_code,
  );

  const categories = ['all', ...Array.from(new Set(charms.map(c => c.category)))];

  const filteredCharms = charms.filter(charm => {
    const matchesSearch = charm.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         charm.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'all' || charm.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col">
      <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-gradient-to-r from-blue-500 to-blue-600">
        <h2 className="text-xl font-bold text-white">
          Select Charm {selectedSlot !== null && `for Slot ${selectedSlot + 1}`}
        </h2>
        <button
          onClick={onClose}
          className="p-2 hover:bg-blue-700 rounded-full transition-colors"
        >
          <X className="w-5 h-5 text-white" />
        </button>
      </div>

      <div className="p-4 border-b border-gray-200 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input
            type="text"
            placeholder="Search charms..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>

        <div className="flex gap-2 flex-wrap">
          {categories.map(category => (
            <button
              key={category}
              onClick={() => setSelectedCategory(category)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                selectedCategory === category
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
              }`}
            >
              {category.charAt(0).toUpperCase() + category.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {filteredCharms.map(charm => (
            <button
              key={charm.id}
              onClick={() => onSelectCharm(charm)}
              className="group relative bg-white border-2 border-gray-200 rounded-lg overflow-hidden hover:border-blue-500 transition-all hover:shadow-lg hover:-translate-y-0.5"
            >
              <div className="aspect-square bg-gradient-to-br from-slate-50 via-white to-slate-100 relative overflow-hidden">
                <div className="absolute inset-0 group-hover:scale-105 transition-transform duration-500">
                  <RenderErrorBoundary
                    fallback={
                      <div className="w-full h-full flex items-center justify-center text-gray-500 text-xs font-medium px-3 text-center">
                        3D preview unavailable
                      </div>
                    }
                  >
                    <CharmModelThumbnail modelUrl={charm.model_url} />
                  </RenderErrorBoundary>
                </div>
                <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white/80 to-transparent pointer-events-none" />
              </div>
              <div className="p-3">
                <h3 className="font-semibold text-gray-900 text-sm mb-1">{charm.name}</h3>
                <p className="text-blue-600 font-bold text-lg">{formatMoney(charm.price, resolvedCurrencyCode)}</p>
              </div>
              <div className="absolute top-2 right-2 bg-blue-500 text-white px-2 py-1 rounded-full text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                Select
              </div>
            </button>
          ))}
        </div>

        {filteredCharms.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">No charms found matching your criteria</p>
          </div>
        )}
      </div>
    </div>
  );
}
