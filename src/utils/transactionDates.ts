import type { Transaction } from '../types/expense';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DISPLAY_DATE_CACHE = 5000;

const groupDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

const displayDateCache = new Map<string, string>();

/**
 * Descending date comparator that avoids Date allocations for canonical YYYY-MM-DD strings.
 * Breaks ties with createdAt descending and falls back safely to Date.parse for non-ISO dates.
 */
export function compareTransactionsByDateDesc(
  a: Pick<Transaction, 'date' | 'createdAt'>,
  b: Pick<Transaction, 'date' | 'createdAt'>
): number {
  const dateA = a.date || '';
  const dateB = b.date || '';

  if (ISO_DATE_RE.test(dateA) && ISO_DATE_RE.test(dateB)) {
    if (dateA !== dateB) {
      return dateB < dateA ? -1 : 1;
    }
    return (b.createdAt || 0) - (a.createdAt || 0);
  }

  const timeA = Date.parse(dateA);
  const timeB = Date.parse(dateB);
  const safeA = Number.isNaN(timeA) ? 0 : timeA;
  const safeB = Number.isNaN(timeB) ? 0 : timeB;
  if (safeA !== safeB) {
    return safeB - safeA;
  }
  return (b.createdAt || 0) - (a.createdAt || 0);
}

/**
 * Format a YYYY-MM-DD group header date (e.g. "Oct 28, 2026") using a single cached
 * Intl.DateTimeFormat instance and a bounded lookup cache.
 * Returns the original string safely if malformed so Intl never throws RangeError.
 */
export function formatGroupDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const cached = displayDateCache.get(dateStr);
  if (cached !== undefined) return cached;

  let formatted = dateStr;
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    const day = parseInt(parts[2], 10);
    if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
      const dObj = new Date(year, month - 1, day);
      if (!Number.isNaN(dObj.getTime())) {
        formatted = groupDateFormatter.format(dObj);
      }
    }
  }

  if (displayDateCache.size >= MAX_DISPLAY_DATE_CACHE) {
    displayDateCache.clear();
  }
  displayDateCache.set(dateStr, formatted);
  return formatted;
}

/**
 * Slice date-grouped transactions on complete day boundaries so a day group is never split.
 * Always includes at least one full day group when groups is non-empty.
 */
export function sliceGroupedTransactionsByBudget<T extends { items: unknown[] }>(
  groups: T[],
  txBudget: number
): {
  visibleGroups: T[];
  visibleTxCount: number;
  totalTxCount: number;
  remainingTxCount: number;
} {
  let totalTxCount = 0;
  for (let i = 0; i < groups.length; i++) {
    totalTxCount += groups[i].items.length;
  }

  if (groups.length === 0) {
    return {
      visibleGroups: [],
      visibleTxCount: 0,
      totalTxCount: 0,
      remainingTxCount: 0
    };
  }

  const budget = Math.max(1, txBudget);
  const visibleGroups: T[] = [];
  let visibleTxCount = 0;

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (i > 0 && visibleTxCount >= budget) {
      break;
    }
    visibleGroups.push(group);
    visibleTxCount += group.items.length;
  }

  return {
    visibleGroups,
    visibleTxCount,
    totalTxCount,
    remainingTxCount: Math.max(0, totalTxCount - visibleTxCount)
  };
}
