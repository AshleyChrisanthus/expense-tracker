import { PaymentMode, Transaction, ExpenseDataState, Banner } from '../types/expense';
import { getLocalDateString } from './timezone';

export const STORAGE_KEY = 'expense_tracker_state_v2';

// No prepopulated banners: users create their own (or restore them from a backup)
export const DEFAULT_BANNERS: Banner[] = [];

export const DEFAULT_PAYMENT_MODES: PaymentMode[] = [
  {
    id: 'bank',
    name: 'Bank Account',
    icon: 'landmark',
    color: '#0a84ff',
    isSystem: true
  },
  {
    id: 'forex',
    name: 'Forex Card',
    icon: 'credit-card',
    color: '#8b5cf6',
    isSystem: true
  },
  {
    id: 'cash',
    name: 'Cash',
    icon: 'banknote',
    color: '#10b981',
    isSystem: true
  }
];

export const DEFAULT_CATEGORIES = [
  'Rent & Housing',
  'Groceries',
  'Food & Dining',
  'Transport',
  'Shopping',
  'Income',
  'Transfers',
  'Other'
];

export const INITIAL_TRANSACTIONS: Transaction[] = [];

export function ensureDefaultRecurringTemplates(_transactions: Transaction[]): Transaction[] {
  return [];
}

export function loadExpenseData(): ExpenseDataState {
  try {
    // Purge legacy storage cache from earlier v1/v2 builds
    if (typeof localStorage !== 'undefined' && localStorage.getItem('expense_tracker_v3_clean') !== 'true') {
      localStorage.removeItem('expense_tracker_state_v1');
      localStorage.removeItem('expense_tracker_state_v2');
      localStorage.removeItem('expense_data_version');
      localStorage.setItem('expense_tracker_v3_clean', 'true');
    }

    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.transactions) && Array.isArray(parsed.paymentModes)) {
        const modified = ensureDefaultRecurringTemplates(parsed.transactions);
        if (modified.length > 0) {
          saveExpenseData(parsed);
        }
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to load expense state from localStorage:', e);
  }

  const defaultState: ExpenseDataState = {
    version: 2,
    paymentModes: DEFAULT_PAYMENT_MODES,
    transactions: INITIAL_TRANSACTIONS,
    categories: DEFAULT_CATEGORIES,
    banners: DEFAULT_BANNERS
  };
  saveExpenseData(defaultState);
  return defaultState;
}

export function readLegacyExpenseData(): ExpenseDataState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.transactions) && Array.isArray(parsed.paymentModes)) {
      return parsed as ExpenseDataState;
    }
  } catch (e) {
    console.error('Failed to read legacy expense state from localStorage:', e);
  }
  return null;
}

export function clearLegacyExpenseData(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem('expense_tracker_state_v1');
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('expense_data_version');
  } catch (e) {
    console.error('Failed to clear legacy expense state from localStorage:', e);
  }
}

export function saveExpenseData(state: ExpenseDataState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Failed to save expense state to localStorage:', e);
  }
}

export function exportToJsonFile(state: ExpenseDataState): void {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
  const downloadAnchor = document.createElement('a');
  const dateStr = getLocalDateString();
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `expenses-backup-${dateStr}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

export function validateImportData(data: any): data is ExpenseDataState {
  if (!data || typeof data !== 'object') return false;
  if (!Array.isArray(data.transactions) || !Array.isArray(data.paymentModes)) return false;
  return true;
}

/**
 * Merge an imported backup into the current state.
 * Keeps existing transactions, adds new ones, and unions payment modes, categories and banners
 * (imported entries win on id collisions) so banner links (bannerIds) keep resolving.
 */
export function mergeImportedState(current: ExpenseDataState, incoming: ExpenseDataState): ExpenseDataState {
  const existingIds = new Set(current.transactions.map(t => t.id));
  const newTransactions = incoming.transactions.filter(t => !existingIds.has(t.id));

  const modeMap = new Map<string, PaymentMode>();
  current.paymentModes.forEach(m => modeMap.set(m.id, m));
  (incoming.paymentModes || []).forEach(m => modeMap.set(m.id, m));

  const bannerMap = new Map<string, Banner>();
  (current.banners || []).forEach(b => bannerMap.set(b.id, b));
  (incoming.banners || []).forEach(b => bannerMap.set(b.id, b));

  return {
    version: 2,
    paymentModes: Array.from(modeMap.values()),
    transactions: [...newTransactions, ...current.transactions],
    categories: Array.from(new Set([...(current.categories || []), ...(incoming.categories || [])])),
    banners: Array.from(bannerMap.values())
  };
}

const MAX_KEEP_INPUT_CHARS = 50_000;
const MAX_KEEP_LINE_CHARS = 500;

// Google Keep text parser (linear-time non-overlapping patterns with input bounds)
export function parseGoogleKeepText(text: string, currentModes: PaymentMode[]): Partial<Transaction>[] {
  if (!text || typeof text !== 'string') return [];
  const boundedText = text.length > MAX_KEEP_INPUT_CHARS ? text.slice(0, MAX_KEEP_INPUT_CHARS) : text;
  const lines = boundedText
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0 && l.length <= MAX_KEEP_LINE_CHARS)
    .map(l => l.replace(/\s+/g, ' '));
  const results: Partial<Transaction>[] = [];
  let currentDate = getLocalDateString();

  const monthNames: Record<string, string> = {
    january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
    july: '07', august: '08', september: '09', october: '10', november: '11', december: '12'
  };

  for (const line of lines) {
    const dateMatch = line.match(/^([a-zA-Z]+) (\d{1,2})(?:,? (\d{4}))?/i);
    if (dateMatch) {
      const monthStr = dateMatch[1].toLowerCase();
      const day = dateMatch[2].padStart(2, '0');
      const year = dateMatch[3] || '2024';
      if (monthNames[monthStr]) {
        currentDate = `${year}-${monthNames[monthStr]}-${day}`;
        continue;
      }
    }

    const transferMatch = line.match(
      /transfer(?:red)? ?(\d+(?:\.\d+)?)\$? from ([a-zA-Z0-9_]+(?: [a-zA-Z0-9_]+)*) to ([a-zA-Z0-9_]+(?: [a-zA-Z0-9_]+)*)(?: ?\(\+?(\d+(?:\.\d+)?)\$? ?(?:charge|fee)?\))?/i
    );
    if (transferMatch) {
      const amount = parseFloat(transferMatch[1]);
      const fromModeRaw = transferMatch[2].trim().toLowerCase();
      const toModeRaw = transferMatch[3].trim().toLowerCase();
      const fee = transferMatch[4] ? parseFloat(transferMatch[4]) : 0;
      
      const fromMode = currentModes.find(m => m.id.toLowerCase() === fromModeRaw || m.name.toLowerCase().includes(fromModeRaw))?.id || 'bank';
      const toMode = currentModes.find(m => m.id.toLowerCase() === toModeRaw || m.name.toLowerCase().includes(toModeRaw))?.id || 'bank';

      results.push({
        id: 'imported-' + Math.random().toString(36).substring(2, 9),
        date: currentDate,
        amount,
        type: 'transfer',
        paymentModeId: fromMode,
        toPaymentModeId: toMode,
        fee,
        category: 'Transfers',
        description: line,
        status: 'completed',
        createdAt: Date.now()
      });
      continue;
    }

    const incomeMatch = line.match(/put ?(\d+(?:\.\d+)?)\$? in ([a-zA-Z0-9_]+(?: [a-zA-Z0-9_]+)*)/i);
    if (incomeMatch) {
      const amount = parseFloat(incomeMatch[1]);
      const modeRaw = incomeMatch[2].trim().toLowerCase();
      const mode = currentModes.find(m => m.id.toLowerCase() === modeRaw || m.name.toLowerCase().includes(modeRaw))?.id || 'bank';
      results.push({
        id: 'imported-' + Math.random().toString(36).substring(2, 9),
        date: currentDate,
        amount,
        type: 'income',
        paymentModeId: mode,
        category: 'Income',
        description: line,
        status: 'completed',
        createdAt: Date.now()
      });
      continue;
    }

    const expenseMatch = line.match(/^\$?(\d+(?:\.\d+)?)\$? ?[-–] ?(?:from )?([a-zA-Z0-9_]+(?: [a-zA-Z0-9_]+)*) ?[-–] ?(.*)$/i);
    if (expenseMatch) {
      const amount = parseFloat(expenseMatch[1]);
      const modeRaw = expenseMatch[2].trim().toLowerCase();
      const desc = expenseMatch[3].trim();
      const mode = currentModes.find(m => m.id.toLowerCase() === modeRaw || m.name.toLowerCase().includes(modeRaw))?.id || 'bank';
      
      let category = 'Other';
      const descLower = desc.toLowerCase();
      if (descLower.includes('rent')) category = 'Rent & Housing';
      else if (descLower.includes('grocery') || descLower.includes('aldi') || descLower.includes('coles') || descLower.includes('woolworths') || descLower.includes('wolworths')) category = 'Groceries';
      else if (descLower.includes('coffee') || descLower.includes('kfc') || descLower.includes('lunch') || descLower.includes('burger')) category = 'Food & Dining';
      else if (descLower.includes('transport') || descLower.includes('myki')) category = 'Transport';
      else if (descLower.includes('insurance') || descLower.includes('bupa') || descLower.includes('ovhc') || descLower.includes('medibank') || descLower.includes('allianz')) category = 'Insurance';
      else if (descLower.includes('utility') || descLower.includes('utilities') || descLower.includes('electricity') || descLower.includes('gas') || descLower.includes('bill') || descLower.includes('optus') || descLower.includes('telstra')) category = 'Utilities';
      else if (descLower.includes('salary') || descLower.includes('wage') || descLower.includes('payroll') || descLower.includes('paycheck')) category = 'Salary';
      else if (descLower.includes('shopping') || descLower.includes('kmart') || descLower.includes('target') || descLower.includes('amazon')) category = 'Shopping';

      results.push({
        id: 'imported-' + Math.random().toString(36).substring(2, 9),
        date: currentDate,
        amount,
        type: 'expense',
        paymentModeId: mode,
        category,
        description: desc,
        status: 'completed',
        createdAt: Date.now()
      });
      continue;
    }

    if (/total/i.test(line)) {
      continue;
    }
  }

  return results;
}
