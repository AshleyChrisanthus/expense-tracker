import type { ExpenseDataState } from '../../types/expense';
import { db } from '../../db/index';
import type {
  SyncConfig,
  SyncStatus,
  SyncStatusState,
  SyncTombstone,
  DecryptedSyncPayload,
  SyncProviderType
} from './types';
import {
  generateSecretKey,
  generateVaultId,
  encryptPayload,
  decryptPayload
} from './crypto';
import { mergeSyncPayload, pruneTombstones } from './merger';
import {
  createLockerAdapter,
  DEFAULT_CLOUDFLARE_WORKER_URL,
  probeEndpoint,
  type EndpointProbeResult
} from './backend';

const CONFIG_STORAGE_KEY = 'expense_tracker_sync_config_v1';
const TOMBSTONES_STORAGE_KEY = 'expense_tracker_sync_tombstones_v1';
const DEVICE_ID_KEY = 'expense_tracker_device_id_v1';
const VISIBILITY_SYNC_COOLDOWN_MS = 60_000;

export const CANONICAL_HOSTED_URL = 'https://waxen-acorn-7854.here.now';

export class SyncManager {
  private config: SyncConfig | null = null;
  private status: SyncStatus = {
    state: 'disconnected',
    lastSyncedAt: null
  };
  private statusListeners: Array<(status: SyncStatus) => void> = [];
  private stateChangeListeners: Array<(newState: ExpenseDataState) => void> = [];
  private debounceTimer: any = null;
  private isSyncing = false;
  private lastSyncAttemptAt = 0;
  private currentLocalStateProvider: (() => ExpenseDataState) | null = null;

  constructor() {
    this.loadConfig();
    this.setupLifecycleListeners();
  }

  // Device ID
  getDeviceId(): string {
    if (typeof localStorage === 'undefined') return 'dev_test';
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  }

  // Set provider for current in-memory / React state
  setStateProvider(provider: () => ExpenseDataState): void {
    this.currentLocalStateProvider = provider;
  }

  onStateChange(fn: (newState: ExpenseDataState) => void): () => void {
    this.stateChangeListeners.push(fn);
    return () => {
      this.stateChangeListeners = this.stateChangeListeners.filter(l => l !== fn);
    };
  }

  // Config Persistence
  loadConfig(): SyncConfig | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) {
        this.config = JSON.parse(raw);
        if (this.config) {
          if (this.config.enabled) {
            this.setStatus('synced', this.config.lastSyncedAt ? new Date(this.config.lastSyncedAt) : null);
          } else {
            this.setStatus('disconnected', null);
          }
          return this.config;
        }
      }
    } catch (_) {}
    this.config = null;
    this.setStatus('disconnected', null);
    return null;
  }

  saveConfig(newConfig: SyncConfig | null): void {
    this.config = newConfig;
    if (typeof localStorage === 'undefined') return;
    if (newConfig) {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(newConfig));
      this.setStatus('synced', newConfig.lastSyncedAt ? new Date(newConfig.lastSyncedAt) : null);
    } else {
      localStorage.removeItem(CONFIG_STORAGE_KEY);
      this.setStatus('disconnected', null);
    }
  }

  getConfig(): SyncConfig | null {
    return this.config;
  }

  isConfigured(): boolean {
    return !!(this.config && this.config.enabled && this.config.vaultId && this.config.secretKey);
  }

  // Status Management
  getStatus(): SyncStatus {
    return { ...this.status, vaultId: this.config?.vaultId };
  }

  onStatusChange(fn: (status: SyncStatus) => void): () => void {
    this.statusListeners.push(fn);
    fn(this.getStatus());
    return () => {
      this.statusListeners = this.statusListeners.filter((l) => l !== fn);
    };
  }

  private setStatus(state: SyncStatusState, lastSyncedAt: Date | null, errorMessage?: string): void {
    const currentState = this.getLocalState();
    this.status = {
      state,
      lastSyncedAt,
      errorMessage,
      vaultId: this.config?.vaultId,
      itemCount: state === 'synced' && currentState ? currentState.transactions.length : undefined
    };
    for (const listener of this.statusListeners) {
      try {
        listener(this.getStatus());
      } catch (_) {}
    }
  }

  // Tombstones
  getLocalTombstones(): SyncTombstone[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(TOMBSTONES_STORAGE_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          return pruneTombstones(list);
        }
      }
    } catch (_) {}
    return [];
  }

  saveLocalTombstones(tombstones: SyncTombstone[]): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(TOMBSTONES_STORAGE_KEY, JSON.stringify(pruneTombstones(tombstones)));
    } catch (_) {}
  }

  private persistConfigOnly(): void {
    if (typeof localStorage === 'undefined' || !this.config) return;
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(this.config));
    } catch (_) {}
  }

  private markLocalDirty(): void {
    if (!this.config || this.config.hasPendingLocalChanges) return;
    this.config.hasPendingLocalChanges = true;
    this.persistConfigOnly();
  }

  recordDeletion(id: string, type: 'transaction' | 'paymentMode' | 'category' | 'banner'): void {
    const tombstones = this.getLocalTombstones();
    tombstones.push({
      id,
      type,
      deletedAt: new Date().toISOString()
    });
    this.saveLocalTombstones(tombstones);
    this.markLocalDirty();

    if (this.isConfigured()) {
      this.schedulePush();
    }
  }

  // Get current local state
  getLocalState(): ExpenseDataState {
    if (this.currentLocalStateProvider) {
      return this.currentLocalStateProvider();
    }
    return {
      version: 1,
      transactions: [],
      paymentModes: [],
      categories: [],
      banners: []
    };
  }

  // Pairing & URLs
  getCanonicalUrl(): string {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) {
      return CANONICAL_HOSTED_URL;
    }
    const origin = window.location.origin;
    if (origin.startsWith('http') && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
      return origin;
    }
    return CANONICAL_HOSTED_URL;
  }

  generatePairingUrl(vaultId: string, secretKey: string, provider: SyncProviderType = 'custom', endpoint?: string): string {
    const canonical = this.getCanonicalUrl();
    let url = `${canonical}/#sync=v1:${encodeURIComponent(vaultId)}:${encodeURIComponent(secretKey)}:${provider}`;
    if (endpoint && endpoint !== DEFAULT_CLOUDFLARE_WORKER_URL) {
      url += `:${encodeURIComponent(endpoint)}`;
    }
    return url;
  }

  getDefaultEndpoint(): string {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem('expense_tracker_sync_endpoint_override');
      if (stored) {
        return stored;
      }
    }
    return DEFAULT_CLOUDFLARE_WORKER_URL;
  }

  async createNewVault(provider: SyncProviderType = 'custom', endpoint?: string): Promise<SyncConfig> {
    const vaultId = generateVaultId();
    const secretKey = await generateSecretKey();
    const deviceId = this.getDeviceId();

    const config: SyncConfig = {
      enabled: true,
      vaultId,
      secretKey,
      provider,
      customEndpoint: endpoint || this.getDefaultEndpoint(),
      autoSync: true,
      deviceId,
      lastSyncedEtag: null,
      lastSyncedRevision: null,
      hasPendingLocalChanges: true
    };

    this.saveConfig(config);

    // Initial push (Local-First: do not throw or fail vault creation if remote endpoint is offline/undeployed)
    try {
      await this.syncNow();
    } catch (pushErr: any) {
      console.warn('[Sync] Vault created locally; initial remote sync pending:', pushErr.message);
      this.setStatus(
        'offline',
        null,
        'Vault created locally. Remote sync endpoint unreachable (Cloudflare Worker not deployed yet or offline).'
      );
    }
    return config;
  }

  updateEndpoint(newEndpoint: string): void {
    const cleanEndpoint = newEndpoint.trim();
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('expense_tracker_sync_endpoint_override', cleanEndpoint);
    }
    if (!this.config) return;
    this.config.customEndpoint = cleanEndpoint;
    this.config.lastSyncedEtag = null;
    this.config.lastSyncedRevision = null;
    this.config.hasPendingLocalChanges = true;
    this.saveConfig(this.config);
    this.schedulePush();
  }

  async testEndpointConnection(customUrl?: string): Promise<EndpointProbeResult> {
    const target = customUrl || this.config?.customEndpoint || this.getDefaultEndpoint();
    return probeEndpoint(target);
  }

  joinVault(vaultId: string, secretKey: string, provider: SyncProviderType = 'custom', endpoint?: string): SyncConfig {
    const deviceId = this.getDeviceId();
    const config: SyncConfig = {
      enabled: true,
      vaultId,
      secretKey,
      provider,
      customEndpoint: endpoint || DEFAULT_CLOUDFLARE_WORKER_URL,
      autoSync: true,
      deviceId,
      lastSyncedEtag: null,
      lastSyncedRevision: null,
      hasPendingLocalChanges: false
    };
    this.saveConfig(config);
    return config;
  }

  disconnectVault(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.saveConfig(null);
    this.setStatus('disconnected', null);
  }

  checkUrlHashForPairing(options?: {
    confirmed?: boolean;
    confirmPairing?: (details: {
      vaultId: string;
      provider: SyncProviderType;
      customEndpoint: string;
    }) => boolean;
  }): boolean {
    if (typeof window === 'undefined' || !window.location) return false;
    try {
      const hash = window.location.hash;
      if (!hash || !hash.includes('sync=v1:')) return false;

      const match = hash.match(/sync=v1:([^:]+):([^:]+)(?::([^:]+))?(?::(.+))?/);

      // Security: immediately scrub hash from URL address bar so key is not leaked
      window.history?.replaceState?.(null, '', window.location.pathname + window.location.search);

      if (!match) return false;

      const vaultId = decodeURIComponent(match[1]);
      const secretKey = decodeURIComponent(match[2]);
      const provider = (match[3] as SyncProviderType) || 'custom';
      const customEndpoint = match[4] ? decodeURIComponent(match[4]) : DEFAULT_CLOUDFLARE_WORKER_URL;

      if (provider === 'custom' && customEndpoint) {
        let parsedUrl: URL;
        try {
          parsedUrl = new URL(customEndpoint);
        } catch {
          console.warn('[Sync] Rejected pairing link with invalid endpoint URL.');
          return false;
        }
        const isLocalHttp =
          parsedUrl.protocol === 'http:' &&
          (parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1');
        if (parsedUrl.protocol !== 'https:' && !isLocalHttp) {
          console.warn('[Sync] Rejected pairing link with unsafe endpoint protocol:', parsedUrl.protocol);
          return false;
        }
      }

      let confirmed = false;
      if (options?.confirmed === true) {
        confirmed = true;
      } else if (typeof options?.confirmPairing === 'function') {
        confirmed = Boolean(options.confirmPairing({ vaultId, provider, customEndpoint }));
      } else if (typeof window.confirm === 'function') {
        const endpointLabel =
          provider === 'custom'
            ? customEndpoint || 'Default Worker'
            : provider;
        const replaceNote = this.isConfigured()
          ? '\n\nWarning: This will replace your currently connected sync vault.'
          : '';
        confirmed = window.confirm(
          `Pair this device with Expense Tracker E2EE Cloud Sync?\n\nVault ID: ${vaultId}\nEndpoint: ${endpointLabel}${replaceNote}\n\nOnly confirm if you opened your own pairing link.`
        );
      }

      if (!confirmed) return false;

      this.joinVault(vaultId, secretKey, provider, customEndpoint);
      this.syncNow().catch((err) => {
        console.warn('[Sync] Initial sync on pairing error:', err);
      });
      return true;
    } catch (_) {}
    return false;
  }

  // Bi-directional E2EE Sync Cycle with ETag/304 conditional GET, dirty gating, and Dexie delta persistence
  async syncNow(options?: { force?: boolean }): Promise<void> {
    if (!this.isConfigured() || !this.config) return;
    if (this.isSyncing) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setStatus('offline', this.config.lastSyncedAt ? new Date(this.config.lastSyncedAt) : null);
      return;
    }

    this.isSyncing = true;
    this.lastSyncAttemptAt = Date.now();
    this.setStatus('syncing', this.config.lastSyncedAt ? new Date(this.config.lastSyncedAt) : null);

    try {
      const adapter = createLockerAdapter(this.config);
      let remoteEnvelope: any = null;
      let remoteEtag: string | null = this.config.lastSyncedEtag ?? null;
      let remoteRevision: number | undefined =
        typeof this.config.lastSyncedRevision === 'number' && Number.isInteger(this.config.lastSyncedRevision)
          ? this.config.lastSyncedRevision
          : undefined;
      let getStatus: 'ok' | 'not_modified' | 'not_found' = 'not_found';

      if (typeof adapter.getConditional === 'function') {
        const res = await adapter.getConditional(
          this.config.vaultId,
          this.config.lastSyncedEtag ? { ifNoneMatch: this.config.lastSyncedEtag } : undefined
        );
        getStatus = res.status;
        if (res.status === 'not_modified') {
          remoteEtag = res.etag || this.config.lastSyncedEtag || null;
          if (typeof res.revision === 'number' && Number.isInteger(res.revision)) {
            remoteRevision = res.revision;
          }
          if (!this.config.hasPendingLocalChanges && !options?.force) {
            const now = new Date();
            this.config.lastSyncedAt = now.toISOString();
            this.config.lastSyncedEtag = remoteEtag;
            this.config.lastSyncedRevision = remoteRevision ?? null;
            this.config.hasPendingLocalChanges = false;
            this.saveConfig(this.config);
            this.setStatus('synced', now);
            return;
          }
          // Dirty local state + 304 Not Modified: skip decrypt & merge and proceed directly to upload.
        } else if (res.status === 'ok') {
          remoteEnvelope = res.envelope;
          remoteEtag = res.etag;
          if (typeof res.revision === 'number' && Number.isInteger(res.revision)) {
            remoteRevision = res.revision;
          } else if (
            remoteEnvelope &&
            typeof remoteEnvelope.revision === 'number' &&
            Number.isInteger(remoteEnvelope.revision)
          ) {
            remoteRevision = remoteEnvelope.revision;
          }
        } else {
          remoteEtag = null;
          remoteRevision = undefined;
        }
      } else {
        remoteEnvelope = await adapter.get(this.config.vaultId);
        getStatus = remoteEnvelope ? 'ok' : 'not_found';
        remoteRevision =
          remoteEnvelope &&
          typeof remoteEnvelope.revision === 'number' &&
          Number.isInteger(remoteEnvelope.revision)
            ? remoteEnvelope.revision
            : undefined;
      }

      let remotePayload: DecryptedSyncPayload | null = null;
      if (getStatus === 'ok' && remoteEnvelope) {
        try {
          remotePayload = await decryptPayload(remoteEnvelope, this.config.secretKey);
        } catch (decryptErr: any) {
          throw new Error(`Decryption failed: Incorrect secret key or corrupted data. (${decryptErr.message})`);
        }
      }

      const localState = this.getLocalState();
      const localTombstones = this.getLocalTombstones();

      let mergedTx = localState.transactions;
      let mergedModes = localState.paymentModes;
      let mergedCategories = localState.categories;
      let mergedBanners = localState.banners || [];
      let mergedTombstones = localTombstones;
      let shouldUpload = getStatus === 'not_found' || getStatus === 'not_modified' || Boolean(options?.force);

      if (remotePayload) {
        const mergeResult = mergeSyncPayload(
          localState.transactions,
          localState.paymentModes,
          localState.categories,
          localState.banners || [],
          localTombstones,
          remotePayload
        );

        mergedTx = mergeResult.mergedTransactions;
        mergedModes = mergeResult.mergedPaymentModes;
        mergedCategories = mergeResult.mergedCategories;
        mergedBanners = mergeResult.mergedBanners;
        mergedTombstones = mergeResult.mergedTombstones;
        shouldUpload = mergeResult.remoteNeedsUpdate || Boolean(options?.force);

        if (mergeResult.hasChanges) {
          const updatedState: ExpenseDataState = {
            version: 1,
            transactions: mergedTx,
            paymentModes: mergedModes,
            categories: mergedCategories,
            banners: mergedBanners
          };

          // Apply incremental delta to Dexie IndexedDB (never wipes tables)
          await db.applySyncDelta(mergeResult.delta);
          this.saveLocalTombstones(mergedTombstones);

          // Notify React components
          for (const listener of this.stateChangeListeners) {
            try {
              listener(updatedState);
            } catch (_) {}
          }
        }
      }

      if (!shouldUpload) {
        const now = new Date();
        this.config.lastSyncedAt = now.toISOString();
        this.config.lastSyncedEtag = remoteEtag ?? this.config.lastSyncedEtag ?? null;
        this.config.lastSyncedRevision = remoteRevision ?? this.config.lastSyncedRevision ?? null;
        this.config.hasPendingLocalChanges = false;
        this.saveConfig(this.config);
        this.setStatus('synced', now);
        return;
      }

      // Package and encrypt current merged state for cloud upload
      const newPayload: DecryptedSyncPayload = {
        version: 1,
        updatedAt: new Date().toISOString(),
        deviceId: this.config.deviceId,
        transactions: mergedTx,
        paymentModes: mergedModes,
        categories: mergedCategories,
        banners: mergedBanners,
        tombstones: mergedTombstones
      };

      const encryptedEnvelope = await encryptPayload(
        newPayload,
        this.config.secretKey,
        this.config.deviceId
      );
      if (remoteRevision !== undefined) {
        encryptedEnvelope.expectedRevision = remoteRevision;
      }

      let uploadedEtag: string | null = null;
      let uploadedRevision: number | null = null;
      if (typeof adapter.putWithResult === 'function') {
        const putRes = await adapter.putWithResult(this.config.vaultId, encryptedEnvelope);
        uploadedEtag = putRes.etag;
        uploadedRevision = putRes.revision ?? null;
      } else {
        await adapter.put(this.config.vaultId, encryptedEnvelope);
      }

      const now = new Date();
      this.config.lastSyncedAt = now.toISOString();
      this.config.lastSyncedEtag = uploadedEtag ?? null;
      this.config.lastSyncedRevision = uploadedRevision ?? null;
      this.config.hasPendingLocalChanges = false;
      this.saveConfig(this.config);
      this.setStatus('synced', now);
    } catch (err: any) {
      console.warn('[Sync] Sync failed:', err);
      let userMessage = err.message || 'Sync error';
      if (err.message === 'Failed to fetch' || err.message?.includes('fetch failed')) {
        if (this.config.customEndpoint?.includes('workers.dev')) {
          userMessage = 'Cloudflare Worker not deployed yet ("Failed to fetch"). Run "npm run deploy:worker" to deploy.';
        } else {
          userMessage = 'Could not reach sync endpoint (Network or CORS error).';
        }
      }
      this.setStatus(
        'error',
        this.config.lastSyncedAt ? new Date(this.config.lastSyncedAt) : null,
        userMessage
      );
      throw err;
    } finally {
      this.isSyncing = false;
    }
  }

  schedulePush(): void {
    if (!this.isConfigured()) return;
    this.markLocalDirty();
    if (this.debounceTimer) clearTimeout(this.debounceTimer);

    this.debounceTimer = setTimeout(() => {
      this.syncNow().catch((err) => {
        console.warn('[Sync] Scheduled push failed:', err);
      });
    }, 1500);
  }

  private setupLifecycleListeners(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;

    window.addEventListener('online', () => {
      if (this.isConfigured()) {
        this.syncNow().catch(() => {});
      }
    });

    window.addEventListener('offline', () => {
      if (this.isConfigured()) {
        this.setStatus('offline', this.config?.lastSyncedAt ? new Date(this.config.lastSyncedAt) : null);
      }
    });

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.isConfigured()) {
          if (
            this.config?.hasPendingLocalChanges ||
            Date.now() - this.lastSyncAttemptAt >= VISIBILITY_SYNC_COOLDOWN_MS
          ) {
            this.syncNow().catch(() => {});
          }
        }
      });
    }

    // Periodic heartbeat sync every 3 minutes while tab is active in foreground
    if (typeof window !== 'undefined' && typeof window.setInterval === 'function') {
      const timer = window.setInterval(() => {
        if (this.isConfigured() && typeof document !== 'undefined' && document.visibilityState === 'visible') {
          this.syncNow().catch(() => {});
        }
      }, 3 * 60 * 1000);
      if (timer && typeof (timer as any).unref === 'function') {
        (timer as any).unref();
      }
    }
  }
}

export const syncManager = new SyncManager();
