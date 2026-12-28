import Dexie, { type Table } from 'dexie';
import type { Transaction, PaymentMode, ExpenseDataState, Banner } from '../types/expense';
import type { SyncDelta } from '../services/sync/types';
import { 
  DEFAULT_PAYMENT_MODES, 
  DEFAULT_CATEGORIES, 
  INITIAL_TRANSACTIONS,
  ensureDefaultRecurringTemplates
} from '../utils/storage';

export interface SettingItem {
  key: string;
  value: any;
}

export interface CategoryItem {
  id: string;
  name: string;
}

// No prepopulated banners: users create their own (or restore them from a backup)
export const DEFAULT_BANNERS: Banner[] = [];

export class ExpenseDB extends Dexie {
  transactions!: Table<Transaction, string>;
  paymentModes!: Table<PaymentMode, string>;
  categories!: Table<CategoryItem, string>;
  banners!: Table<Banner, string>;
  settings!: Table<SettingItem, string>;

  constructor() {
    super('GlassExpenseTrackerDB');
    this.version(1).stores({
      transactions: 'id, date, type, paymentModeId, toPaymentModeId, category, status, createdAt',
      paymentModes: 'id, name, isSystem',
      categories: 'id, name',
      settings: 'key'
    });
    this.version(2).stores({
      transactions: 'id, date, type, paymentModeId, toPaymentModeId, category, status, createdAt, *bannerIds',
      paymentModes: 'id, name, isSystem',
      categories: 'id, name',
      banners: 'id, name, color, createdAt',
      settings: 'key'
    });
  }

  // Prepopulate default settings on fresh installation using 1 readonly tx (+ 1 readwrite tx only when seeding is needed)
  async initDatabase(): Promise<{
    transactions: Transaction[];
    paymentModes: PaymentMode[];
    categories: string[];
    banners: Banner[];
  }> {
    const [transactions, paymentModes, catItems, banners] = await this.transaction(
      'r',
      this.transactions,
      this.paymentModes,
      this.categories,
      this.banners,
      () =>
        Promise.all([
          this.transactions.orderBy('date').reverse().toArray(),
          this.paymentModes.toArray(),
          this.categories.toArray(),
          this.banners.toArray()
        ])
    );

    const needModes = paymentModes.length === 0 && DEFAULT_PAYMENT_MODES.length > 0;
    const needCats = catItems.length === 0 && DEFAULT_CATEGORIES.length > 0;
    const needBanners = banners.length === 0 && DEFAULT_BANNERS.length > 0;
    const needTxs = transactions.length === 0 && INITIAL_TRANSACTIONS.length > 0;

    if (needModes || needCats || needBanners || needTxs) {
      await this.transaction(
        'rw',
        this.transactions,
        this.paymentModes,
        this.categories,
        this.banners,
        async () => {
          if (needModes) {
            await this.paymentModes.bulkPut(DEFAULT_PAYMENT_MODES);
          }
          if (needCats) {
            await this.categories.bulkPut(DEFAULT_CATEGORIES.map(c => ({ id: c, name: c })));
          }
          if (needBanners) {
            await this.banners.bulkPut(DEFAULT_BANNERS);
          }
          if (needTxs) {
            await this.transactions.bulkPut(INITIAL_TRANSACTIONS);
          }
        }
      );
    }

    return {
      transactions: needTxs ? INITIAL_TRANSACTIONS : transactions,
      paymentModes: needModes ? DEFAULT_PAYMENT_MODES : paymentModes,
      categories: needCats
        ? DEFAULT_CATEGORIES
        : catItems.length > 0
          ? catItems.map(c => c.name)
          : DEFAULT_CATEGORIES,
      banners: needBanners ? DEFAULT_BANNERS : banners.length > 0 ? banners : DEFAULT_BANNERS
    };
  }

  async getAllData(): Promise<ExpenseDataState> {
    const [transactions, paymentModes, catItems, banners] = await this.transaction(
      'r',
      this.transactions,
      this.paymentModes,
      this.categories,
      this.banners,
      () =>
        Promise.all([
          this.transactions.orderBy('date').reverse().toArray(),
          this.paymentModes.toArray(),
          this.categories.toArray(),
          this.banners.toArray()
        ])
    );

    const modifiedTemplates = ensureDefaultRecurringTemplates(transactions);
    if (modifiedTemplates.length > 0) {
      await this.transactions.bulkPut(modifiedTemplates);
    }

    return {
      version: 1,
      transactions,
      paymentModes,
      categories: catItems.map(c => c.name),
      banners: banners.length > 0 ? banners : DEFAULT_BANNERS
    };
  }

  async putTransaction(tx: Transaction): Promise<void> {
    await this.transactions.put(tx);
    // Ensure category exists
    if (tx.category) {
      await this.categories.put({ id: tx.category, name: tx.category });
    }
  }

  async deleteTransaction(id: string): Promise<void> {
    await this.transactions.delete(id);
  }

  async saveBanners(banners: Banner[]): Promise<void> {
    await this.transaction('rw', this.banners, async () => {
      await this.banners.clear();
      await this.banners.bulkPut(banners);
    });
  }

  async putBanner(banner: Banner): Promise<void> {
    await this.banners.put(banner);
  }

  async deleteBanner(bannerId: string): Promise<void> {
    await this.transaction('rw', this.banners, this.transactions, async () => {
      await this.banners.delete(bannerId);
      const matching = await this.transactions.where('bannerIds').equals(bannerId).toArray();
      if (matching.length > 0) {
        const now = Date.now();
        const updatedTxs = matching.map(tx => ({
          ...tx,
          bannerIds: (tx.bannerIds || []).filter(id => id !== bannerId),
          updatedAt: now
        }));
        await this.transactions.bulkPut(updatedTxs);
      }
    });
  }

  async savePaymentModes(modes: PaymentMode[]): Promise<void> {
    await this.transaction('rw', this.paymentModes, async () => {
      await this.paymentModes.clear();
      await this.paymentModes.bulkPut(modes);
    });
  }

  async saveCategories(categories: string[]): Promise<void> {
    await this.transaction('rw', this.categories, async () => {
      await this.categories.clear();
      await this.categories.bulkPut(categories.map(c => ({ id: c, name: c })));
    });
  }

  async renameCategory(oldName: string, newName: string): Promise<void> {
    if (oldName === newName) return;
    await this.transaction('rw', this.categories, this.transactions, async () => {
      await this.categories.delete(oldName);
      await this.categories.put({ id: newName, name: newName });
      const txsToUpdate = await this.transactions.where('category').equals(oldName).toArray();
      if (txsToUpdate.length > 0) {
        const now = Date.now();
        const updatedTxs = txsToUpdate.map(tx => ({
          ...tx,
          category: newName,
          updatedAt: now
        }));
        await this.transactions.bulkPut(updatedTxs);
      }
    });
  }

  async bulkAddTransactions(items: Transaction[]): Promise<void> {
    await this.transactions.bulkPut(items);
  }

  async applySyncDelta(delta: SyncDelta): Promise<void> {
    const hasChanges =
      delta.upsertTransactions.length > 0 ||
      delta.deleteTransactionIds.length > 0 ||
      delta.upsertPaymentModes.length > 0 ||
      delta.deletePaymentModeIds.length > 0 ||
      delta.upsertCategories.length > 0 ||
      delta.deleteCategoryIds.length > 0 ||
      delta.upsertBanners.length > 0 ||
      delta.deleteBannerIds.length > 0;

    if (!hasChanges) return;

    await this.transaction(
      'rw',
      this.transactions,
      this.paymentModes,
      this.categories,
      this.banners,
      async () => {
        if (delta.deleteTransactionIds.length > 0) {
          await this.transactions.bulkDelete(delta.deleteTransactionIds);
        }
        if (delta.upsertTransactions.length > 0) {
          await this.transactions.bulkPut(delta.upsertTransactions);
        }
        if (delta.deletePaymentModeIds.length > 0) {
          await this.paymentModes.bulkDelete(delta.deletePaymentModeIds);
        }
        if (delta.upsertPaymentModes.length > 0) {
          await this.paymentModes.bulkPut(delta.upsertPaymentModes);
        }
        if (delta.deleteCategoryIds.length > 0) {
          await this.categories.bulkDelete(delta.deleteCategoryIds);
        }
        if (delta.upsertCategories.length > 0) {
          await this.categories.bulkPut(delta.upsertCategories.map(c => ({ id: c, name: c })));
        }
        if (delta.deleteBannerIds.length > 0) {
          await this.banners.bulkDelete(delta.deleteBannerIds);
        }
        if (delta.upsertBanners.length > 0) {
          await this.banners.bulkPut(delta.upsertBanners);
        }
      }
    );
  }

  async resetToSampleData(): Promise<ExpenseDataState> {
    await this.transaction('rw', this.transactions, this.paymentModes, this.categories, this.banners, async () => {
      await this.transactions.clear();
      await this.paymentModes.clear();
      await this.categories.clear();
      await this.banners.clear();

      await this.paymentModes.bulkPut(DEFAULT_PAYMENT_MODES);
      await this.transactions.bulkPut(INITIAL_TRANSACTIONS);
      await this.categories.bulkPut(DEFAULT_CATEGORIES.map(c => ({ id: c, name: c })));
      await this.banners.bulkPut(DEFAULT_BANNERS);
    });

    return {
      version: 1,
      paymentModes: DEFAULT_PAYMENT_MODES,
      transactions: INITIAL_TRANSACTIONS,
      categories: DEFAULT_CATEGORIES,
      banners: DEFAULT_BANNERS
    };
  }

  async clearAllTransactions(): Promise<void> {
    await this.transactions.clear();
  }

  async importData(data: ExpenseDataState, mode: 'merge' | 'replace'): Promise<ExpenseDataState> {
    const bannersToImport = (data.banners && data.banners.length > 0) ? data.banners : DEFAULT_BANNERS;
    if (mode === 'replace') {
      await this.transaction('rw', this.transactions, this.paymentModes, this.categories, this.banners, async () => {
        await this.transactions.clear();
        await this.paymentModes.clear();
        await this.categories.clear();
        await this.banners.clear();

        await this.paymentModes.bulkPut(data.paymentModes);
        await this.transactions.bulkPut(data.transactions);
        await this.categories.bulkPut(data.categories.map(c => ({ id: c, name: c })));
        await this.banners.bulkPut(bannersToImport);
      });
      return {
        ...data,
        banners: bannersToImport
      };
    } else {
      // Merge
      await this.transaction('rw', this.transactions, this.paymentModes, this.categories, this.banners, async () => {
        await this.transactions.bulkPut(data.transactions);
        await this.paymentModes.bulkPut(data.paymentModes);
        await this.categories.bulkPut(data.categories.map(c => ({ id: c, name: c })));
        await this.banners.bulkPut(bannersToImport);
      });
      return this.getAllData();
    }
  }
}

export const db = new ExpenseDB();

/**
 * Retrieve a setting from Dexie IndexedDB with fallback.
 */
export async function getSetting<T>(key: string, defaultValue: T): Promise<T> {
  try {
    const item = await db.settings.get(key);
    return item ? (item.value as T) : defaultValue;
  } catch {
    return defaultValue;
  }
}

/**
 * Save a setting to Dexie IndexedDB.
 */
export async function setSetting<T>(key: string, value: T): Promise<void> {
  try {
    await db.settings.put({ key, value });
  } catch (err) {
    console.error('Failed to save setting to Dexie:', err);
  }
}

