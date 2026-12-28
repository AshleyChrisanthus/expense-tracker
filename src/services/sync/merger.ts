import type { Transaction, PaymentMode, Banner } from '../../types/expense';
import type { DecryptedSyncPayload, SyncDelta, SyncTombstone } from './types';

const TOMBSTONE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function pruneTombstones(tombstones: SyncTombstone[]): SyncTombstone[] {
  const cutoff = Date.now() - TOMBSTONE_MAX_AGE_MS;
  return tombstones.filter((t) => {
    const time = new Date(t.deletedAt).getTime();
    return !isNaN(time) && time > cutoff;
  });
}

function areStringArraysEqual(a?: string[], b?: string[]): boolean {
  const lenA = a ? a.length : 0;
  const lenB = b ? b.length : 0;
  if (lenA !== lenB) return false;
  if (lenA === 0) return true;
  for (let i = 0; i < lenA; i++) {
    if (a![i] !== b![i]) return false;
  }
  return true;
}

function areTransactionsEqual(a: Transaction, b: Transaction): boolean {
  return (
    a.id === b.id &&
    a.date === b.date &&
    a.amount === b.amount &&
    a.type === b.type &&
    a.paymentModeId === b.paymentModeId &&
    a.toPaymentModeId === b.toPaymentModeId &&
    a.fee === b.fee &&
    a.category === b.category &&
    a.description === b.description &&
    a.notes === b.notes &&
    a.status === b.status &&
    a.recurrence === b.recurrence &&
    a.recurrenceDayOfWeek === b.recurrenceDayOfWeek &&
    a.recurrenceDayOfMonth === b.recurrenceDayOfMonth &&
    a.nextDueDate === b.nextDueDate &&
    a.isVariableAmount === b.isVariableAmount &&
    a.descriptionTemplate === b.descriptionTemplate &&
    areStringArraysEqual(a.bannerIds, b.bannerIds) &&
    a.createdAt === b.createdAt &&
    a.updatedAt === b.updatedAt
  );
}

function arePaymentModesEqual(a: PaymentMode, b: PaymentMode): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.icon === b.icon &&
    a.color === b.color &&
    a.isSystem === b.isSystem &&
    a.updatedAt === b.updatedAt
  );
}

function areBannersEqual(a: Banner, b: Banner): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.color === b.color &&
    a.createdAt === b.createdAt &&
    a.updatedAt === b.updatedAt
  );
}

function areTombstoneListsEqual(a: SyncTombstone[], b: SyncTombstone[]): boolean {
  const mapA = new Map<string, string>();
  for (const t of a) {
    if (t && t.id) mapA.set(`${t.type}:${t.id}`, t.deletedAt);
  }
  const mapB = new Map<string, string>();
  for (const t of b) {
    if (t && t.id) mapB.set(`${t.type}:${t.id}`, t.deletedAt);
  }
  if (mapA.size !== mapB.size) return false;
  for (const [key, val] of mapA.entries()) {
    if (mapB.get(key) !== val) return false;
  }
  return true;
}

export function mergeSyncPayload(
  localTransactions: Transaction[],
  localPaymentModes: PaymentMode[],
  localCategories: string[],
  localBanners: Banner[],
  localTombstones: SyncTombstone[],
  remotePayload: DecryptedSyncPayload
): {
  mergedTransactions: Transaction[];
  mergedPaymentModes: PaymentMode[];
  mergedCategories: string[];
  mergedBanners: Banner[];
  mergedTombstones: SyncTombstone[];
  hasChanges: boolean;
  remoteNeedsUpdate: boolean;
  delta: SyncDelta;
} {
  const remoteTransactions = remotePayload.transactions || [];
  const remotePaymentModes = remotePayload.paymentModes || [];
  const remoteCategories = remotePayload.categories || [];
  const remoteBanners = remotePayload.banners || [];
  const remoteTombstones = remotePayload.tombstones || [];

  // 1. Merge and prune tombstones
  const tombstoneMap = new Map<string, SyncTombstone>();

  for (const t of [...localTombstones, ...remoteTombstones]) {
    if (!t || !t.id) continue;
    const existing = tombstoneMap.get(t.id);
    if (!existing) {
      tombstoneMap.set(t.id, t);
    } else {
      const existingTime = new Date(existing.deletedAt).getTime();
      const newTime = new Date(t.deletedAt).getTime();
      if (newTime > existingTime) {
        tombstoneMap.set(t.id, t);
      }
    }
  }

  const mergedTombstones = pruneTombstones(Array.from(tombstoneMap.values()));
  const activeTombstoneLookup = new Map<string, number>();
  for (const t of mergedTombstones) {
    activeTombstoneLookup.set(t.id, new Date(t.deletedAt).getTime());
  }

  // 2. Merge Transactions (LWW with updatedAt / createdAt)
  const txMap = new Map<string, Transaction>();

  const processTx = (tx: Transaction) => {
    if (!tx || !tx.id) return;
    const txTime = tx.updatedAt || tx.createdAt || (tx.date ? new Date(tx.date).getTime() : 0);
    const deletedTime = activeTombstoneLookup.get(tx.id);

    if (deletedTime && deletedTime >= txTime) {
      return;
    }

    if (!txMap.has(tx.id)) {
      txMap.set(tx.id, tx);
    } else {
      const current = txMap.get(tx.id)!;
      const currentTime = current.updatedAt || current.createdAt || (current.date ? new Date(current.date).getTime() : 0);
      if (txTime >= currentTime) {
        txMap.set(tx.id, tx);
      }
    }
  };

  for (const tx of localTransactions) processTx(tx);
  for (const tx of remoteTransactions) processTx(tx);

  const mergedTransactions = Array.from(txMap.values());

  // 3. Merge Payment Modes
  const modeMap = new Map<string, PaymentMode>();

  const processMode = (mode: PaymentMode) => {
    if (!mode || !mode.id) return;
    const modeTime = mode.updatedAt || 0;
    const deletedTime = activeTombstoneLookup.get(mode.id);

    if (deletedTime && deletedTime >= modeTime && !mode.isSystem) {
      return;
    }

    if (!modeMap.has(mode.id)) {
      modeMap.set(mode.id, mode);
    } else {
      const current = modeMap.get(mode.id)!;
      const currentTime = current.updatedAt || 0;
      if (modeTime >= currentTime) {
        modeMap.set(mode.id, { ...current, ...mode });
      }
    }
  };

  for (const m of localPaymentModes) processMode(m);
  for (const m of remotePaymentModes) processMode(m);

  const mergedPaymentModes = Array.from(modeMap.values());

  // 4. Merge Categories
  const categorySet = new Set<string>();
  const addCategory = (cat: string) => {
    if (!cat || !cat.trim()) return;
    const trimmed = cat.trim();
    if (activeTombstoneLookup.has(trimmed.toLowerCase())) return;
    categorySet.add(trimmed);
  };

  for (const c of localCategories) addCategory(c);
  for (const c of remoteCategories) addCategory(c);
  for (const tx of mergedTransactions) {
    if (tx.category) addCategory(tx.category);
  }

  const mergedCategories = Array.from(categorySet);

  // 5. Merge Banners
  const bannerMap = new Map<string, Banner>();

  const processBanner = (b: Banner) => {
    if (!b || !b.id) return;
    const bTime = b.updatedAt || b.createdAt || 0;
    const deletedTime = activeTombstoneLookup.get(b.id);

    if (deletedTime && deletedTime >= bTime) {
      return;
    }

    if (!bannerMap.has(b.id)) {
      bannerMap.set(b.id, b);
    } else {
      const current = bannerMap.get(b.id)!;
      const currentTime = current.updatedAt || current.createdAt || 0;
      if (bTime >= currentTime) {
        bannerMap.set(b.id, { ...current, ...b });
      }
    }
  };

  for (const b of localBanners) processBanner(b);
  for (const b of remoteBanners) processBanner(b);

  const mergedBanners = Array.from(bannerMap.values());

  // 6. Compute ID-based local delta (order-independent)
  const localTxMap = new Map<string, Transaction>();
  for (const tx of localTransactions) {
    if (tx && tx.id) localTxMap.set(tx.id, tx);
  }
  const upsertTransactions: Transaction[] = [];
  for (const tx of mergedTransactions) {
    const loc = localTxMap.get(tx.id);
    if (!loc || !areTransactionsEqual(loc, tx)) {
      upsertTransactions.push(tx);
    }
  }
  const deleteTransactionIds: string[] = [];
  for (const id of localTxMap.keys()) {
    if (!txMap.has(id)) deleteTransactionIds.push(id);
  }

  const localModeMap = new Map<string, PaymentMode>();
  for (const m of localPaymentModes) {
    if (m && m.id) localModeMap.set(m.id, m);
  }
  const upsertPaymentModes: PaymentMode[] = [];
  for (const m of mergedPaymentModes) {
    const loc = localModeMap.get(m.id);
    if (!loc || !arePaymentModesEqual(loc, m)) {
      upsertPaymentModes.push(m);
    }
  }
  const deletePaymentModeIds: string[] = [];
  for (const id of localModeMap.keys()) {
    if (!modeMap.has(id)) deletePaymentModeIds.push(id);
  }

  const localBannerMap = new Map<string, Banner>();
  for (const b of localBanners) {
    if (b && b.id) localBannerMap.set(b.id, b);
  }
  const upsertBanners: Banner[] = [];
  for (const b of mergedBanners) {
    const loc = localBannerMap.get(b.id);
    if (!loc || !areBannersEqual(loc, b)) {
      upsertBanners.push(b);
    }
  }
  const deleteBannerIds: string[] = [];
  for (const id of localBannerMap.keys()) {
    if (!bannerMap.has(id)) deleteBannerIds.push(id);
  }

  const localCatSet = new Set(localCategories);
  const upsertCategories = mergedCategories.filter(c => !localCatSet.has(c));
  const deleteCategoryIds = localCategories.filter(c => !categorySet.has(c));

  const delta: SyncDelta = {
    upsertTransactions,
    deleteTransactionIds,
    upsertPaymentModes,
    deletePaymentModeIds,
    upsertCategories,
    deleteCategoryIds,
    upsertBanners,
    deleteBannerIds
  };

  const hasLocalDelta =
    upsertTransactions.length > 0 ||
    deleteTransactionIds.length > 0 ||
    upsertPaymentModes.length > 0 ||
    deletePaymentModeIds.length > 0 ||
    upsertCategories.length > 0 ||
    deleteCategoryIds.length > 0 ||
    upsertBanners.length > 0 ||
    deleteBannerIds.length > 0;

  const localTombstonesChanged = !areTombstoneListsEqual(localTombstones, mergedTombstones);

  // 7. Compute order-independent remote parity (remoteNeedsUpdate)
  const remoteTxMap = new Map<string, Transaction>();
  for (const tx of remoteTransactions) {
    if (tx && tx.id) remoteTxMap.set(tx.id, tx);
  }
  const remoteTxChanged =
    remoteTxMap.size !== txMap.size ||
    mergedTransactions.some(tx => {
      const rem = remoteTxMap.get(tx.id);
      return !rem || !areTransactionsEqual(rem, tx);
    });

  const remoteModeMap = new Map<string, PaymentMode>();
  for (const m of remotePaymentModes) {
    if (m && m.id) remoteModeMap.set(m.id, m);
  }
  const remoteModesChanged =
    remoteModeMap.size !== modeMap.size ||
    mergedPaymentModes.some(m => {
      const rem = remoteModeMap.get(m.id);
      return !rem || !arePaymentModesEqual(rem, m);
    });

  const remoteBannerMap = new Map<string, Banner>();
  for (const b of remoteBanners) {
    if (b && b.id) remoteBannerMap.set(b.id, b);
  }
  const remoteBannersChanged =
    remoteBannerMap.size !== bannerMap.size ||
    mergedBanners.some(b => {
      const rem = remoteBannerMap.get(b.id);
      return !rem || !areBannersEqual(rem, b);
    });

  const remoteCatSet = new Set(remoteCategories.filter(Boolean).map(c => c.trim()));
  const remoteCategoriesChanged =
    remoteCatSet.size !== categorySet.size ||
    mergedCategories.some(c => !remoteCatSet.has(c));

  const remoteTombstonesChanged = !areTombstoneListsEqual(remoteTombstones, mergedTombstones);

  return {
    mergedTransactions,
    mergedPaymentModes,
    mergedCategories,
    mergedBanners,
    mergedTombstones,
    hasChanges: hasLocalDelta || localTombstonesChanged,
    remoteNeedsUpdate:
      remoteTxChanged ||
      remoteModesChanged ||
      remoteBannersChanged ||
      remoteCategoriesChanged ||
      remoteTombstonesChanged,
    delta
  };
}
