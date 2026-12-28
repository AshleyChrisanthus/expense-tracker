import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { 
  Plus, 
  Palette, 
  Sun, 
  Moon, 
  CloudSun,
  CreditCard, 
  FileJson, 
  Search, 
  TrendingDown, 
  TrendingUp, 
  ArrowRightLeft, 
  Calendar, 
  CalendarPlus,
  Trash2, 
  Edit3, 
  Wallet, 
  Landmark, 
  Banknote, 
  Coins, 
  Smartphone, 
  Sparkles,
  Repeat,
  Bell,
  Check,
  Clock,
  Tag,
  Bookmark,
  CheckSquare,
  GitCommit,
  ChevronDown,
  BarChart3,
  Cloud,
  ArrowDownLeft,
  ArrowUpRight,
  SlidersHorizontal,
  Shield,
  Home,
  Utensils,
  Bike,
  ShoppingBag,
  FileText
} from 'lucide-react';

import { ThemeMode } from './types/theme';
import { cycleThemeMode, getStoredThemeMode, setThemeMode } from './styles/theme';
import { ThemeModal } from './components/ThemeModal';
import { ResponsiveUiProvider } from './responsive-ui/ResponsiveUiContext';
import { ResponsiveAtmosphere } from './responsive-ui/ResponsiveAtmosphere';
import { ResponsiveWeatherPill } from './responsive-ui/ResponsiveWeatherPill';
import { ResponsiveAmbientBanner } from './responsive-ui/ResponsiveAmbientBanner';
import { LiveAnnouncerProvider, useLiveAnnouncer } from './components/ui/LiveAnnouncer';
import { SkipLink } from './components/ui/SkipLink';
import { ActionMenu } from './components/ui/ActionMenu';
import { FormField } from './components/ui/FormField';
import { SelectField } from './components/ui/SelectField';
import { IconButton } from './components/ui/IconButton';
import { ColorDot } from './components/ui/ColorSwatchPicker';
import { useMediaQuery } from './hooks/useMediaQuery';
import { Transaction, PaymentMode, ExpenseDataState, Banner } from './types/expense';
import {
  DEFAULT_PAYMENT_MODES,
  DEFAULT_CATEGORIES,
  DEFAULT_BANNERS,
  readLegacyExpenseData,
  clearLegacyExpenseData
} from './utils/storage';
import { TransactionModal } from './components/TransactionModal';
import { RepeatDateModal } from './components/RepeatDateModal';
import { PaymentModesModal } from './components/PaymentModesModal';
import { CategoriesModal } from './components/CategoriesModal';
import { BannersModal } from './components/BannersModal';
import { ImportExportModal } from './components/ImportExportModal';
import { KeepExportModal } from './components/KeepExportModal';
import { VisualAnalytics } from './components/VisualAnalytics';
import { SyncModal } from './components/SyncModal';
import { syncManager } from './services/sync/sync-manager';
import type { SyncStatus } from './services/sync/types';
import { db } from './db';
import { MobileHeader } from './components/mobile/MobileHeader';
import { VaultFlowSummary } from './components/mobile/VaultFlowSummary';
import { BannerFilterChips } from './components/mobile/BannerFilterChips';
import { FilterSheetModal } from './components/mobile/FilterSheetModal';
import { FinancialBreakdownCard } from './components/mobile/FinancialBreakdownCard';
import { VaultFooterBadge } from './components/mobile/VaultFooterBadge';
import { BottomNavBar, MobileTab } from './components/mobile/BottomNavBar';
import { AccountsView } from './components/mobile/AccountsView';
import { MobileRecurringView } from './components/mobile/MobileRecurringView';
import { MobileAnalyticsView } from './components/mobile/MobileAnalyticsView';
import { downloadExportToBrowser, saveAutoBackupSilent, cleanupOldAutoBackups } from './services/exportService';
import {
  AutoBackupSettings,
  DEFAULT_AUTO_BACKUP_SETTINGS,
  getAutoBackupSettings,
  isScheduledBackupDue,
  isCountBackupDue,
  recordBackupSuccess,
  incrementTransactionCounter
} from './services/autoBackupService';
import { 
  getRecurrenceDueInfo, 
  formatRecurrenceLabel, 
  computeNextDueDate, 
  getNextFutureDueDate,
  hasEmbeddedAmountTemplate,
  extractDescriptionTemplate,
  formatTemplatedDescription,
  normalizeRecurringKey,
  hasExistingRecurringPaymentOnDate,
  reconcileEffectiveDueDate,
  buildRepeatedTransaction
} from './utils/recurrence';
import { useLocalDateKey } from './hooks/useLiveTicker';
import { getLocalDateString } from './utils/timezone';
import {
  compareTransactionsByDateDesc,
  formatGroupDisplayDate,
  sliceGroupedTransactionsByBudget
} from './utils/transactionDates';

const FEED_PAGE_SIZE = 60;
const EMPTY_TX_ARRAY: Transaction[] = [];

export const App: React.FC = () => {
  // Day-granularity date key: updates right at local midnight, on tab wake, or on timezone change (0 intra-day rerenders)
  const todayDateStr = useLocalDateKey();

  // Theme state
  const [currentMode, setCurrentMode] = useState<ThemeMode>(() => getStoredThemeMode());
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);

  // App data state (Dexie IndexedDB is the sole primary store)
  const [dataState, setDataState] = useState<ExpenseDataState>(() => ({
    version: 2,
    transactions: [],
    paymentModes: DEFAULT_PAYMENT_MODES,
    categories: DEFAULT_CATEGORIES,
    banners: DEFAULT_BANNERS
  }));
  const [isHydrating, setIsHydrating] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);

  // Modal states
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [isModesModalOpen, setIsModesModalOpen] = useState(false);
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [isBannersModalOpen, setIsBannersModalOpen] = useState(false);
  const [isImportExportOpen, setIsImportExportOpen] = useState(false);
  const [importExportInitialTab, setImportExportInitialTab] = useState<'json' | 'keep' | 'danger'>('json');
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => syncManager.getStatus());
  const [showAnalytics, setShowAnalytics] = useState(false);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedModeFilter, setSelectedModeFilter] = useState<string>('all');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>('all');
  const [selectedBannerFilter, setSelectedBannerFilter] = useState<string>('all');
  const [visibleTxBudget, setVisibleTxBudget] = useState<number>(FEED_PAGE_SIZE);
  const feedLoadMoreSentinelRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleTxBudget(FEED_PAGE_SIZE);
  }, [
    deferredSearchQuery,
    selectedModeFilter,
    selectedTypeFilter,
    selectedCategoryFilter,
    selectedMonthFilter,
    selectedBannerFilter
  ]);

  // Multi-selection & Connective line states
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());
  const [isKeepExportOpen, setIsKeepExportOpen] = useState(false);
  // Banner Line Mode: 'all' | 'recurring' | 'custom' | 'off'
  const [bannerLineMode, setBannerLineMode] = useState<'all' | 'recurring' | 'custom' | 'off'>('all');
  const [customBannerLineIds, setCustomBannerLineIds] = useState<string[]>([]);
  const [isBannerModeDropdownOpen, setIsBannerModeDropdownOpen] = useState(false);

  // Mobile navigation & bottom bar states (Stitch exploration)
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const [isBottomNavVisible, setIsBottomNavVisible] = useState(true);
  const [isMobileSearchActive, setIsMobileSearchActive] = useState(false);
  const mobileSearchInputRef = React.useRef<HTMLInputElement>(null);
  const lastScrollYRef = React.useRef(0);
  const isDesktop = useMediaQuery('(min-width: 768px)');

  // Scroll direction detection for auto-hiding mobile bottom nav bar & FAB
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleScroll = () => {
      const currentY = window.scrollY;
      if (currentY < 40) {
        setIsBottomNavVisible(true);
      } else if (currentY > lastScrollYRef.current + 8) {
        setIsBottomNavVisible(false);
      } else if (currentY < lastScrollYRef.current - 8) {
        setIsBottomNavVisible(true);
      }
      lastScrollYRef.current = currentY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Category Icon Resolver
  const getCategoryIcon = (category: string, type: string) => {
    const cat = (category || '').toLowerCase();
    if (cat.includes('insurance') || cat.includes('medical') || cat.includes('health') || cat.includes('doctor')) {
      return <Shield className="w-4 h-4" />;
    }
    if (cat.includes('rent') || cat.includes('housing') || cat.includes('accommodation') || cat.includes('home') || cat.includes('room')) {
      return <Home className="w-4 h-4" />;
    }
    if (cat.includes('food') || cat.includes('dining') || cat.includes('grocery') || cat.includes('groceries') || cat.includes('meal') || cat.includes('restaurant')) {
      return <Utensils className="w-4 h-4" />;
    }
    if (cat.includes('delivery') || cat.includes('transport') || cat.includes('bike') || cat.includes('e-bike') || cat.includes('uber') || cat.includes('fuel')) {
      return <Bike className="w-4 h-4" />;
    }
    if (cat.includes('shopping') || cat.includes('cloth') || cat.includes('store') || cat.includes('amazon')) {
      return <ShoppingBag className="w-4 h-4" />;
    }
    if (cat.includes('laundry')) {
      return <Sparkles className="w-4 h-4" />;
    }

    if (type === 'income') return <ArrowDownLeft className="w-4 h-4" />;
    if (type === 'transfer') return <ArrowRightLeft className="w-4 h-4" />;
    return <ArrowUpRight className="w-4 h-4" />;
  };

  // Secondary active filters count for filter sliders badge
  const activeSecondaryFilterCount = [
    selectedMonthFilter !== 'all',
    selectedCategoryFilter !== 'all',
    selectedTypeFilter !== 'all',
    selectedModeFilter !== 'all'
  ].filter(Boolean).length;

  const handleResetAllFilters = () => {
    setSelectedTypeFilter('all');
    setSelectedModeFilter('all');
    setSelectedCategoryFilter('all');
    setSelectedMonthFilter('all');
    setSelectedBannerFilter('all');
    setSearchQuery('');
  };

  // Incoming Web Share Target parameters (PWA mobile share sheet)
  const [sharedKeepText, setSharedKeepText] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const shareText = params.get('share_text') || params.get('text');
      const shareTitle = params.get('share_title') || params.get('title');
      const shareUrl = params.get('share_url') || params.get('url');

      if (shareText || shareTitle || shareUrl) {
        const combined = [shareTitle, shareText, shareUrl].filter(Boolean).join('\n');
        setSharedKeepText(combined);
        setIsImportExportOpen(true);

        // Clean search query from URL without reloading
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch (err) {
      console.warn('Error reading share target parameters:', err);
    }
  }, []);

  // Sync manager integration & URL hash pairing (#sync=v1:...)
  const dataStateRef = React.useRef<ExpenseDataState>(dataState);
  useEffect(() => {
    dataStateRef.current = dataState;
    syncManager.setStateProvider(() => dataState);
  }, [dataState]);

  // Automated backup state & scheduler
  const [autoBackupSettings, setAutoBackupSettings] = useState<AutoBackupSettings>(DEFAULT_AUTO_BACKUP_SETTINGS);
  const autoBackupSettingsRef = React.useRef<AutoBackupSettings>(DEFAULT_AUTO_BACKUP_SETTINGS);
  const [pendingBackupPrompt, setPendingBackupPrompt] = useState(false);
  const isAutoBackingUpRef = React.useRef(false);

  useEffect(() => {
    autoBackupSettingsRef.current = autoBackupSettings;
  }, [autoBackupSettings]);

  useEffect(() => {
    getAutoBackupSettings().then(loaded => {
      autoBackupSettingsRef.current = loaded;
      setAutoBackupSettings(loaded);
    });
  }, []);

  const triggerAutoBackup = React.useCallback(async (
    stateSnapshot: ExpenseDataState,
    settingsSnapshot: AutoBackupSettings,
    allowPrompt: boolean
  ) => {
    if (isAutoBackingUpRef.current) return;
    isAutoBackingUpRef.current = true;
    try {
      const res = await saveAutoBackupSilent(stateSnapshot, allowPrompt);
      if (res.success) {
        const updated = await recordBackupSuccess(settingsSnapshot);
        autoBackupSettingsRef.current = updated;
        setAutoBackupSettings(updated);
        setPendingBackupPrompt(false);

        if (updated.cleanupEnabled) {
          await cleanupOldAutoBackups(updated.cleanupRetentionCount);
        }

        setToastMessage(`Auto-backup saved (${res.filename})`);
        setTimeout(() => setToastMessage(null), 3500);
      } else if (res.needsPermission) {
        setPendingBackupPrompt(true);
      }
    } catch (err) {
      console.warn('Auto-backup error:', err);
    } finally {
      isAutoBackingUpRef.current = false;
    }
  }, []);

  const handleManualBackupRecorded = React.useCallback(async () => {
    const updated = await recordBackupSuccess(autoBackupSettingsRef.current);
    autoBackupSettingsRef.current = updated;
    setAutoBackupSettings(updated);
    setPendingBackupPrompt(false);
  }, []);

  useEffect(() => {
    if (isHydrating) return;
    const checkSchedule = () => {
      const currentSettings = autoBackupSettingsRef.current;
      if (isScheduledBackupDue(currentSettings, new Date())) {
        triggerAutoBackup(dataStateRef.current, currentSettings, false);
      }
    };

    checkSchedule();
    const intervalId = window.setInterval(checkSchedule, 60_000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        checkSchedule();
      }
    };
    window.addEventListener('focus', checkSchedule);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', checkSchedule);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [isHydrating, autoBackupSettings.scheduledEnabled, autoBackupSettings.scheduleFrequency, autoBackupSettings.scheduleTime, autoBackupSettings.scheduleWeeklyDay, autoBackupSettings.customIntervalValue, autoBackupSettings.customIntervalUnit, triggerAutoBackup]);

  useEffect(() => {
    const unsubStatus = syncManager.onStatusChange((s) => {
      setSyncStatus(s);
    });

    const unsubState = syncManager.onStateChange((newState) => {
      setDataState(newState);
    });

    // Check URL fragment for pairing
    const didPair = syncManager.checkUrlHashForPairing();
    if (didPair) {
      setToastMessage('Paired with cloud vault! Synchronizing...');
      setTimeout(() => setToastMessage(null), 3500);
    }

    return () => {
      unsubStatus();
      unsubState();
    };
  }, []);

  // Load from Dexie on mount (with one-time legacy localStorage migration) and perform initial sync
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const initResult = await db.initDatabase();
        let initial: ExpenseDataState = {
          version: 1,
          transactions: initResult.transactions,
          paymentModes: initResult.paymentModes,
          categories: initResult.categories,
          banners: (initResult.banners && initResult.banners.length > 0) ? initResult.banners : DEFAULT_BANNERS
        };

        if (initial.transactions.length === 0) {
          const legacy = readLegacyExpenseData();
          if (legacy) {
            if (legacy.transactions.length > 0 || (legacy.banners && legacy.banners.length > 0)) {
              const migrated = await db.importData(legacy, 'replace');
              initial = migrated;
            }
            clearLegacyExpenseData();
          }
        }

        if (cancelled) return;
        dataStateRef.current = initial;
        setDataState(initial);
        setStorageError(null);
        setIsHydrating(false);

        if (syncManager.isConfigured()) {
          syncManager.syncNow().catch((err) => {
            console.warn('[Sync] Initial auto-sync error:', err);
          });
        }
      } catch (err) {
        console.warn('Dexie IndexedDB initialization failed:', err);
        if (cancelled) return;
        setStorageError('Local database (IndexedDB) could not be initialized. Check browser storage permissions or private-browsing restrictions.');
        setIsHydrating(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Handle Theme Toggle / Select
  const handleToggleTheme = () => {
    const next = cycleThemeMode();
    setCurrentMode(next);
  };

  const handleSelectThemeMode = (mode: ThemeMode) => {
    const next = setThemeMode(mode);
    setCurrentMode(next);
  };

  // Payment mode icon helper
  const renderModeIcon = (iconName: string, sizeClass = "w-4 h-4") => {
    switch (iconName) {
      case 'landmark': return <Landmark className={sizeClass} />;
      case 'credit-card': return <CreditCard className={sizeClass} />;
      case 'banknote': return <Banknote className={sizeClass} />;
      case 'wallet': return <Wallet className={sizeClass} />;
      case 'coins': return <Coins className={sizeClass} />;
      case 'smartphone': return <Smartphone className={sizeClass} />;
      default: return <CreditCard className={sizeClass} />;
    }
  };

  // Transaction CRUD handlers
  const handleSaveTransaction = async (transaction: Transaction) => {
    const txToSave: Transaction = {
      ...transaction,
      updatedAt: transaction.updatedAt || Date.now()
    };

    try {
      await db.putTransaction(txToSave);
    } catch (e) {
      console.error('Dexie save transaction failed:', e);
    }

    const prev = dataStateRef.current;
    const exists = prev.transactions.some(t => t.id === txToSave.id);
    const newTransactions = exists
      ? prev.transactions.map(t => t.id === txToSave.id ? txToSave : t)
      : [txToSave, ...prev.transactions];

    const newCategories = txToSave.category && !prev.categories.includes(txToSave.category)
      ? [...prev.categories, txToSave.category]
      : prev.categories;

    const nextState: ExpenseDataState = {
      ...prev,
      transactions: newTransactions,
      categories: newCategories
    };
    dataStateRef.current = nextState;
    setDataState(nextState);

    syncManager.schedulePush();

    const nextSettings = await incrementTransactionCounter(autoBackupSettingsRef.current, 1);
    autoBackupSettingsRef.current = nextSettings;
    setAutoBackupSettings(nextSettings);
    if (isCountBackupDue(nextSettings)) {
      await triggerAutoBackup(nextState, nextSettings, true);
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    if (confirm('Delete this transaction?')) {
      try {
        await db.deleteTransaction(id);
      } catch (e) {
        console.error('Dexie delete transaction failed:', e);
      }

      syncManager.recordDeletion(id, 'transaction');

      const prev = dataStateRef.current;
      const nextState: ExpenseDataState = {
        ...prev,
        transactions: prev.transactions.filter(t => t.id !== id)
      };
      dataStateRef.current = nextState;
      setDataState(nextState);

      const nextSettings = await incrementTransactionCounter(autoBackupSettingsRef.current, 1);
      autoBackupSettingsRef.current = nextSettings;
      setAutoBackupSettings(nextSettings);
      if (isCountBackupDue(nextSettings)) {
        await triggerAutoBackup(nextState, nextSettings, true);
      }
    }
  };

  // Toast notification state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [repeatDateTx, setRepeatDateTx] = useState<Transaction | null>(null);
  // Inline custom amounts typed on variable-amount / on-demand recurring reminder cards
  const [recurringCustomAmounts, setRecurringCustomAmounts] = useState<Record<string, string>>({});

  // 1-Click Repeat transaction for today
  const handleRepeatTransaction = async (tx: Transaction) => {
    const today = getLocalDateString();
    const newTx = buildRepeatedTransaction(tx, today);

    await handleSaveTransaction(newTx);
    setToastMessage(`Repeated "${tx.description}" ($${tx.amount.toFixed(2)}) for today!`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Repeat transaction for a user-selected date (with optional edited amount and description)
  const handleRepeatTransactionOnDate = async (
    tx: Transaction,
    targetDate: string,
    targetAmount?: number,
    targetDescription?: string
  ) => {
    const newTx = buildRepeatedTransaction(tx, targetDate, Date.now(), targetAmount, targetDescription);

    await handleSaveTransaction(newTx);
    setToastMessage(`Repeated "${newTx.description}" ($${newTx.amount.toFixed(2)}) for ${targetDate}!`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Log and advance a recurring expense/income from reminder banner
  const handlePayRecurring = async (
    tx: Transaction, 
    currentEffectiveDueDate?: string, 
    logDateMode: 'today' | 'due' = 'today',
    overrideAmountStr?: string
  ) => {
    const today = getLocalDateString();
    const isAsNeeded = tx.recurrence === 'as_needed';
    const isWeek = tx.recurrence === 'weekly' || tx.recurrence === 'biweekly';
    const isMonth = tx.recurrence === 'monthly';

    const rawTypedAmount = (overrideAmountStr !== undefined ? overrideAmountStr : (recurringCustomAmounts[tx.id] || '')).trim();
    const parsedOverride = rawTypedAmount !== '' ? parseFloat(rawTypedAmount) : NaN;
    const finalAmount = !isNaN(parsedOverride) && parsedOverride > 0 ? parsedOverride : tx.amount;

    const activeTemplate = tx.descriptionTemplate || (hasEmbeddedAmountTemplate(tx.description) ? extractDescriptionTemplate(tx.description) : undefined);
    const finalDescription = activeTemplate
      ? formatTemplatedDescription(activeTemplate, rawTypedAmount !== '' ? rawTypedAmount : finalAmount)
      : tx.description;

    // When logging for 'due', target is the scheduled due date.
    // When logging for 'today' (or 'as_needed'), target is today.
    const targetDate = (!isAsNeeded && logDateMode === 'due')
      ? (currentEffectiveDueDate || tx.nextDueDate || today) 
      : today;

    // Prevent duplicate logging when a completed record for this recurring item already exists on targetDate
    const recurringKey = normalizeRecurringKey(finalDescription, activeTemplate || tx.descriptionTemplate);
    if (!isAsNeeded && hasExistingRecurringPaymentOnDate(dataState.transactions, recurringKey, targetDate)) {
      const nextDate = computeNextDueDate(
        targetDate,
        tx.recurrence || 'weekly',
        isWeek ? tx.recurrenceDayOfWeek : undefined,
        isMonth ? tx.recurrenceDayOfMonth : undefined
      );

      if (!tx.nextDueDate || tx.nextDueDate <= targetDate) {
        await handleSaveTransaction({
          ...tx,
          nextDueDate: nextDate
        });
      }

      setRecurringCustomAmounts(prev => {
        if (!(tx.id in prev)) return prev;
        const next = { ...prev };
        delete next[tx.id];
        return next;
      });

      setToastMessage(`"${finalDescription}" is already logged for ${targetDate}. Next due: ${nextDate}`);
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    // 1. Log payment/income instance for targetDate
    const newTx: Transaction = {
      ...tx,
      id: 'tx-' + Date.now(),
      date: targetDate,
      amount: finalAmount,
      description: finalDescription,
      status: 'completed',
      recurrence: undefined,
      recurrenceDayOfWeek: undefined,
      recurrenceDayOfMonth: undefined,
      nextDueDate: undefined,
      isVariableAmount: undefined,
      descriptionTemplate: undefined,
      createdAt: Date.now()
    };
    await handleSaveTransaction(newTx);

    // Clear typed custom amount for this card
    setRecurringCustomAmounts(prev => {
      if (!(tx.id in prev)) return prev;
      const next = { ...prev };
      delete next[tx.id];
      return next;
    });

    // 2. Advance template transaction's nextDueDate for scheduled recurrences
    if (!isAsNeeded) {
      const nextDate = computeNextDueDate(
        targetDate, 
        tx.recurrence || 'weekly',
        isWeek ? tx.recurrenceDayOfWeek : undefined,
        isMonth ? tx.recurrenceDayOfMonth : undefined
      );

      const updatedTemplate: Transaction = {
        ...tx,
        nextDueDate: nextDate
      };
      await handleSaveTransaction(updatedTemplate);

      const dateNotice = targetDate === today ? 'today' : `due date (${targetDate})`;
      setToastMessage(`Logged "${finalDescription}" ($${finalAmount.toFixed(2)}) for ${dateNotice}! Next due: ${nextDate}`);
    } else {
      setToastMessage(`Logged "${finalDescription}" ($${finalAmount.toFixed(2)}) for today!`);
    }
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleExportJson = () => {
    try {
      const res = downloadExportToBrowser(dataState);
      if (res.success) {
        handleManualBackupRecorded();
        const sizeStr = res.fileSize ? ` (${(res.fileSize / 1024).toFixed(1)} KB)` : '';
        setToastMessage(`Data Vault exported${sizeStr}`);
        setTimeout(() => setToastMessage(null), 3500);
      }
    } catch (err) {
      console.error('Export failed:', err);
      setToastMessage('Export failed. Please check browser permissions.');
      setTimeout(() => setToastMessage(null), 3500);
    }
  };

  const handleSavePaymentModes = async (modes: PaymentMode[]) => {
    const modesWithTime = modes.map(m => ({
      ...m,
      updatedAt: m.updatedAt || Date.now()
    }));
    try {
      await db.savePaymentModes(modesWithTime);
    } catch (e) {
      console.error('Dexie save modes failed:', e);
    }

    setDataState(prev => ({
      ...prev,
      paymentModes: modesWithTime
    }));
    syncManager.schedulePush();
  };

  const handleSaveCategories = async (newCategories: string[]) => {
    try {
      await db.saveCategories(newCategories);
    } catch (e) {
      console.error('Dexie save categories failed:', e);
    }

    setDataState(prev => ({
      ...prev,
      categories: newCategories
    }));
    syncManager.schedulePush();
  };

  const handleRenameCategory = async (oldName: string, newName: string) => {
    try {
      await db.renameCategory(oldName, newName);
    } catch (e) {
      console.error('Dexie rename category failed:', e);
    }

    setDataState(prev => {
      const updatedCategories = prev.categories.map(c => c === oldName ? newName : c);
      const updatedTransactions = prev.transactions.map(t => t.category === oldName ? { ...t, category: newName, updatedAt: Date.now() } : t);
      return {
        ...prev,
        categories: updatedCategories,
        transactions: updatedTransactions
      };
    });
    syncManager.schedulePush();
  };

  // Banner CRUD handlers
  const handleSaveBanners = async (banners: Banner[]) => {
    const bannersWithTime = banners.map(b => ({
      ...b,
      updatedAt: b.updatedAt || Date.now()
    }));
    try {
      await db.saveBanners(bannersWithTime);
    } catch (e) {
      console.error('Dexie save banners failed:', e);
    }

    setDataState(prev => ({
      ...prev,
      banners: bannersWithTime
    }));
    syncManager.schedulePush();
  };

  const handleDeleteBanner = async (bannerId: string) => {
    try {
      await db.deleteBanner(bannerId);
    } catch (e) {
      console.error('Dexie delete banner failed:', e);
    }

    syncManager.recordDeletion(bannerId, 'banner');

    setDataState(prev => ({
      ...prev,
      banners: (prev.banners || []).filter(b => b.id !== bannerId),
      transactions: prev.transactions.map(t => 
        t.bannerIds && t.bannerIds.includes(bannerId)
          ? { ...t, bannerIds: t.bannerIds.filter(id => id !== bannerId), updatedAt: Date.now() }
          : t
      )
    }));

    if (selectedBannerFilter === bannerId) {
      setSelectedBannerFilter('all');
    }
  };

  // Selection mode & Batch banner assignment handlers
  const handleToggleTxSelection = (id: string) => {
    setSelectedTxIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (selectedTxIds.size === filteredTransactions.length) {
      setSelectedTxIds(new Set());
    } else {
      setSelectedTxIds(new Set(filteredTransactions.map(t => t.id)));
    }
  };

  const handleToggleDaySelection = (dayItems: Transaction[]) => {
    const allSelected = dayItems.length > 0 && dayItems.every(t => selectedTxIds.has(t.id));
    setSelectedTxIds(prev => {
      const next = new Set(prev);
      if (allSelected) {
        dayItems.forEach(t => next.delete(t.id));
      } else {
        dayItems.forEach(t => next.add(t.id));
      }
      return next;
    });
  };

  const handleBatchAssignBanner = async (bannerId: string) => {
    if (selectedTxIds.size === 0) return;

    const bannerObj = (dataState.banners || []).find(b => b.id === bannerId);
    const now = Date.now();
    const changedTxs: Transaction[] = [];
    const updatedTransactions = dataState.transactions.map(tx => {
      if (selectedTxIds.has(tx.id)) {
        const existingBanners = tx.bannerIds || [];
        if (!existingBanners.includes(bannerId)) {
          const updated: Transaction = {
            ...tx,
            bannerIds: [...existingBanners, bannerId],
            updatedAt: now
          };
          changedTxs.push(updated);
          return updated;
        }
      }
      return tx;
    });

    try {
      if (changedTxs.length > 0) {
        await db.transactions.bulkPut(changedTxs);
      }
    } catch (e) {
      console.error('Dexie batch assign banner failed:', e);
    }

    setDataState(prev => ({
      ...prev,
      transactions: updatedTransactions
    }));

    syncManager.schedulePush();

    setToastMessage(`Added ${selectedTxIds.size} transaction(s) to "${bannerObj?.name || 'Banner'}"`);
    setTimeout(() => setToastMessage(null), 3000);
    setSelectedTxIds(new Set());
  };

  const handleBatchRemoveBanner = async (bannerId: string) => {
    if (selectedTxIds.size === 0) return;

    const bannerObj = (dataState.banners || []).find(b => b.id === bannerId);
    const now = Date.now();
    const changedTxs: Transaction[] = [];
    const updatedTransactions = dataState.transactions.map(tx => {
      if (selectedTxIds.has(tx.id) && tx.bannerIds && tx.bannerIds.includes(bannerId)) {
        const updated: Transaction = {
          ...tx,
          bannerIds: tx.bannerIds.filter(id => id !== bannerId),
          updatedAt: now
        };
        changedTxs.push(updated);
        return updated;
      }
      return tx;
    });

    try {
      if (changedTxs.length > 0) {
        await db.transactions.bulkPut(changedTxs);
      }
    } catch (e) {
      console.error('Dexie batch remove banner failed:', e);
    }

    setDataState(prev => ({
      ...prev,
      transactions: updatedTransactions
    }));

    syncManager.schedulePush();

    setToastMessage(`Removed ${selectedTxIds.size} transaction(s) from "${bannerObj?.name || 'Banner'}"`);
    setTimeout(() => setToastMessage(null), 3000);
    setSelectedTxIds(new Set());
  };

  const handleUpdateDataState = async (newState: ExpenseDataState) => {
    let finalState = newState;
    try {
      const imported = await db.importData(newState, 'replace');
      finalState = imported;
    } catch (e) {
      console.error('Dexie import failed:', e);
      if (!finalState.banners || finalState.banners.length === 0) {
        finalState = { ...finalState, banners: DEFAULT_BANNERS };
      }
    }
    setDataState(finalState);
    syncManager.schedulePush();
  };

  // Available months from data for filter dropdown
  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    dataState.transactions.forEach(t => {
      if (t.date) {
        months.add(t.date.substring(0, 7)); // YYYY-MM
      }
    });
    return Array.from(months).sort().reverse();
  }, [dataState.transactions]);

  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    const normalizedQuery = deferredSearchQuery.trim().toLowerCase();
    return dataState.transactions.filter(tx => {
      // Search
      if (normalizedQuery) {
        const matchesDesc = tx.description.toLowerCase().includes(normalizedQuery);
        const matchesCategory = tx.category.toLowerCase().includes(normalizedQuery);
        const matchesNotes = tx.notes ? tx.notes.toLowerCase().includes(normalizedQuery) : false;
        const matchesAmount = tx.amount.toString().includes(normalizedQuery);
        if (!matchesDesc && !matchesCategory && !matchesNotes && !matchesAmount) {
          return false;
        }
      }

      // Mode filter
      if (selectedModeFilter !== 'all') {
        if (tx.paymentModeId !== selectedModeFilter && tx.toPaymentModeId !== selectedModeFilter) {
          return false;
        }
      }

      // Type filter
      if (selectedTypeFilter !== 'all') {
        if (selectedTypeFilter === 'recurring') {
          if (!tx.recurrence || tx.recurrence === 'none') {
            return false;
          }
        } else if (tx.type !== selectedTypeFilter) {
          return false;
        }
      }

      // Category filter
      if (selectedCategoryFilter !== 'all' && tx.category !== selectedCategoryFilter) {
        return false;
      }

      // Month filter
      if (selectedMonthFilter !== 'all' && !tx.date.startsWith(selectedMonthFilter)) {
        return false;
      }

      // Banner filter
      if (selectedBannerFilter !== 'all') {
        if (!tx.bannerIds || !tx.bannerIds.includes(selectedBannerFilter)) {
          return false;
        }
      }

      return true;
    }).sort(compareTransactionsByDateDesc);
  }, [dataState.transactions, deferredSearchQuery, selectedModeFilter, selectedTypeFilter, selectedCategoryFilter, selectedMonthFilter, selectedBannerFilter]);

  // Split recurring index (rebuilds only on transaction changes) from due-status evaluation (O(R) on date rollover)
  const recurringIndex = useMemo(() => {
    const recurringMap = new Map<string, Transaction>();
    const latestPaymentMap = new Map<string, { date: string; amount: number; description: string }>();
    const completedDatesMap = new Map<string, Set<string>>();

    dataState.transactions.forEach(t => {
      const key = normalizeRecurringKey(t.description, t.descriptionTemplate);
      if ((!t.status || t.status === 'completed') && t.date) {
        const prevPayment = latestPaymentMap.get(key);
        if (!prevPayment || t.date > prevPayment.date) {
          latestPaymentMap.set(key, { date: t.date, amount: t.amount, description: t.description });
        }
        let dateSet = completedDatesMap.get(key);
        if (!dateSet) {
          dateSet = new Set<string>();
          completedDatesMap.set(key, dateSet);
        }
        dateSet.add(t.date);
      }

      if (t.recurrence && t.recurrence !== 'none' && t.status !== 'cancelled') {
        const existing = recurringMap.get(key);
        if (!existing || t.date > existing.date) {
          recurringMap.set(key, t);
        }
      }
    });

    return {
      items: Array.from(recurringMap.entries()).map(([key, item]) => ({
        key,
        item,
        latestPayment: latestPaymentMap.get(key),
        completedDates: completedDatesMap.get(key)
      }))
    };
  }, [dataState.transactions]);

  // Upcoming recurring expenses & income templates for notifications & reminders
  const upcomingRecurring = useMemo(() => {
    return recurringIndex.items.map(({ item, latestPayment, completedDates }) => {
      const isAsNeeded = item.recurrence === 'as_needed';
      const isWeek = item.recurrence === 'weekly' || item.recurrence === 'biweekly';
      const isMonth = item.recurrence === 'monthly';
      const latestPaymentDate = latestPayment?.date;

      if (isAsNeeded) {
        return {
          item,
          effectiveDueDate: '',
          dueInfo: null,
          latestPayment
        };
      }

      const baseDueDate = item.nextDueDate || getNextFutureDueDate(
        item.date,
        item.recurrence!,
        isWeek ? item.recurrenceDayOfWeek : undefined,
        isMonth ? item.recurrenceDayOfMonth : undefined,
        todayDateStr
      );

      // Reconcile against latest payment and advance past any due date that already has a completed record
      const effectiveDueDate = reconcileEffectiveDueDate(
        baseDueDate,
        item.recurrence!,
        completedDates,
        latestPaymentDate,
        isWeek ? item.recurrenceDayOfWeek : undefined,
        isMonth ? item.recurrenceDayOfMonth : undefined
      );

      const dueInfo = getRecurrenceDueInfo(effectiveDueDate, todayDateStr);
      return {
        item,
        effectiveDueDate,
        dueInfo,
        latestPayment
      };
    }).sort((a, b) => {
      if (!a.effectiveDueDate && !b.effectiveDueDate) return 0;
      if (!a.effectiveDueDate) return 1;
      if (!b.effectiveDueDate) return -1;
      return a.effectiveDueDate.localeCompare(b.effectiveDueDate);
    });
  }, [recurringIndex, todayDateStr]);

  // Group transactions by Date (like Google Keep notes format)
  const groupedTransactions = useMemo(() => {
    const groups: { 
      date: string; 
      displayDate: string; 
      items: Transaction[]; 
      dayTotal: number;
      dayNet: number;
      dayIncome: number;
      dayExpense: number;
    }[] = [];
    const dateMap = new Map<string, Transaction[]>();

    filteredTransactions.forEach(tx => {
      const d = tx.date;
      if (!dateMap.has(d)) {
        dateMap.set(d, []);
      }
      dateMap.get(d)!.push(tx);
    });

    dateMap.forEach((items, dateStr) => {
      const displayDate = formatGroupDisplayDate(dateStr);

      let dayIncome = 0;
      let dayExpense = 0;
      let dayFees = 0;

      items.forEach(curr => {
        if (curr.status === 'cancelled') return;
        if (curr.type === 'income') {
          dayIncome += curr.amount;
        } else if (curr.type === 'expense') {
          dayExpense += curr.amount;
        } else if (curr.type === 'transfer' && curr.fee) {
          dayFees += curr.fee;
        }
      });

      const dayTotal = dayExpense + dayFees;
      const dayNet = dayIncome - dayExpense - dayFees;

      groups.push({
        date: dateStr,
        displayDate,
        items,
        dayTotal,
        dayNet,
        dayIncome,
        dayExpense
      });
    });

    return groups;
  }, [filteredTransactions]);

  const paginatedFeed = useMemo(
    () => sliceGroupedTransactionsByBudget(groupedTransactions, visibleTxBudget),
    [groupedTransactions, visibleTxBudget]
  );

  // Automatic incremental loading via IntersectionObserver when scrolling near the bottom sentinel
  useEffect(() => {
    if (paginatedFeed.remainingTxCount <= 0) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const sentinel = feedLoadMoreSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(entry => entry.isIntersecting)) {
          setVisibleTxBudget(prev => prev + FEED_PAGE_SIZE);
        }
      },
      { rootMargin: '320px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [paginatedFeed.remainingTxCount, paginatedFeed.visibleGroups.length]);

  // Memoized O(1) lookup maps and banner counts
  const paymentModeById = useMemo(() => {
    const map = new Map<string, PaymentMode>();
    dataState.paymentModes.forEach(m => map.set(m.id, m));
    return map;
  }, [dataState.paymentModes]);

  const bannerById = useMemo(() => {
    const map = new Map<string, Banner>();
    (dataState.banners || []).forEach(b => map.set(b.id, b));
    return map;
  }, [dataState.banners]);

  const bannerCounts = useMemo(() => {
    const counts = new Map<string, number>();
    dataState.transactions.forEach(tx => {
      if (!tx.bannerIds || tx.bannerIds.length === 0) return;
      const seen = new Set<string>();
      tx.bannerIds.forEach(id => {
        if (seen.has(id)) return;
        seen.add(id);
        counts.set(id, (counts.get(id) ?? 0) + 1);
      });
    });
    return counts;
  }, [dataState.transactions]);

  const selectedTransactionsForExport = useMemo(() => {
    if (!isKeepExportOpen) return EMPTY_TX_ARRAY;
    return dataState.transactions.filter(tx => selectedTxIds.has(tx.id));
  }, [isKeepExportOpen, dataState.transactions, selectedTxIds]);

  // Unique banners present in the current filtered feed (for multi-track vertical lines)
  const activeFeedBanners = useMemo(() => {
    if (bannerLineMode === 'off') return [];

    const allBanners = dataState.banners || [];

    // Recurring mode: only show banners linked to active recurring transactions
    if (bannerLineMode === 'recurring') {
      const recurringBannerSet = new Set<string>();
      dataState.transactions.forEach(tx => {
        if (tx.recurrence && tx.recurrence !== 'none' && tx.status !== 'cancelled') {
          tx.bannerIds?.forEach(id => recurringBannerSet.add(id));
        }
      });
      return allBanners.filter(b => recurringBannerSet.has(b.id));
    }

    // Custom mode: only show user-selected banners
    if (bannerLineMode === 'custom') {
      const customSet = new Set(customBannerLineIds);
      return allBanners.filter(b => customSet.has(b.id));
    }

    // 'all' mode: show banners present in current filtered transactions
    const bannerSet = new Set<string>();
    filteredTransactions.forEach(tx => {
      tx.bannerIds?.forEach(id => bannerSet.add(id));
    });

    if (selectedBannerFilter !== 'all') {
      return allBanners.filter(b => b.id === selectedBannerFilter);
    }
    return allBanners.filter(b => bannerSet.has(b.id));
  }, [filteredTransactions, dataState.banners, dataState.transactions, selectedBannerFilter, bannerLineMode, customBannerLineIds]);

  const activeFeedBannerIds = useMemo(
    () => new Set(activeFeedBanners.map(b => b.id)),
    [activeFeedBanners]
  );

  // Summary Metrics
  const metrics = useMemo(() => {
    let totalExpense = 0;
    let totalIncome = 0;
    let totalTransfers = 0;
    let transferFees = 0;
    let incomeCount = 0;
    let expenseCount = 0;

    const modeSpending: Record<string, number> = {};
    dataState.paymentModes.forEach(m => {
      modeSpending[m.id] = 0;
    });

    dataState.transactions.forEach(t => {
      if (t.status === 'cancelled') return;

      if (t.type === 'expense') {
        totalExpense += t.amount;
        expenseCount++;
        if (modeSpending[t.paymentModeId] !== undefined) {
          modeSpending[t.paymentModeId] += t.amount;
        }
      } else if (t.type === 'income') {
        totalIncome += t.amount;
        incomeCount++;
      } else if (t.type === 'transfer') {
        totalTransfers += t.amount;
        if (t.fee) {
          transferFees += t.fee;
          totalExpense += t.fee;
          if (modeSpending[t.paymentModeId] !== undefined) {
            modeSpending[t.paymentModeId] += t.fee;
          }
        }
      }
    });

    return {
      totalExpense,
      totalIncome,
      totalTransfers,
      transferFees,
      incomeCount,
      expenseCount,
      modeSpending
    };
  }, [dataState.transactions, dataState.paymentModes]);

  const desktopHeaderActions = useMemo(() => [
    {
      id: 'modes',
      label: 'Payment Modes',
      icon: <CreditCard className="w-4 h-4 text-[var(--accent-text,var(--accent))]" />,
      onSelect: () => setIsModesModalOpen(true),
    },
    {
      id: 'categories',
      label: 'Categories',
      icon: <Tag className="w-4 h-4 text-[var(--status-accent-text)]" />,
      onSelect: () => setIsCategoriesModalOpen(true),
    },
    {
      id: 'backup',
      label: 'JSON & Backup',
      icon: <FileJson className="w-4 h-4 text-[var(--status-income-text)]" />,
      onSelect: () => setIsImportExportOpen(true),
    },
    {
      id: 'theme',
      label: 'Theme Customizer',
      icon: <Palette className="w-4 h-4 text-[var(--accent-text,var(--accent))]" />,
      onSelect: () => setIsThemeModalOpen(true),
    },
  ], []);

  // Close Banner Line Mode dropdown on Escape
  useEffect(() => {
    if (!isBannerModeDropdownOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsBannerModeDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isBannerModeDropdownOpen]);

  return (
    <LiveAnnouncerProvider>
      <LiveAnnouncementBridge
        toastMessage={toastMessage}
        pendingBackupPrompt={pendingBackupPrompt}
        filteredCount={filteredTransactions.length}
        selectedCount={selectedTxIds.size}
        isSelectionMode={isSelectionMode}
      />
      <ResponsiveUiProvider isActive={currentMode === 'responsive-ui'}>
        <ResponsiveAtmosphere />
        <div id="app-shell-root" className="min-h-screen pb-32 md:pb-16">
          <SkipLink />
          {/* Mount strictly one header and h1 per active breakpoint (WCAG 2.2 SC 1.3.1) */}
          {!isDesktop ? (
            <MobileHeader
              title={
                mobileTab === 'feed' ? 'Feed Timeline' :
                mobileTab === 'recurring' ? 'Recurring Bills' :
                mobileTab === 'analytics' ? 'Analytics Breakdown' :
                'Vault Accounts'
              }
              syncStatus={syncStatus}
              onSearchToggle={() => {
                if (mobileTab !== 'feed') setMobileTab('feed');
                setIsMobileSearchActive(true);
                setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
              }}
              onOpenSync={() => setIsSyncModalOpen(true)}
              isSearchActive={isMobileSearchActive || Boolean(searchQuery)}
            />
          ) : (
            <header className="sticky top-0 z-40 w-full glass-panel border-b border-[var(--border-light)] px-4 sm:px-8 py-3.5">
              <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
                {/* Logo & Title */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[var(--accent)] to-indigo-500 flex items-center justify-center text-white shadow-md shadow-[var(--accent)]/20 shrink-0" aria-hidden="true">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)] flex items-center gap-2 flex-wrap">
                      <span>Expense Tracker</span>
                      <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))] border border-[var(--accent)]/30">
                        Glassmorphism
                      </span>
                    </h1>
                    <p className="text-xs text-[var(--text-secondary)] hidden lg:block">
                      Browser local storage &amp; Keep notes companion
                    </p>
                  </div>
                </div>

                {/* Compact Single-Row Action Tools with Overflow ActionMenu */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => { setEditingTx(null); setIsTxModalOpen(true); }}
                    className="apple-btn apple-btn-primary text-xs sm:text-sm font-semibold shadow-sm"
                    title="Add New Transaction"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden lg:inline">Add Transaction</span>
                  </button>

                  <button
                    type="button"
                    aria-expanded={showAnalytics}
                    onClick={() => setShowAnalytics(prev => !prev)}
                    className={`apple-btn text-xs sm:text-sm font-medium transition-all ${
                      showAnalytics
                        ? 'border border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))] shadow-sm'
                        : 'apple-btn-secondary'
                    }`}
                    title={showAnalytics ? "Hide Visual Analytics" : "Show Visual Analytics & Charts"}
                  >
                    <BarChart3 className="w-4 h-4 text-[var(--accent-text,var(--accent))]" aria-hidden="true" />
                    <span className="hidden xl:inline">{showAnalytics ? 'Hide Charts' : 'Analytics'}</span>
                  </button>

                  {/* Live E2EE Cloud Sync Status Badge */}
                  <button
                    type="button"
                    onClick={() => setIsSyncModalOpen(true)}
                    className={`apple-btn text-xs sm:text-sm font-medium transition-all flex items-center gap-1.5 ${
                      syncStatus.state === 'synced'
                        ? 'border border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-text)] shadow-sm'
                        : syncStatus.state === 'syncing'
                        ? 'border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                        : syncStatus.state === 'offline'
                        ? 'border border-[var(--border)] bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                        : syncStatus.state === 'error'
                        ? 'border border-[var(--status-expense-border)] bg-[var(--status-expense-bg)] text-[var(--status-expense-text)]'
                        : 'apple-btn-secondary text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    aria-label={
                      syncStatus.state === 'synced' ? 'E2EE Cloud Sync: Synced' :
                      syncStatus.state === 'syncing' ? 'E2EE Cloud Sync: Syncing' :
                      syncStatus.state === 'offline' ? 'E2EE Cloud Sync: Offline' :
                      syncStatus.state === 'error' ? 'E2EE Cloud Sync: Error' : 'Configure E2EE Cloud Sync'
                    }
                    title={
                      syncStatus.state === 'synced' ? 'E2EE Cloud Sync: Active & Synced' :
                      syncStatus.state === 'syncing' ? 'E2EE Cloud Sync: Synchronizing...' :
                      syncStatus.state === 'offline' ? 'E2EE Cloud Sync: Offline' :
                      syncStatus.state === 'error' ? 'E2EE Cloud Sync: Error' : 'Configure E2EE Cloud Sync'
                    }
                  >
                    <Cloud className={`w-4 h-4 ${syncStatus.state === 'syncing' ? 'animate-spin' : ''}`} aria-hidden="true" />
                    <span className="hidden lg:inline font-mono text-xs">
                      {syncStatus.state === 'synced' ? 'Synced' :
                       syncStatus.state === 'syncing' ? 'Syncing...' :
                       syncStatus.state === 'offline' ? 'Offline' :
                       syncStatus.state === 'error' ? 'Sync Error' : 'Sync'}
                    </span>
                  </button>

                  <ResponsiveWeatherPill onOpenSettings={() => setIsThemeModalOpen(true)} />

                  <ActionMenu
                    items={desktopHeaderActions}
                    triggerLabel="More"
                    ariaLabel="More workspace tools"
                  />

                  <IconButton
                    onClick={handleToggleTheme}
                    className="apple-btn apple-btn-secondary text-xs sm:text-sm font-medium p-2"
                    ariaLabel={
                      currentMode === 'dark'
                        ? 'Switch to Light Mode'
                        : currentMode === 'light'
                        ? 'Switch to Responsive UI Mode'
                        : 'Switch to Dark Mode'
                    }
                    icon={
                      currentMode === 'dark' ? (
                        <Moon className="w-4 h-4 text-[var(--accent-text,var(--accent))]" />
                      ) : currentMode === 'light' ? (
                        <Sun className="w-4 h-4 text-[var(--status-warning-text)]" />
                      ) : (
                        <CloudSun className="w-4 h-4 text-[var(--accent-text,var(--accent))]" />
                      )
                    }
                  />
                </div>
              </div>
            </header>
          )}

          {/* Main Container */}
          <main id="main-content" tabIndex={-1} className="max-w-6xl mx-auto px-4 sm:px-8 pt-4 sm:pt-6 space-y-5 sm:space-y-6">
        <ResponsiveAmbientBanner />
        {storageError && (
          <div
            role="alert"
            className="rounded-2xl px-4 py-3 border border-[var(--status-expense-border)] bg-[var(--status-expense-bg)] text-[var(--status-expense-text)] text-xs font-medium flex items-center justify-between gap-3"
          >
            <span>{storageError}</span>
          </div>
        )}
        {isHydrating ? (
          <div className="space-y-4 py-4" aria-busy="true" aria-label="Loading expense ledger">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} className="h-20 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-light)]" />
              ))}
            </div>
            <div className="space-y-3">
              {[0, 1, 2, 3].map(i => (
                <div key={i} className="h-24 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-light)]" />
              ))}
            </div>
          </div>
        ) : mobileTab === 'accounts' ? (
          <AccountsView
            paymentModes={dataState.paymentModes}
            transactions={dataState.transactions}
            banners={dataState.banners || []}
            syncStatus={syncStatus}
            modeSpending={metrics.modeSpending}
            totalTransfers={metrics.totalTransfers}
            transferFees={metrics.transferFees}
            onOpenModesModal={() => setIsModesModalOpen(true)}
            onOpenCategoriesModal={() => setIsCategoriesModalOpen(true)}
            onOpenBannersModal={() => setIsBannersModalOpen(true)}
            onOpenImportExportModal={() => setIsImportExportOpen(true)}
            onOpenSyncModal={() => setIsSyncModalOpen(true)}
            onOpenThemeModal={() => setIsThemeModalOpen(true)}
          />
        ) : mobileTab === 'analytics' ? (
          <MobileAnalyticsView
            transactions={dataState.transactions}
            paymentModes={dataState.paymentModes}
            categories={dataState.categories}
            banners={dataState.banners || []}
            syncStatus={syncStatus}
            activeMonthFilter={selectedMonthFilter}
            onSelectCategory={(c) => {
              setSelectedCategoryFilter(c);
              setMobileTab('feed');
            }}
            onSelectMode={(m) => {
              setSelectedModeFilter(m);
              setMobileTab('feed');
            }}
            onSelectBanner={(b) => {
              setSelectedBannerFilter(b);
              setMobileTab('feed');
            }}
            onExportJson={handleExportJson}
            onOpenKeepSync={() => {
              setImportExportInitialTab('keep');
              setIsImportExportOpen(true);
            }}
            onOpenCloudSync={() => setIsSyncModalOpen(true)}
          />
        ) : mobileTab === 'recurring' ? (
          /* Dedicated Recurring Bills & Smart Templates Mobile View (Issue #21) */
          <MobileRecurringView
            recurringItems={upcomingRecurring}
            paymentModes={dataState.paymentModes}
            customAmounts={recurringCustomAmounts}
            onUpdateCustomAmount={(id: string, val: string) => setRecurringCustomAmounts(prev => ({ ...prev, [id]: val }))}
            onPayRecurring={handlePayRecurring}
            onEditRecurring={(tx: Transaction) => {
              setEditingTx(tx);
              setIsTxModalOpen(true);
            }}
            onAddNewRecurring={() => {
              setEditingTx({
                id: '',
                date: getLocalDateString(),
                description: '',
                amount: 0,
                category: dataState.categories[0] || 'Rent & Housing',
                paymentModeId: dataState.paymentModes[0]?.id || 'bank',
                type: 'expense',
                status: 'pending',
                recurrence: 'monthly',
                recurrenceDayOfMonth: 1,
                createdAt: Date.now()
              });
              setIsTxModalOpen(true);
            }}
          />
        ) : (
          <>
            {/* Mobile Stitch Flow Summary, Search & Banner Chips */}
            <div className="space-y-3.5 md:hidden">
              <VaultFlowSummary
                totalIncome={metrics.totalIncome}
                incomeCount={metrics.incomeCount}
                totalExpense={metrics.totalExpense}
                expenseCount={metrics.expenseCount}
                syncState={syncStatus.state}
              />

              {/* Non-overlapping Flex Search Bar with Filter Sliders (WCAG 2.2 SC 1.4.4 / 1.3.1) */}
              <div className="flex items-center gap-2 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--input-border)] px-3 py-1.5 shadow-xs focus-ring-within">
                <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
                <FormField label="Search transactions" hideLabel className="flex-1 min-w-0">
                  <input
                    ref={mobileSearchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search rent, groceries, salary..."
                    className="w-full py-1 bg-transparent text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] min-w-0"
                  />
                </FormField>
                <IconButton
                  onClick={() => setIsFilterSheetOpen(true)}
                  ariaLabel={activeSecondaryFilterCount > 0 ? `Open filter drawer (${activeSecondaryFilterCount} active)` : 'Open filter drawer'}
                  className={`px-2.5 py-1.5 rounded-xl flex items-center justify-center gap-1 transition-all border cursor-pointer shrink-0 ${
                    activeSecondaryFilterCount > 0
                      ? 'bg-[var(--accent-bg)] border-[var(--accent)] text-[var(--accent-text,var(--accent))]'
                      : 'hover:bg-[var(--bg-hover)] border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  icon={
                    <span className="inline-flex items-center gap-1">
                      <SlidersHorizontal className="w-4 h-4" />
                      {activeSecondaryFilterCount > 0 && (
                        <span className="min-w-4 h-4 px-1 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[10px] font-bold flex items-center justify-center font-mono">
                          {activeSecondaryFilterCount}
                        </span>
                      )}
                    </span>
                  }
                />
              </div>

              {/* Banner Filter Chips Scroller */}
              <BannerFilterChips
                banners={dataState.banners || []}
                selectedBannerFilter={selectedBannerFilter}
                onSelectBanner={(bId) => setSelectedBannerFilter(bId)}
                transactions={dataState.transactions}
                bannerCounts={bannerCounts}
                totalCount={dataState.transactions.length}
                onManageBanners={() => setIsBannersModalOpen(true)}
              />

              {/* Financial Breakdown Quick-Jump Card */}
              <FinancialBreakdownCard
                transactions={dataState.transactions}
                onViewAnalytics={() => {
                  setMobileTab('analytics');
                  setShowAnalytics(true);
                }}
              />
            </div>

            {/* Desktop Metric Cards Banner & Filters (hidden on mobile) */}
            <div className="space-y-6 hidden md:block">
              {/* Metric Cards Banner */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Total Income */}
          <div className="apple-card p-4 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[11px]">Total Income</span>
              <div className="p-1.5 rounded-lg bg-[var(--status-income-bg)] text-[var(--status-income-text)]">
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[var(--status-income-text)] font-mono">
              +${metrics.totalIncome.toFixed(2)}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1">
              {metrics.incomeCount} income deposits
            </p>
          </div>

          {/* Total Expense */}
          <div className="apple-card p-4 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[11px]">Total Expenses</span>
              <div className="p-1.5 rounded-lg bg-[var(--status-expense-bg)] text-[var(--status-expense-text)]">
                <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[var(--status-expense-text)] font-mono">
              -${metrics.totalExpense.toFixed(2)}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1">
              {metrics.expenseCount} recorded expenses
            </p>
          </div>

          {/* Mode Breakdown - Bank */}
          <div className="apple-card p-4 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[11px]">Paid via Bank</span>
              <div className="p-1.5 rounded-lg bg-[var(--status-info-bg)] text-[var(--status-info-text)]">
                <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] font-mono">
              ${(metrics.modeSpending['bank'] || 0).toFixed(2)}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1">
              Direct bank debit
            </p>
          </div>

          {/* Mode Breakdown - Forex */}
          <div className="apple-card p-4 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[11px]">Paid via Forex</span>
              <div className="p-1.5 rounded-lg bg-[var(--status-accent-bg)] text-[var(--status-accent-text)]">
                <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] font-mono">
              ${(metrics.modeSpending['forex'] || 0).toFixed(2)}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1">
              Forex card spend
            </p>
          </div>

          {/* Transfers & Cash */}
          <div className="apple-card p-4 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[11px]">Cash & Transfers</span>
              <div className="p-1.5 rounded-lg bg-[var(--status-income-bg)] text-[var(--status-income-text)]">
                <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] font-mono">
              ${(metrics.modeSpending['cash'] || 0).toFixed(2)}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1">
              +${metrics.totalTransfers.toFixed(0)} transfers
            </p>
          </div>
        </section>

        {/* Quick Payment Modes Pills Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none" role="group" aria-label="Filter by payment account">
          <span className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider shrink-0 mr-1">
            Accounts:
          </span>
          {dataState.paymentModes.map(mode => {
            const spent = metrics.modeSpending[mode.id] || 0;
            const isSelected = selectedModeFilter === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                data-filter-pill="true"
                aria-pressed={isSelected}
                onClick={() => setSelectedModeFilter(isSelected ? 'all' : mode.id)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all shrink-0 cursor-pointer ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--text-primary)] shadow-sm font-semibold'
                    : 'border-[var(--border-light)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]/30'
                }`}
              >
                <ColorDot color={mode.color} className="w-2.5 h-2.5" />
                <span className="font-medium">{mode.name}</span>
                <span className="font-mono text-[11px] opacity-75">${spent.toFixed(2)}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsModesModalOpen(true)}
            className="px-2.5 py-1.5 rounded-xl border border-dashed border-[var(--input-border)] hover:border-[var(--accent)] text-xs text-[var(--accent-text,var(--accent))] flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Edit Modes
          </button>
        </div>

        {/* Quick Banners / Groups Pills Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none" role="group" aria-label="Filter by banner">
          <span className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
            <Bookmark className="w-3.5 h-3.5 text-[var(--status-accent-text)]" aria-hidden="true" />
            Banners:
          </span>
          <button
            type="button"
            data-filter-pill="true"
            aria-pressed={selectedBannerFilter === 'all'}
            onClick={() => setSelectedBannerFilter('all')}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-all shrink-0 cursor-pointer ${
              selectedBannerFilter === 'all'
                ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--text-primary)] shadow-sm font-semibold'
                : 'border-[var(--border-light)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]/30'
            }`}
          >
            All Banners
          </button>
          {(dataState.banners || []).map(banner => {
            const count = bannerCounts.get(banner.id) ?? 0;
            const isSelected = selectedBannerFilter === banner.id;
            return (
              <button
                key={banner.id}
                type="button"
                data-filter-pill="true"
                aria-pressed={isSelected}
                onClick={() => setSelectedBannerFilter(isSelected ? 'all' : banner.id)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all shrink-0 cursor-pointer ${
                  isSelected
                    ? 'shadow-sm ring-2 ring-[var(--focus-ring)] text-white font-semibold'
                    : 'border-[var(--border-light)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]/30'
                }`}
                style={isSelected ? { backgroundColor: banner.color } : {}}
              >
                <ColorDot color={isSelected ? '#ffffff' : banner.color} className="w-2.5 h-2.5" />
                <span className="font-medium">{banner.name}</span>
                <span className="font-mono text-[11px] opacity-80 font-bold">({count})</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsBannersModalOpen(true)}
            className="px-2.5 py-1.5 rounded-xl border border-dashed border-[var(--input-border)] hover:border-[var(--accent)] text-xs text-[var(--accent-text,var(--accent))] flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Manage Banners
          </button>
        </div>

        {/* Optional Visual Analytics & Financial Visualizations */}
        {showAnalytics ? (
          <VisualAnalytics
            transactions={dataState.transactions}
            paymentModes={dataState.paymentModes}
            categories={dataState.categories}
            banners={dataState.banners || []}
            filteredTransactions={filteredTransactions}
            activeMonthFilter={selectedMonthFilter}
            onSelectMonth={(m) => setSelectedMonthFilter(m)}
            onSelectCategory={(c) => setSelectedCategoryFilter(c)}
            onSelectMode={(m) => setSelectedModeFilter(m)}
            onSelectBanner={(b) => setSelectedBannerFilter(b)}
            onClose={() => setShowAnalytics(false)}
            syncStatus={syncStatus}
            onExportJson={handleExportJson}
            onOpenKeepSync={() => {
              setImportExportInitialTab('keep');
              setIsImportExportOpen(true);
            }}
            onOpenCloudSync={() => setIsSyncModalOpen(true)}
          />
        ) : (
          <div className="flex items-center justify-between p-3.5 rounded-2xl glass-panel border border-[var(--border-light)] hover:border-[var(--accent)]/40 transition-all">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-[var(--accent-bg)] text-[var(--accent)]">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Visual Financial Analytics & Spending Breakdown
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Interactive charts for Categories, Payment Accounts, Custom Banners, and Monthly Trends
                </div>
              </div>
            </div>
            <button
              type="button"
              aria-expanded={showAnalytics}
              onClick={() => setShowAnalytics(true)}
              className="apple-btn apple-btn-secondary text-xs py-1.5 px-3 font-semibold hover:border-[var(--accent)] text-[var(--accent-text,var(--accent))] flex items-center gap-1.5 shrink-0"
              title="Reveal visual analytics charts"
            >
              <span>Reveal Analytics</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Filters and Search Bar */}
        <section className="apple-card p-4 space-y-3" aria-label="Search and filter transactions">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {/* Search Input */}
            <div className="flex items-center gap-2 px-3 rounded-lg bg-[var(--input-bg)] border border-[var(--input-border)] focus-ring-within">
              <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
              <FormField label="Search transactions" hideLabel className="flex-1 min-w-0">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search rent, grocery..."
                  className="w-full py-2 bg-transparent text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)]"
                />
              </FormField>
            </div>

            {/* Filter by Type */}
            <SelectField
              label="Filter by transaction type"
              hideLabel
              value={selectedTypeFilter}
              onChange={(e) => setSelectedTypeFilter(e.target.value)}
              className="apple-input text-xs"
            >
              <option value="all">All Types (Expenses, Transfers, Income)</option>
              <option value="expense">Expenses Only</option>
              <option value="transfer">Transfers Only</option>
              <option value="income">Income / Deposits Only</option>
              <option value="recurring">Recurring Expenses Only</option>
            </SelectField>

            {/* Filter by Mode */}
            <SelectField
              label="Filter by payment mode"
              hideLabel
              value={selectedModeFilter}
              onChange={(e) => setSelectedModeFilter(e.target.value)}
              className="apple-input text-xs"
            >
              <option value="all">All Payment Modes</option>
              {dataState.paymentModes.map(m => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </SelectField>

            {/* Filter by Category */}
            <SelectField
              label="Filter by category"
              hideLabel
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="apple-input text-xs"
            >
              <option value="all">All Categories</option>
              {dataState.categories.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </SelectField>

            {/* Filter by Banner */}
            <SelectField
              label="Filter by banner"
              hideLabel
              value={selectedBannerFilter}
              onChange={(e) => setSelectedBannerFilter(e.target.value)}
              className="apple-input text-xs"
            >
              <option value="all">All Banners / Groups</option>
              {(dataState.banners || []).map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </SelectField>

            {/* Filter by Month */}
            <SelectField
              label="Filter by month"
              hideLabel
              value={selectedMonthFilter}
              onChange={(e) => setSelectedMonthFilter(e.target.value)}
              className="apple-input text-xs"
            >
              <option value="all">All Months</option>
              {availableMonths.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </SelectField>
          </div>

          {/* Active Filter Tags */}
          {(selectedTypeFilter !== 'all' || selectedModeFilter !== 'all' || selectedCategoryFilter !== 'all' || selectedMonthFilter !== 'all' || selectedBannerFilter !== 'all' || searchQuery.trim()) && (
            <div className="flex items-center gap-2 pt-1 border-t border-[var(--border-light)] text-xs text-[var(--text-secondary)] flex-wrap">
              <span>Active filters:</span>
              {selectedTypeFilter !== 'all' && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-bg)] text-[var(--accent)] font-medium">
                  Type: {selectedTypeFilter === 'recurring' ? 'Recurring' : selectedTypeFilter}
                </span>
              )}
              {selectedModeFilter !== 'all' && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-bg)] text-[var(--accent)] font-medium">
                  Mode: {dataState.paymentModes.find(m => m.id === selectedModeFilter)?.name}
                </span>
              )}
              {selectedCategoryFilter !== 'all' && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-bg)] text-[var(--accent)] font-medium">
                  Category: {selectedCategoryFilter}
                </span>
              )}
              {selectedBannerFilter !== 'all' && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-bg)] text-[var(--accent)] font-medium flex items-center gap-1">
                  Banner: {(dataState.banners || []).find(b => b.id === selectedBannerFilter)?.name}
                </span>
              )}
              {selectedMonthFilter !== 'all' && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-bg)] text-[var(--accent)] font-medium">
                  Month: {selectedMonthFilter}
                </span>
              )}
              {searchQuery && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent-bg)] text-[var(--accent)] font-medium">
                  Query: "{searchQuery}"
                </span>
              )}
              <button
                onClick={() => {
                  setSelectedTypeFilter('all');
                  setSelectedModeFilter('all');
                  setSelectedCategoryFilter('all');
                  setSelectedMonthFilter('all');
                  setSelectedBannerFilter('all');
                  setSearchQuery('');
                }}
                className="text-xs text-rose-400 hover:underline ml-2"
              >
                Reset filters
              </button>
            </div>
          )}
        </section>
      </div>

        {/* Recurring Expense Due Reminders Banner */}
        {upcomingRecurring.length > 0 && (
          <section className="apple-card p-4 border-l-4 border-l-purple-500 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-purple-500/15 text-purple-400">
                  <Bell className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    Recurring Reminders &amp; Due Dates
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--status-accent-bg)] text-[var(--status-accent-text)] font-medium font-mono">
                      {upcomingRecurring.length}
                    </span>
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Upcoming scheduled bills, rent, weekly casual income, and on-demand payment templates
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
              {upcomingRecurring.map(({ item, effectiveDueDate, dueInfo, latestPayment }) => {
                const isAsNeeded = item.recurrence === 'as_needed';
                const isIncome = item.type === 'income';
                const activeTemplate = item.descriptionTemplate || (hasEmbeddedAmountTemplate(item.description) ? extractDescriptionTemplate(item.description) : undefined);
                const isVariable = Boolean(item.isVariableAmount || isAsNeeded || activeTemplate);
                const typedAmount = recurringCustomAmounts[item.id] ?? '';
                const fallbackAmt = latestPayment?.amount ?? item.amount;
                const displayDescription = activeTemplate
                  ? formatTemplatedDescription(activeTemplate, typedAmount, fallbackAmt)
                  : item.description;

                return (
                  <div 
                    key={item.id}
                    className={`p-3.5 rounded-xl bg-[var(--bg-secondary)] border flex flex-col justify-between gap-3 transition-all shadow-sm ${
                      isIncome
                        ? 'border-emerald-500/25 hover:border-emerald-500/50'
                        : 'border-[var(--border-light)] hover:border-purple-500/30'
                    }`}
                  >
                    {/* Header: Description & Recurrence badge */}
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <span className="text-xs font-semibold text-[var(--text-primary)] break-words leading-snug" title={displayDescription}>
                          {displayDescription}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {isIncome && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-semibold">
                              Income
                            </span>
                          )}
                          <span className={`text-[10px] px-2 py-0.5 rounded font-medium ${
                            isAsNeeded
                              ? 'bg-amber-500/15 text-amber-400'
                              : isIncome
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-purple-500/15 text-purple-400'
                          }`}>
                            {formatRecurrenceLabel(item.recurrence, item.recurrenceDayOfWeek, item.recurrenceDayOfMonth)}
                          </span>
                        </div>
                      </div>
                      {activeTemplate && (
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          Template: typing amount below populates description &amp; amount
                        </div>
                      )}
                    </div>

                    {/* Middle: Amount (Static or Variable Input) & Due status */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      {isVariable ? (
                        <div className="flex items-center gap-1.5">
                          <span className={`font-mono font-bold text-sm ${isIncome ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {isIncome ? '+$' : '$'}
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={typedAmount}
                            onChange={(e) => setRecurringCustomAmounts(prev => ({ ...prev, [item.id]: e.target.value }))}
                            placeholder={fallbackAmt.toFixed(2)}
                            aria-label={`Enter amount for ${item.description}`}
                            className={`apple-input py-1 px-2 text-xs font-mono font-bold w-28 ${
                              isIncome
                                ? 'text-emerald-400 border-emerald-500/30 focus:border-emerald-400'
                                : 'text-rose-400 border-purple-500/30 focus:border-purple-400'
                            }`}
                          />
                        </div>
                      ) : (
                        <span className={`font-mono font-bold text-sm ${isIncome ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isIncome ? '+' : ''}${item.amount.toFixed(2)}
                        </span>
                      )}

                      {isAsNeeded ? (
                        <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3 text-amber-400" />
                          {latestPayment
                            ? `Last: $${latestPayment.amount.toFixed(2)} (${latestPayment.date})`
                            : 'Whenever needed'}
                        </span>
                      ) : dueInfo?.isDueToday ? (
                        <span className="text-[11px] text-amber-400 font-medium flex items-center gap-1 shrink-0">
                          <Bell className="w-3 h-3" /> Due Today
                        </span>
                      ) : dueInfo?.isOverdue ? (
                        <span className="text-[11px] text-rose-400 font-medium flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3" /> Overdue ({Math.abs(dueInfo.diffDays)}d) · {dueInfo?.formattedDueDate}
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3" /> In {dueInfo?.diffDays}d · {dueInfo?.formattedDueDate}
                        </span>
                      )}
                    </div>

                    {/* Footer: Action Buttons */}
                    <div className="pt-2 border-t border-[var(--border-light)] flex items-center gap-2">
                      {!isAsNeeded && !dueInfo?.isDueToday && (
                        <button
                          onClick={() => handlePayRecurring(item, effectiveDueDate, 'due')}
                          className="apple-btn apple-btn-secondary text-xs py-1.5 px-2 flex-1 flex items-center justify-center gap-1 hover:border-purple-500/40 transition-colors"
                          title={`Log ${isIncome ? 'income' : 'payment'} on scheduled due date (${dueInfo?.formattedDueDate || effectiveDueDate}) and advance due date`}
                        >
                          <Calendar className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span className="truncate">Log on Due Date</span>
                        </button>
                      )}
                      <button
                        onClick={() => handlePayRecurring(item, effectiveDueDate, 'today')}
                        className="apple-btn apple-btn-primary text-xs py-1.5 px-2 flex-1 flex items-center justify-center gap-1 transition-colors"
                        title={isAsNeeded ? 'Log payment for today with entered amount' : `Log ${isIncome ? 'income' : 'payment'} for today and advance due date`}
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Log Today</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Transactions List Grouped by Date (Google Keep style) */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--accent)]" />
              Expense Feed
              <span className="text-xs font-normal text-[var(--text-secondary)] font-mono">
                ({filteredTransactions.length} items)
              </span>
            </h2>

            {/* Selection Mode & Connecting Line Toolbar Controls */}
            <div className="flex items-center gap-2 flex-wrap relative">
              {/* 4-Mode Banner Line Selector (All, Recurring, Custom, Off) */}
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={isBannerModeDropdownOpen}
                  aria-haspopup="menu"
                  onClick={() => setIsBannerModeDropdownOpen(prev => !prev)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all cursor-pointer ${
                    bannerLineMode !== 'off'
                      ? 'border-[var(--status-accent-border)] bg-[var(--status-accent-bg)] text-[var(--status-accent-text)] shadow-sm'
                      : 'border-[var(--border-light)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  title="Configure banner tracks visualization mode"
                >
                  <GitCommit className="w-3.5 h-3.5" />
                  <span>
                    Banner Lines:{' '}
                    <strong className="capitalize">
                      {bannerLineMode === 'all' ? 'All Banners' : bannerLineMode === 'recurring' ? 'Recurring Only' : bannerLineMode === 'custom' ? `Custom (${customBannerLineIds.length})` : 'Off'}
                    </strong>
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isBannerModeDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {/* Dropdown Menu for Modes */}
                {isBannerModeDropdownOpen && (
                  <div 
                    className="absolute right-0 top-full mt-1.5 w-64 p-2 rounded-2xl bg-[var(--bg-primary)] border border-[var(--border-light)] shadow-2xl z-30 space-y-1.5 animate-scale-up backdrop-blur-md"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="text-[10px] font-semibold text-[var(--text-secondary)] uppercase tracking-wider px-2 py-1">
                      Banner Line Modes
                    </div>

                    {/* Mode: All */}
                    <button
                      type="button"
                      onClick={() => { setBannerLineMode('all'); setIsBannerModeDropdownOpen(false); }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between transition-colors ${
                        bannerLineMode === 'all'
                          ? 'bg-purple-500/20 text-purple-300 font-semibold'
                          : 'hover:bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span>All Banners (Show All Tracks)</span>
                      {bannerLineMode === 'all' && <Check className="w-3.5 h-3.5" />}
                    </button>

                    {/* Mode: Recurring Only */}
                    <button
                      type="button"
                      onClick={() => { setBannerLineMode('recurring'); setIsBannerModeDropdownOpen(false); }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between transition-colors ${
                        bannerLineMode === 'recurring'
                          ? 'bg-purple-500/20 text-purple-300 font-semibold'
                          : 'hover:bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Recurring Only (Active Subscriptions)</span>
                      {bannerLineMode === 'recurring' && <Check className="w-3.5 h-3.5" />}
                    </button>

                    {/* Mode: Custom */}
                    <button
                      type="button"
                      onClick={() => setBannerLineMode('custom')}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between transition-colors ${
                        bannerLineMode === 'custom'
                          ? 'bg-purple-500/20 text-purple-300 font-semibold'
                          : 'hover:bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Custom Selection (Pick Banners)</span>
                      {bannerLineMode === 'custom' && <Check className="w-3.5 h-3.5" />}
                    </button>

                    {/* Custom Banner Sub-Selector (when custom is active) */}
                    {bannerLineMode === 'custom' && (
                      <div className="p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)] space-y-1.5 mt-1">
                        <div className="text-[10px] text-[var(--text-secondary)] font-medium">
                          Select banners to display:
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1">
                          {(dataState.banners || []).map(b => {
                            const isChecked = customBannerLineIds.includes(b.id);
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => {
                                  setCustomBannerLineIds(prev =>
                                    prev.includes(b.id) ? prev.filter(id => id !== b.id) : [...prev, b.id]
                                  );
                                }}
                                className={`w-full text-left px-2 py-1 rounded-lg text-[11px] flex items-center gap-2 transition-colors ${
                                  isChecked ? 'bg-black/20 text-white font-medium' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                                <span className="truncate flex-1">{b.name}</span>
                                {isChecked && <Check className="w-3 h-3 text-emerald-400 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Mode: Off */}
                    <button
                      type="button"
                      onClick={() => { setBannerLineMode('off'); setIsBannerModeDropdownOpen(false); }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between transition-colors ${
                        bannerLineMode === 'off'
                          ? 'bg-rose-500/20 text-rose-300 font-semibold'
                          : 'hover:bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Off (Hide Banner Lines)</span>
                      {bannerLineMode === 'off' && <Check className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                )}
              </div>

              {/* Export to Keep (near Select Mode) */}
              {isSelectionMode && (
                <button
                  type="button"
                  disabled={selectedTxIds.size === 0}
                  onClick={() => setIsKeepExportOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 hover:bg-amber-500/25 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 transition-all"
                  title="Export selected transactions to Google Keep format"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export to Keep
                </button>
              )}

              {/* Toggle Selection Mode */}
              <button
                type="button"
                onClick={() => {
                  setIsSelectionMode(prev => {
                    if (prev) setSelectedTxIds(new Set());
                    return !prev;
                  });
                }}
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-all ${
                  isSelectionMode
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm'
                    : 'border-[var(--border-light)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                {isSelectionMode ? 'Exit Select Mode' : 'Select Mode'}
              </button>
            </div>
          </div>

          {/* Batch Actions Bar (when in selection mode) */}
          {isSelectionMode && (
            <div className="p-3 sm:p-4 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--accent)] shadow-lg space-y-3 animate-fade-in">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                    Selected: <span className="font-mono text-purple-400 font-bold">{selectedTxIds.size}</span> of {filteredTransactions.length}
                  </span>
                  <button
                    type="button"
                    onClick={handleSelectAllVisible}
                    className="text-xs text-[var(--accent)] hover:underline ml-2 font-medium"
                  >
                    {selectedTxIds.size === filteredTransactions.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>

                <span className="text-[11px] text-[var(--text-secondary)]">
                  Pick a banner below to assign/remove
                </span>
              </div>

              {/* Banner assignment buttons */}
              <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-[var(--border-light)]">
                <span className="text-xs font-medium text-[var(--text-secondary)] mr-1">
                  Assign to:
                </span>
                {(dataState.banners || []).map(banner => (
                  <button
                    key={banner.id}
                    type="button"
                    disabled={selectedTxIds.size === 0}
                    onClick={() => handleBatchAssignBanner(banner.id)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium text-white shadow-sm transition-all hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5"
                    style={{ backgroundColor: banner.color }}
                  >
                    <Plus className="w-3 h-3" />
                    {banner.name}
                  </button>
                ))}

                {(dataState.banners || []).length > 0 && selectedTxIds.size > 0 && (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <span className="text-xs text-[var(--text-secondary)]">Remove:</span>
                    {(dataState.banners || []).map(banner => (
                      <button
                        key={banner.id}
                        type="button"
                        onClick={() => handleBatchRemoveBanner(banner.id)}
                        className="px-2 py-0.5 rounded text-[11px] font-medium border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition-colors"
                        title={`Remove "${banner.name}" from selected`}
                      >
                        ✕ {banner.name}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsBannersModalOpen(true)}
                  className="px-2.5 py-1 rounded-lg border border-dashed border-[var(--border-light)] hover:border-[var(--accent)] text-xs text-[var(--accent)] flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> New Banner
                </button>
              </div>
            </div>
          )}

          {groupedTransactions.length === 0 ? (
            <div className="apple-card p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[var(--accent-bg)] text-[var(--accent)] flex items-center justify-center mx-auto">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="text-base font-medium text-[var(--text-primary)]">No transactions found</h3>
              <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                No records match your active search or filters. You can clear filters or add a new transaction.
              </p>
              <button
                onClick={() => {
                  setSelectedModeFilter('all');
                  setSelectedCategoryFilter('all');
                  setSelectedMonthFilter('all');
                  setSelectedBannerFilter('all');
                  setSearchQuery('');
                }}
                className="apple-btn apple-btn-secondary text-xs"
              >
                Clear Filters
              </button>
            </div>
          ) : (() => {
            const showMultiTrack = bannerLineMode !== 'off' && activeFeedBanners.length > 0;
            const gutterWidthPx = showMultiTrack ? Math.max(28, activeFeedBanners.length * 18 + 14) : 0;

            return (
              <div className="relative flex items-stretch">
                {/* Continuous Multi-Track Metro/Git Vertical Lines in OUTER Left Gutter (Left of Date Headers & Cards) */}
                {showMultiTrack && (
                  <div 
                    className="relative shrink-0 select-none hidden sm:block"
                    style={{ width: `${gutterWidthPx}px` }}
                  >
                    {/* Continuous Vertical Lines running down the entire height of the feed */}
                    {activeFeedBanners.map((banner, bIdx) => {
                      const lineLeftPx = bIdx * 18 + 10;
                      return (
                        <div 
                          key={banner.id}
                          className="absolute inset-y-0 w-[2.5px] -translate-x-1/2 rounded-full transition-all opacity-80"
                          style={{ 
                            left: `${lineLeftPx}px`,
                            backgroundColor: banner.color 
                          }}
                          title={`Banner Track: ${banner.name}`}
                        />
                      );
                    })}
                  </div>
                )}

                {/* Right side: Date Headers and Transaction Cards */}
                <div className="flex-1 min-w-0 space-y-6">
                  {paginatedFeed.visibleGroups.map((group) => {
                    const allDaySelected = group.items.length > 0 && group.items.every(t => selectedTxIds.has(t.id));
                    const someDaySelected = group.items.some(t => selectedTxIds.has(t.id)) && !allDaySelected;
                    return (
                    <div key={group.date} className="feed-day-group space-y-2.5">
                      {/* Date Header Group with Day Total */}
                      <div className="flex items-center justify-between px-2 pt-2">
                        <div className="flex items-center gap-2">
                          {isSelectionMode && (
                            <button
                              type="button"
                              onClick={() => handleToggleDaySelection(group.items)}
                              className="shrink-0 cursor-pointer flex items-center justify-center"
                              title={allDaySelected ? `Deselect all items on ${group.displayDate}` : `Select all items on ${group.displayDate}`}
                              aria-label={allDaySelected ? `Deselect all items on ${group.displayDate}` : `Select all items on ${group.displayDate}`}
                            >
                              <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all ${
                                allDaySelected
                                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-sm scale-110'
                                  : someDaySelected
                                  ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent)]'
                                  : 'border-[var(--text-secondary)]/50 bg-[var(--bg-secondary)] hover:border-[var(--accent)]'
                              }`}>
                                {allDaySelected ? (
                                  <Check className="w-3 h-3 stroke-[3]" />
                                ) : someDaySelected ? (
                                  <div className="w-2 h-0.5 rounded-full bg-[var(--accent)]" />
                                ) : (
                                  <div className="w-1.5 h-1.5 rounded-full bg-transparent" />
                                )}
                              </div>
                            </button>
                          )}
                          <Calendar className="w-4 h-4 text-[var(--text-secondary)]" />
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {group.displayDate}
                          </span>
                          <span className="text-[11px] text-[var(--text-secondary)] font-mono">
                            ({group.items.length} {group.items.length === 1 ? 'item' : 'items'})
                          </span>
                        </div>
                        <div className={`text-xs font-semibold font-mono px-2.5 py-0.5 rounded-full border shadow-xs ${
                          group.dayNet >= 0 
                            ? 'bg-[var(--status-income-bg)] text-[var(--status-income-text)] border-[var(--status-income-border)]'
                            : 'bg-[var(--status-expense-bg)] text-[var(--status-expense-text)] border-[var(--status-expense-border)]'
                        }`}>
                          Day Total: {group.dayNet >= 0 ? '+' : '-'}${Math.abs(group.dayNet).toFixed(2)}
                        </div>
                      </div>

                      {/* Items in Day */}
                      <div className="space-y-3 relative">
                        {group.items.map((tx) => {
                          const mode = paymentModeById.get(tx.paymentModeId);
                          const toMode = tx.toPaymentModeId ? paymentModeById.get(tx.toPaymentModeId) : null;
                          const isCancelled = tx.status === 'cancelled';
                          const isSelected = selectedTxIds.has(tx.id);

                          // Resolved banner objects for this transaction (O(1) map lookup)
                          const txBanners = (tx.bannerIds || [])
                            .map(bId => bannerById.get(bId))
                            .filter((b): b is Banner => Boolean(b));

                          // Filter banners that are currently active in multi-track (O(1) set lookup)
                          const activeTxBanners = txBanners.filter(b => activeFeedBannerIds.has(b.id));
                          const activeTxBannerIds = new Set(activeTxBanners.map(b => b.id));

                          // Build multi-color gradient style for left edge stripe
                          const leftEdgeStyle: React.CSSProperties = {};
                          if (txBanners.length === 1) {
                            leftEdgeStyle.backgroundColor = txBanners[0].color;
                          } else if (txBanners.length > 1) {
                            const stepPercent = 100 / txBanners.length;
                            const stops = txBanners.map((b, idx) => {
                              const start = (idx * stepPercent).toFixed(1);
                              const end = ((idx + 1) * stepPercent).toFixed(1);
                              return `${b.color} ${start}%, ${b.color} ${end}%`;
                            }).join(', ');
                            leftEdgeStyle.background = `linear-gradient(to bottom, ${stops})`;
                          }

                          return (
                            <div key={tx.id} className="relative flex items-stretch">
                              {/* Horizontal Branch Connectors from the Outer Left Gutter into Card */}
                              {showMultiTrack && (
                                <div 
                                  className="absolute select-none pointer-events-none hidden sm:block z-10"
                                  style={{ 
                                    left: `-${gutterWidthPx}px`, 
                                    width: `${gutterWidthPx}px`,
                                    top: 0,
                                    bottom: 0
                                  }}
                                >
                                  {activeFeedBanners.map((banner, bIdx) => {
                                    const isLinked = activeTxBannerIds.has(banner.id);
                                    if (!isLinked) return null;

                                    const lineLeftPx = bIdx * 18 + 10;
                                    const linkedIndex = activeTxBanners.findIndex(b => b.id === banner.id);
                                    const totalLinked = activeTxBanners.length;
                                    const topOffsetPercent = totalLinked === 1 ? 50 : Math.round(((linkedIndex + 1) / (totalLinked + 1)) * 100);
                                    const connectorWidthPx = gutterWidthPx - lineLeftPx;

                                    return (
                                      <div 
                                        key={banner.id}
                                        className="absolute -translate-y-1/2 flex items-center pointer-events-auto"
                                        style={{ 
                                          left: `${lineLeftPx}px`,
                                          top: `${topOffsetPercent}%` 
                                        }}
                                      >
                                        {/* Connector bullet node on the vertical track */}
                                        <div 
                                          className="w-3 h-3 rounded-full border-2 border-[var(--bg-primary)] shadow-md -translate-x-1/2 shrink-0 transition-transform hover:scale-125 cursor-pointer relative"
                                          style={{ 
                                            backgroundColor: banner.color,
                                            boxShadow: `0 0 8px ${banner.color}, 0 0 3px rgba(255, 255, 255, 0.7)`
                                          }}
                                          title={`Linked to: ${banner.name}`}
                                        />
                                        {/* Horizontal branch line connecting into the card */}
                                        <div 
                                          className="h-[2px] transition-all"
                                          style={{ 
                                            width: `${connectorWidthPx}px`, 
                                            backgroundColor: banner.color,
                                            marginLeft: '-1px'
                                          }}
                                        />
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Transaction Card (GPU-safe surface without per-row backdrop-filter) */}
                              <div
                                className={`feed-tx-card apple-card-interactive p-3.5 sm:p-4 flex flex-1 flex-col justify-between gap-3 relative transition-all overflow-hidden ${
                                  isCancelled ? 'opacity-55' : ''
                                } ${
                                  isSelected ? 'ring-2 ring-[var(--accent)] bg-[var(--accent-bg)]/30' : ''
                                }`}
                                onClick={isSelectionMode ? (e) => {
                                  if ((e.target as HTMLElement).closest('input, button, a, label')) return;
                                  handleToggleTxSelection(tx.id);
                                } : undefined}
                              >
                                {/* Left Accent Stripe: Divided equally among all associated banners */}
                                {bannerLineMode !== 'off' && txBanners.length > 0 && (
                                  <div 
                                    className="absolute left-0 top-0 bottom-0 w-1.5 transition-all shadow-xs"
                                    style={leftEdgeStyle}
                                    title={`Linked to: ${txBanners.map(b => b.name).join(', ')}`}
                                  />
                                )}

                                {/* Top Row: Left Icon, Description & Right Amount */}
                                <div className={`flex items-start gap-3 min-w-0 ${bannerLineMode !== 'off' && txBanners.length > 0 ? 'pl-1' : ''}`}>
                                  {/* Native accessible Checkbox in Selection Mode */}
                                  {isSelectionMode && (
                                    <label
                                      className="shrink-0 cursor-pointer pt-1 inline-flex items-center justify-center focus-ring-within rounded-full"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => handleToggleTxSelection(tx.id)}
                                        aria-label={`Select ${tx.description}, $${tx.amount.toFixed(2)}`}
                                        className="sr-only"
                                      />
                                      <span
                                        aria-hidden="true"
                                        className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all ${
                                          isSelected
                                            ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)] shadow-sm scale-110'
                                            : 'border-[var(--input-border)] bg-[var(--bg-secondary)] hover:border-[var(--accent)]'
                                        }`}
                                      >
                                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                      </span>
                                    </label>
                                  )}

                                  {/* Left circular tinted icon indicating transaction direction/category */}
                                  <div 
                                    className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border transition-all ${
                                      tx.type === 'expense'
                                        ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                                        : tx.type === 'income'
                                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                                        : 'bg-purple-500/15 text-purple-400 border-purple-500/25'
                                    }`}
                                  >
                                    {getCategoryIcon(tx.category, tx.type)}
                                  </div>

                                  {/* Title (up to 2 lines) & Metadata */}
                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    <div className="flex items-start justify-between gap-2.5">
                                      <h3 className={`text-sm font-semibold leading-snug line-clamp-2 ${
                                        isCancelled ? 'line-through text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
                                      }`}>
                                        {tx.description}
                                      </h3>

                                      {/* Bold Right-aligned Amount */}
                                      <div className="text-right shrink-0">
                                        <span 
                                          className={`text-base sm:text-lg font-bold font-mono ${
                                            isCancelled 
                                              ? 'text-[var(--text-secondary)] line-through' 
                                              : tx.type === 'expense' 
                                              ? 'text-[var(--status-expense-text)]' 
                                              : tx.type === 'income' 
                                              ? 'text-[var(--status-income-text)]' 
                                              : 'text-[var(--status-accent-text)]'
                                          }`}
                                        >
                                          {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}${tx.amount.toFixed(2)}
                                        </span>
                                        {tx.type === 'transfer' && tx.fee !== undefined && tx.fee > 0 && (
                                          <div className={`text-[10px] font-semibold font-mono text-[var(--status-expense-text)] ${
                                            isCancelled ? 'line-through opacity-60' : ''
                                          }`}>
                                            -${tx.fee.toFixed(2)} fee
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* Metadata pills row */}
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      {/* Account pill */}
                                      {mode && (
                                        <span 
                                          className="text-[11px] px-2 py-0.5 rounded-md font-medium flex items-center gap-1 border border-black/10 text-white shadow-xs"
                                          style={{ backgroundColor: mode.color }}
                                        >
                                          {renderModeIcon(mode.icon, "w-3 h-3")}
                                          <span>{mode.name}</span>
                                        </span>
                                      )}

                                      {/* Transfer Destination Mode */}
                                      {toMode && (
                                        <span 
                                          className="text-[11px] px-2 py-0.5 rounded-md font-medium flex items-center gap-1 border border-black/10 text-white shadow-xs"
                                          style={{ backgroundColor: toMode.color }}
                                        >
                                          → {toMode.name}
                                        </span>
                                      )}

                                      {/* Category tag */}
                                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-light)] text-[var(--text-secondary)] font-medium">
                                        {tx.category}
                                      </span>

                                      {/* Banner Badges */}
                                      {txBanners.map(banner => (
                                        <span
                                          key={banner.id}
                                          className="text-[10px] px-2 py-0.5 rounded-md font-medium flex items-center gap-1 text-white shadow-xs"
                                          style={{ backgroundColor: banner.color }}
                                          title={`Linked to banner: ${banner.name}`}
                                        >
                                          <Bookmark className="w-2.5 h-2.5" />
                                          <span>{banner.name}</span>
                                        </span>
                                      ))}

                                      {/* Recurrence & Due Date badges */}
                                      {tx.recurrence && tx.recurrence !== 'none' && (
                                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-400 border border-purple-500/20 font-medium flex items-center gap-1">
                                          <Repeat className="w-2.5 h-2.5" />
                                          <span>{formatRecurrenceLabel(tx.recurrence, tx.recurrenceDayOfWeek, tx.recurrenceDayOfMonth)}</span>
                                        </span>
                                      )}

                                      {tx.recurrence && tx.recurrence !== 'none' && (() => {
                                        const dueInfo = getRecurrenceDueInfo(tx.nextDueDate, todayDateStr);
                                        if (!dueInfo) return null;
                                        if (dueInfo.isOverdue) {
                                          return (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/30 font-medium flex items-center gap-1">
                                              <Clock className="w-2.5 h-2.5" /> Overdue ({Math.abs(dueInfo.diffDays)}d)
                                            </span>
                                          );
                                        }
                                        if (dueInfo.isDueToday) {
                                          return (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 font-medium flex items-center gap-1">
                                              <Bell className="w-2.5 h-2.5" /> Due Today
                                            </span>
                                          );
                                        }
                                        if (dueInfo.isDueSoon) {
                                          return (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 font-medium flex items-center gap-1">
                                              <Clock className="w-2.5 h-2.5" /> In {dueInfo.diffDays}d
                                            </span>
                                          );
                                        }
                                        return (
                                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border-light)] font-medium">
                                            Next: {dueInfo.formattedDueDate}
                                          </span>
                                        );
                                      })()}

                                      {/* Cancelled badge */}
                                      {isCancelled && (
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium">
                                          Not Deducted
                                        </span>
                                      )}
                                    </div>

                                    {/* Additional notes */}
                                    {tx.notes && !/^\+?[\d.]+\$?\s*(transfer\s*)?(fee|charge)$/i.test(tx.notes.trim()) && (
                                      <div className="text-xs text-[var(--text-secondary)] italic pt-0.5">
                                        "{tx.notes}"
                                      </div>
                                    )}

                                    {/* Inline Quick Action Icons on Bottom Right */}
                                    <div className="flex items-center justify-end gap-1 pt-1 border-t border-[var(--border-light)]/40 mt-1">
                                      <IconButton
                                        ariaLabel={`Repeat ${tx.description} for today`}
                                        onClick={(e) => { e.stopPropagation(); handleRepeatTransaction(tx); }}
                                        className="p-1.5 rounded-lg hover:bg-[var(--status-accent-bg)] text-[var(--text-secondary)] hover:text-[var(--status-accent-text)] transition-colors cursor-pointer"
                                        title="Repeat / Log again for today"
                                        icon={<Repeat className="w-3.5 h-3.5" />}
                                      />
                                      <IconButton
                                        ariaLabel={`Repeat ${tx.description} on a specific date`}
                                        onClick={(e) => { e.stopPropagation(); setRepeatDateTx(tx); }}
                                        className="p-1.5 rounded-lg hover:bg-[var(--status-accent-bg)] text-[var(--text-secondary)] hover:text-[var(--status-accent-text)] transition-colors cursor-pointer"
                                        title="Repeat on a specific date"
                                        icon={<CalendarPlus className="w-3.5 h-3.5" />}
                                      />
                                      <IconButton
                                        ariaLabel={`Edit ${tx.description}`}
                                        onClick={(e) => { e.stopPropagation(); setEditingTx(tx); setIsTxModalOpen(true); }}
                                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                                        title="Edit transaction"
                                        icon={<Edit3 className="w-3.5 h-3.5" />}
                                      />
                                      <IconButton
                                        ariaLabel={`Delete ${tx.description}`}
                                        onClick={(e) => { e.stopPropagation(); handleDeleteTransaction(tx.id); }}
                                        className="p-1.5 rounded-lg hover:bg-[var(--status-expense-bg)] text-[var(--status-expense-text)] transition-colors cursor-pointer"
                                        title="Delete transaction"
                                        icon={<Trash2 className="w-3.5 h-3.5" />}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    );
                  })}

                  {/* Incremental Day-Group Pagination Footer */}
                  {paginatedFeed.remainingTxCount > 0 && (
                    <div
                      ref={feedLoadMoreSentinelRef}
                      className="pt-2 pb-4 flex flex-col items-center justify-center gap-2"
                    >
                      <p className="text-[11px] text-[var(--text-secondary)] font-mono">
                        Showing {paginatedFeed.visibleTxCount} of {paginatedFeed.totalTxCount} transactions
                      </p>
                      <button
                        type="button"
                        onClick={() => setVisibleTxBudget(prev => prev + FEED_PAGE_SIZE)}
                        className="apple-btn apple-btn-secondary text-xs font-semibold px-4 py-2"
                      >
                        Load more ({paginatedFeed.remainingTxCount} remaining)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </section>

        {/* Vault Footer Badge */}
        <VaultFooterBadge 
          totalEntries={dataState.transactions.length} 
          onClickVault={() => setIsSyncModalOpen(true)} 
        />
      </>
    )}
  </main>

  {/* Fixed Bottom Navigation Bar & Center FAB (Mobile Viewport) */}
  <BottomNavBar
    activeTab={mobileTab}
    onChangeTab={(tab) => {
      setMobileTab(tab);
      if (tab === 'analytics') {
        setShowAnalytics(true);
      } else {
        setShowAnalytics(false);
      }
    }}
    onOpenAddTransaction={() => {
      setEditingTx(null);
      setIsTxModalOpen(true);
    }}
    recurringDueCount={upcomingRecurring.filter(r => r.dueInfo?.isDueToday || r.dueInfo?.isOverdue).length}
    isVisible={isBottomNavVisible}
  />
        </div>

  {/* Filter Bottom-Sheet Drawer */}
  <FilterSheetModal
    isOpen={isFilterSheetOpen}
    onClose={() => setIsFilterSheetOpen(false)}
    availableMonths={availableMonths}
    categories={dataState.categories}
    paymentModes={dataState.paymentModes}
    selectedMonthFilter={selectedMonthFilter}
    onSelectMonth={setSelectedMonthFilter}
    selectedCategoryFilter={selectedCategoryFilter}
    onSelectCategory={setSelectedCategoryFilter}
    selectedTypeFilter={selectedTypeFilter}
    onSelectType={setSelectedTypeFilter}
    selectedModeFilter={selectedModeFilter}
    onSelectMode={setSelectedModeFilter}
    onResetFilters={handleResetAllFilters}
  />

      {/* Modals */}
      <ThemeModal
        isOpen={isThemeModalOpen}
        onClose={() => setIsThemeModalOpen(false)}
        currentMode={currentMode}
        onToggleMode={handleToggleTheme}
        onSelectMode={handleSelectThemeMode}
      />

      <TransactionModal
        isOpen={isTxModalOpen}
        onClose={() => { setIsTxModalOpen(false); setEditingTx(null); }}
        onSave={handleSaveTransaction}
        modes={dataState.paymentModes}
        categories={dataState.categories}
        banners={dataState.banners}
        transactions={dataState.transactions}
        initialTransaction={editingTx}
        onManageCategories={() => setIsCategoriesModalOpen(true)}
        onManageBanners={() => setIsBannersModalOpen(true)}
        onManageModes={() => setIsModesModalOpen(true)}
      />

      <PaymentModesModal
        isOpen={isModesModalOpen}
        onClose={() => setIsModesModalOpen(false)}
        modes={dataState.paymentModes}
        onSaveModes={handleSavePaymentModes}
      />

      <CategoriesModal
        isOpen={isCategoriesModalOpen}
        onClose={() => setIsCategoriesModalOpen(false)}
        categories={dataState.categories}
        transactions={dataState.transactions}
        onSaveCategories={handleSaveCategories}
        onRenameCategory={handleRenameCategory}
      />

      <BannersModal
        isOpen={isBannersModalOpen}
        onClose={() => setIsBannersModalOpen(false)}
        banners={dataState.banners || []}
        transactions={dataState.transactions}
        onSaveBanners={handleSaveBanners}
        onDeleteBanner={handleDeleteBanner}
      />

      <ImportExportModal
        isOpen={isImportExportOpen}
        onClose={() => {
          setIsImportExportOpen(false);
          setSharedKeepText(null);
          setImportExportInitialTab('json');
        }}
        currentState={dataState}
        onUpdateState={handleUpdateDataState}
        initialTab={sharedKeepText ? 'keep' : importExportInitialTab}
        initialKeepText={sharedKeepText || undefined}
        autoBackupSettings={autoBackupSettings}
        onUpdateAutoBackupSettings={setAutoBackupSettings}
        onManualBackupSuccess={handleManualBackupRecorded}
      />

      <SyncModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
      />

      <RepeatDateModal
        isOpen={Boolean(repeatDateTx)}
        transaction={repeatDateTx}
        todayStr={todayDateStr}
        onClose={() => setRepeatDateTx(null)}
        onConfirm={handleRepeatTransactionOnDate}
      />

      <KeepExportModal
        isOpen={isKeepExportOpen}
        transactions={selectedTransactionsForExport}
        paymentModes={dataState.paymentModes}
        onClose={() => setIsKeepExportOpen(false)}
        onCopied={(count) => {
          setToastMessage(`Copied ${count} ${count === 1 ? 'transaction' : 'transactions'} in Google Keep format`);
          setTimeout(() => setToastMessage(null), 2500);
        }}
      />

      {/* Pending Folder Permission Prompt for Due Auto-Backup */}
      {pendingBackupPrompt && (
        <button
          type="button"
          onClick={() => triggerAutoBackup(dataStateRef.current, autoBackupSettingsRef.current, true)}
          className="fixed bottom-20 right-6 z-50 px-4 py-2.5 rounded-xl glass-panel border border-[var(--status-warning-border)] text-xs font-semibold text-[var(--status-warning-text)] flex items-center gap-2 shadow-2xl backdrop-blur-md transition-colors cursor-pointer"
        >
          <span>Auto-backup due — Click to authorize folder & save</span>
        </button>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="rui-bubble fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl glass-panel border border-[var(--status-income-border)] text-xs font-semibold text-[var(--status-income-text)] flex items-center gap-2 shadow-2xl backdrop-blur-md">
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
      </ResponsiveUiProvider>
    </LiveAnnouncerProvider>
  );
};

interface LiveAnnouncementBridgeProps {
  toastMessage: string | null;
  pendingBackupPrompt: boolean;
  filteredCount: number;
  selectedCount: number;
  isSelectionMode: boolean;
}

const LiveAnnouncementBridge: React.FC<LiveAnnouncementBridgeProps> = ({
  toastMessage,
  pendingBackupPrompt,
  filteredCount,
  selectedCount,
  isSelectionMode,
}) => {
  const { announcePolite, announceDebounced } = useLiveAnnouncer();
  const isFirstFilterRef = React.useRef(true);
  const isFirstSelectRef = React.useRef(true);

  useEffect(() => {
    if (toastMessage) announcePolite(toastMessage);
  }, [toastMessage, announcePolite]);

  useEffect(() => {
    if (pendingBackupPrompt) {
      announcePolite('Auto-backup due. Authorize folder to save.');
    }
  }, [pendingBackupPrompt, announcePolite]);

  useEffect(() => {
    if (isFirstFilterRef.current) {
      isFirstFilterRef.current = false;
      return;
    }
    announceDebounced(
      'feed-count',
      `Showing ${filteredCount} ${filteredCount === 1 ? 'transaction' : 'transactions'}.`,
      350
    );
  }, [filteredCount, announceDebounced]);

  useEffect(() => {
    if (isFirstSelectRef.current) {
      isFirstSelectRef.current = false;
      return;
    }
    if (isSelectionMode) {
      announceDebounced('selection-count', `${selectedCount} selected.`, 250);
    }
  }, [selectedCount, isSelectionMode, announceDebounced]);

  return null;
};

export default App;
