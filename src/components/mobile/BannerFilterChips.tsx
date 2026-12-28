import React from 'react';
import { Plus } from 'lucide-react';
import type { Banner, Transaction } from '../../types/expense';
import { ColorDot } from '../ui/ColorSwatchPicker';

interface BannerFilterChipsProps {
  banners: Banner[];
  selectedBannerFilter: string;
  onSelectBanner: (bannerId: string) => void;
  transactions: Transaction[];
  bannerCounts?: Map<string, number>;
  totalCount?: number;
  onManageBanners?: () => void;
}

export const BannerFilterChips: React.FC<BannerFilterChipsProps> = ({
  banners,
  selectedBannerFilter,
  onSelectBanner,
  transactions,
  bannerCounts,
  totalCount: totalCountProp,
  onManageBanners
}) => {
  const totalCount = totalCountProp ?? transactions.length;

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none select-none" role="group" aria-label="Filter by banner">
      {/* "All Banners" pill */}
      <button
        type="button"
        data-filter-pill="true"
        aria-pressed={selectedBannerFilter === 'all'}
        onClick={() => onSelectBanner('all')}
        className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
          selectedBannerFilter === 'all'
            ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-md ring-1 ring-[var(--accent)]'
            : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-secondary)]/40'
        }`}
      >
        <span>All Banners</span>
        <span className={`text-[11px] font-mono px-1 rounded-full ${
          selectedBannerFilter === 'all' ? 'bg-black/15 text-[var(--accent-fg)]' : 'opacity-70'
        }`}>
          {totalCount}
        </span>
      </button>

      {/* Individual Banners */}
      {banners.map((banner) => {
        const count = bannerCounts
          ? (bannerCounts.get(banner.id) ?? 0)
          : transactions.filter((t) => t.bannerIds?.includes(banner.id)).length;
        const isSelected = selectedBannerFilter === banner.id;

        return (
          <button
            key={banner.id}
            type="button"
            data-filter-pill="true"
            aria-pressed={isSelected}
            onClick={() => onSelectBanner(isSelected ? 'all' : banner.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
              isSelected
                ? 'shadow-md ring-2 ring-[var(--focus-ring)] text-white font-semibold'
                : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-secondary)]/40'
            }`}
            style={isSelected ? { backgroundColor: banner.color } : {}}
          >
            <ColorDot color={isSelected ? '#ffffff' : banner.color} className="w-2 h-2" />
            <span className="truncate max-w-[140px]">{banner.name}</span>
            <span className={`text-[11px] font-mono ${isSelected ? 'text-white/90' : 'opacity-70 font-semibold'}`}>
              {count}
            </span>
          </button>
        );
      })}

      {onManageBanners && (
        <button
          type="button"
          onClick={onManageBanners}
          aria-label="Manage banners"
          className="px-2.5 py-1.5 rounded-full border border-dashed border-[var(--input-border)] hover:border-[var(--accent)] text-xs text-[var(--accent-text,var(--accent))] flex items-center gap-1 shrink-0 cursor-pointer"
          title="Manage Banners"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          <span>Edit</span>
        </button>
      )}
    </div>
  );
};
