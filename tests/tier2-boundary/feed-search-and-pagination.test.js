import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  compareTransactionsByDateDesc,
  formatGroupDisplayDate,
  sliceGroupedTransactionsByBudget
} from '../../src/utils/transactionDates.ts';

describe('Tier 2: Feed Search Sorting, Header Caching & Day-Group Pagination', () => {
  it('should sort canonical ISO dates descending with createdAt tie-breakers and zero Date allocations (#7A)', () => {
    const items = [
      { id: '1', date: '2026-10-01', createdAt: 100 },
      { id: '2', date: '2026-10-15', createdAt: 200 },
      { id: '3', date: '2026-10-15', createdAt: 500 },
      { id: '4', date: '2025-12-31', createdAt: 999 }
    ];

    const OrigDate = globalThis.Date;
    let dateConstructs = 0;
    globalThis.Date = new Proxy(OrigDate, {
      construct(target, args) {
        dateConstructs++;
        return new target(...args);
      }
    });

    try {
      const sorted = [...items].sort(compareTransactionsByDateDesc);
      assert.deepEqual(sorted.map(x => x.id), ['3', '2', '1', '4']);
      assert.equal(dateConstructs, 0, 'Canonical ISO sort must not allocate Date objects');
    } finally {
      globalThis.Date = OrigDate;
    }
  });

  it('should fall back safely when sorting malformed or non-ISO dates (#7A)', () => {
    const items = [
      { id: 'bad', date: 'not-a-date', createdAt: 10 },
      { id: 'iso', date: '2026-10-10', createdAt: 5 },
      { id: 'alt', date: 'October 20, 2026', createdAt: 1 }
    ];
    const sorted = [...items].sort(compareTransactionsByDateDesc);
    assert.deepEqual(sorted.map(x => x.id), ['alt', 'iso', 'bad']);
  });

  it('should format and cache group header dates safely without throwing on malformed input (#7A)', () => {
    assert.equal(formatGroupDisplayDate('2026-10-28'), 'Oct 28, 2026');
    assert.equal(formatGroupDisplayDate('2026-10-28'), 'Oct 28, 2026');
    assert.equal(formatGroupDisplayDate('invalid-date'), 'invalid-date');
    assert.equal(formatGroupDisplayDate(''), '');
    assert.equal(formatGroupDisplayDate('2026-xx-yy'), '2026-xx-yy');
  });

  it('should slice grouped transactions strictly on complete day boundaries (#1B)', () => {
    const empty = sliceGroupedTransactionsByBudget([], 60);
    assert.deepEqual(empty, {
      visibleGroups: [],
      visibleTxCount: 0,
      totalTxCount: 0,
      remainingTxCount: 0
    });

    const groups = [
      { date: '2026-10-03', items: [1, 2, 3, 4] },
      { date: '2026-10-02', items: [5, 6, 7] },
      { date: '2026-10-01', items: [8, 9] }
    ];

    // Budget 2 still includes full first day (4 items, never splits a day)
    const page1 = sliceGroupedTransactionsByBudget(groups, 2);
    assert.equal(page1.visibleGroups.length, 1);
    assert.equal(page1.visibleTxCount, 4);
    assert.equal(page1.totalTxCount, 9);
    assert.equal(page1.remainingTxCount, 5);

    // Budget 5 includes first 2 days (7 items)
    const page2 = sliceGroupedTransactionsByBudget(groups, 5);
    assert.equal(page2.visibleGroups.length, 2);
    assert.equal(page2.visibleTxCount, 7);
    assert.equal(page2.remainingTxCount, 2);

    // Budget 10 includes everything
    const all = sliceGroupedTransactionsByBudget(groups, 10);
    assert.equal(all.visibleGroups.length, 3);
    assert.equal(all.visibleTxCount, 9);
    assert.equal(all.remainingTxCount, 0);
  });

  it('should enforce GPU-safe feed card styling, useLocalDateKey, and useDeferredValue invariants (#1B, #3A, #7A)', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('feed-tx-card'), 'Feed rows must use GPU-safe .feed-tx-card class');
    assert.ok(appSrc.includes('feed-day-group'), 'Day groups must use .feed-day-group for content-visibility');
    assert.ok(appSrc.includes('useLocalDateKey()'), 'App must use day-granularity useLocalDateKey()');
    assert.ok(appSrc.includes('useDeferredValue(searchQuery)'), 'App must defer searchQuery filtering');
    assert.equal(appSrc.includes('useLiveTicker('), false, 'Root App must not subscribe to 60s useLiveTicker');

    const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const feedCardBlock = indexCss.match(/\.feed-tx-card\s*\{([^}]+)\}/);
    assert.ok(feedCardBlock, 'src/index.css must define .feed-tx-card');
    assert.equal(feedCardBlock[1].includes('backdrop-filter'), false, '.feed-tx-card must omit backdrop-filter');
    assert.ok(indexCss.includes('content-visibility: auto'), 'src/index.css must enable content-visibility: auto');

    const ruiCss = fs.readFileSync(path.resolve(process.cwd(), 'src/responsive-ui/responsive-ui.css'), 'utf8');
    const ruiFeedMatch = ruiCss.match(/html\[data-mode="responsive-ui"\]\s+\.feed-tx-card\s*\{([^}]+)\}/);
    assert.ok(ruiFeedMatch, 'responsive-ui.css must define .feed-tx-card');
    assert.equal(ruiFeedMatch[1].includes('backdrop-filter'), false, 'Responsive UI .feed-tx-card must omit backdrop-filter');
  });
});
