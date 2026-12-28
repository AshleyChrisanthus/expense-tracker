import type { EncryptedVaultEnvelope, SyncConfig } from './types';
import { base64UrlToBytes, deriveVaultAuthToken } from './crypto';

const VAULT_ID_REGEX = /^[A-Za-z0-9_-]{8,64}$/;
const SECRET_KEY_REGEX = /^[A-Za-z0-9_-]{42,44}$/;

export function validateVaultId(rawVaultId: string): string {
  const clean = (rawVaultId || '').trim();
  if (!VAULT_ID_REGEX.test(clean)) {
    throw new Error('Invalid Vault ID format. Expected 8-64 alphanumeric, underscore, or hyphen characters.');
  }
  return clean;
}

export function validateSecretKey(rawKey: string): string {
  const clean = (rawKey || '').trim();
  if (!SECRET_KEY_REGEX.test(clean)) {
    throw new Error('Invalid Secret Key format. Expected a valid 32-byte Base64URL key.');
  }
  let rawBytes: Uint8Array;
  try {
    rawBytes = base64UrlToBytes(clean);
  } catch {
    throw new Error('Invalid Secret Key encoding. Expected a valid 32-byte Base64URL key.');
  }
  if (rawBytes.byteLength !== 32) {
    throw new Error('Invalid Secret Key length. Expected a 32-byte (256-bit) Base64URL key.');
  }
  return clean;
}

export function validateSyncEndpoint(rawEndpoint: string): string {
  const clean = (rawEndpoint || '').trim().replace(/\/+$/, '');
  if (!clean) {
    throw new Error('Sync server endpoint is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('Sync server endpoint must be a valid URL.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Sync server endpoint must not include embedded credentials.');
  }
  const isLocalTarget = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  const isLocalRuntime =
    typeof window === 'undefined' ||
    !window.location ||
    window.location.protocol === 'file:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (parsed.protocol === 'https:') {
    // Allowed everywhere
  } else if (parsed.protocol === 'http:' && isLocalTarget && isLocalRuntime) {
    // Allowed only for local development loopback
  } else {
    throw new Error('Sync server endpoint must use https:// (or http://localhost during local development).');
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

function parseRevisionNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

export type CloudLockerGetResult =
  | { status: 'not_modified'; etag: string | null; revision?: number | null }
  | { status: 'not_found'; envelope: null; etag: null; revision?: number | null }
  | { status: 'ok'; envelope: EncryptedVaultEnvelope; etag: string | null; revision?: number | null };

export interface CloudLockerPutResult {
  success: boolean;
  etag: string | null;
  revision?: number | null;
}

export interface CloudLockerAdapter {
  get(vaultId: string): Promise<EncryptedVaultEnvelope | null>;
  put(vaultId: string, envelope: EncryptedVaultEnvelope): Promise<boolean>;
  getConditional?(
    vaultId: string,
    options?: { ifNoneMatch?: string | null }
  ): Promise<CloudLockerGetResult>;
  putWithResult?(
    vaultId: string,
    envelope: EncryptedVaultEnvelope,
    options?: { ifMatch?: string | null }
  ): Promise<CloudLockerPutResult>;
}

const rawEnvWorkerUrl =
  import.meta.env?.VITE_SYNC_WORKER_URL ||
  (globalThis as any).process?.env?.VITE_SYNC_WORKER_URL ||
  '';

export const DEFAULT_CLOUDFLARE_WORKER_URL: string = String(rawEnvWorkerUrl)
  .trim()
  .replace(/\/+$/, '');

/**
 * Default Public Zero-Knowledge REST Relay
 * Uses public REST storage endpoint for zero-configuration testing and syncing.
 * Note: Data is 100% client-side encrypted with AES-GCM (256-bit).
 */
export class RestfulApiRelayLocker implements CloudLockerAdapter {
  private endpoint = 'https://api.restful-api.dev/objects';

  async get(vaultId: string): Promise<EncryptedVaultEnvelope | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const res = await fetch(`${this.endpoint}/${encodeURIComponent(vaultId)}`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        signal: controller.signal
      });

      if (res.status === 404) return null;
      if (!res.ok) {
        throw new Error(`Cloud relay returned HTTP ${res.status}`);
      }

      const json = await res.json();
      if (json && json.data) {
        return json.data as EncryptedVaultEnvelope;
      }
      return null;
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error('Cloud sync request timed out (10s)');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async put(vaultId: string, envelope: EncryptedVaultEnvelope): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const putRes = await fetch(`${this.endpoint}/${encodeURIComponent(vaultId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `expense_tracker_vault_${vaultId.slice(0, 8)}`,
          data: envelope
        }),
        signal: controller.signal
      });

      if (putRes.ok) return true;

      if (putRes.status === 404) {
        const postRes = await fetch(this.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `expense_tracker_vault_${vaultId.slice(0, 8)}`,
            data: envelope
          }),
          signal: controller.signal
        });
        if (postRes.ok) return true;
      }

      throw new Error(`Cloud relay write failed (HTTP ${putRes.status})`);
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error('Cloud sync upload timed out (10s)');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Custom Serverless / Cloudflare Worker Locker
 * Follows REST convention:
 *   GET  <endpoint>/api/vault/:vaultId
 *   PUT  <endpoint>/api/vault/:vaultId
 */
export class CustomWorkerLocker implements CloudLockerAdapter {
  private endpoint: string;
  private authHeader?: string;
  private secretKey?: string;
  private cachedDerivedToken?: string;

  constructor(endpoint: string, authHeader?: string, secretKey?: string) {
    this.endpoint = (endpoint || '').trim().replace(/\/+$/, '');
    this.authHeader = authHeader;
    this.secretKey = secretKey;
  }

  private assertEndpoint(): string {
    if (!this.endpoint) {
      throw new Error('Cloud sync endpoint is not configured. Open Cloud Sync settings and enter your Cloudflare Worker URL.');
    }
    return validateSyncEndpoint(this.endpoint);
  }

  private async getHeaders(extra?: Record<string, string>): Promise<HeadersInit> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-App-Client': 'ExpenseTracker-E2EE-v1',
      ...extra
    };
    const customAuth = this.authHeader?.trim();
    if (customAuth) {
      headers['Authorization'] = /^Bearer\s+/i.test(customAuth)
        ? customAuth
        : `Bearer ${customAuth}`;
    } else if (this.secretKey?.trim()) {
      if (!this.cachedDerivedToken) {
        this.cachedDerivedToken = await deriveVaultAuthToken(this.secretKey.trim());
      }
      headers['Authorization'] = `Bearer ${this.cachedDerivedToken}`;
    }
    return headers;
  }

  async getConditional(
    vaultId: string,
    options: { ifNoneMatch?: string | null } = {}
  ): Promise<CloudLockerGetResult> {
    const base = this.assertEndpoint();
    const url = `${base}/api/vault/${encodeURIComponent(vaultId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const extraHeaders = options.ifNoneMatch ? { 'If-None-Match': options.ifNoneMatch } : undefined;

    try {
      const headers = await this.getHeaders(extraHeaders);
      const res = await fetch(url, {
        method: 'GET',
        headers,
        signal: controller.signal
      });

      const etag = res.headers?.get?.('ETag') || null;
      const headerRevision = parseRevisionNumber(res.headers?.get?.('X-Vault-Version'));

      if (res.status === 304) {
        return {
          status: 'not_modified',
          etag: etag || options.ifNoneMatch || null,
          revision: headerRevision
        };
      }
      if (res.status === 404) {
        return { status: 'not_found', envelope: null, etag: null, revision: null };
      }
      if (!res.ok) {
        throw new Error(`Cloud locker returned HTTP ${res.status}: ${res.statusText}`);
      }

      const data = (await res.json()) as EncryptedVaultEnvelope;
      const revision = parseRevisionNumber(data?.revision) ?? headerRevision;
      if (revision !== null && data && typeof data === 'object' && data.revision === undefined) {
        data.revision = revision;
      }
      return { status: 'ok', envelope: data, etag, revision };
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error('Cloud sync request timed out (10s)');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async get(vaultId: string): Promise<EncryptedVaultEnvelope | null> {
    const result = await this.getConditional(vaultId);
    return result.status === 'ok' ? result.envelope : null;
  }

  async putWithResult(
    vaultId: string,
    envelope: EncryptedVaultEnvelope,
    options?: { ifMatch?: string | null }
  ): Promise<CloudLockerPutResult> {
    const base = this.assertEndpoint();
    const url = `${base}/api/vault/${encodeURIComponent(vaultId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const extraHeaders = options?.ifMatch ? { 'If-Match': options.ifMatch } : undefined;

    try {
      const headers = await this.getHeaders(extraHeaders);
      const res = await fetch(url, {
        method: 'PUT',
        headers,
        body: JSON.stringify(envelope),
        signal: controller.signal
      });

      if (!res.ok) {
        throw new Error(`Cloud locker update failed (HTTP ${res.status}): ${res.statusText}`);
      }

      let etag: string | null = res.headers?.get?.('ETag') || null;
      let revision: number | null = parseRevisionNumber(res.headers?.get?.('X-Vault-Version'));
      if ((!etag || revision === null) && typeof res.json === 'function') {
        try {
          const body = (await res.json()) as {
            etag?: string;
            version?: number;
            revision?: number;
          };
          if (!etag && body?.etag) etag = body.etag;
          if (revision === null) {
            revision = parseRevisionNumber(body?.version) ?? parseRevisionNumber(body?.revision);
          }
        } catch {
          // ignore non-JSON or empty body
        }
      }

      return { success: true, etag, revision };
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new Error('Cloud sync upload timed out (10s)');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async put(vaultId: string, envelope: EncryptedVaultEnvelope): Promise<boolean> {
    const result = await this.putWithResult(vaultId, envelope);
    return result.success;
  }
}

/**
 * Supabase Locker Adapter
 * Uses standard PostgREST table:
 *   create table sync_vaults (
 *     vault_id text primary key,
 *     envelope jsonb not null,
 *     updated_at timestamptz default now()
 *   );
 */
export class SupabaseLocker implements CloudLockerAdapter {
  private url: string;
  private anonKey: string;

  constructor(supabaseUrl: string, anonKey: string) {
    this.url = supabaseUrl.replace(/\/+$/, '');
    this.anonKey = anonKey;
  }

  private getHeaders(): HeadersInit {
    return {
      'Content-Type': 'application/json',
      apikey: this.anonKey,
      Authorization: `Bearer ${this.anonKey}`,
      Prefer: 'return=representation'
    };
  }

  async get(vaultId: string): Promise<EncryptedVaultEnvelope | null> {
    const endpoint = `${this.url}/rest/v1/sync_vaults?vault_id=eq.${encodeURIComponent(vaultId)}&select=envelope`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: this.getHeaders()
    });

    if (!res.ok) {
      throw new Error(`Supabase query failed: HTTP ${res.status}`);
    }

    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0 && rows[0].envelope) {
      return rows[0].envelope as EncryptedVaultEnvelope;
    }
    return null;
  }

  async put(vaultId: string, envelope: EncryptedVaultEnvelope): Promise<boolean> {
    const endpoint = `${this.url}/rest/v1/sync_vaults`;
    const headers = {
      ...this.getHeaders(),
      Prefer: 'resolution=merge-duplicates'
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vault_id: vaultId,
        envelope,
        updated_at: new Date().toISOString()
      })
    });

    if (!res.ok) {
      throw new Error(`Supabase upsert failed: HTTP ${res.status}`);
    }
    return true;
  }
}

/**
 * Factory to instantiate the appropriate adapter based on config.
 */
export function createLockerAdapter(config: SyncConfig): CloudLockerAdapter {
  if (config.provider === 'supabase' && config.supabaseUrl && config.supabaseAnonKey) {
    return new SupabaseLocker(config.supabaseUrl, config.supabaseAnonKey);
  }
  if (config.provider === 'relay') {
    return new RestfulApiRelayLocker();
  }

  const endpoint = config.customEndpoint || DEFAULT_CLOUDFLARE_WORKER_URL;
  return new CustomWorkerLocker(endpoint, config.customAuthHeader, config.secretKey);
}

export interface EndpointProbeResult {
  ok: boolean;
  status?: number;
  message: string;
  isCloudflareUndeployed?: boolean;
}

/**
 * Probes a Cloudflare Worker or serverless sync endpoint to check deployment and connectivity.
 */
export async function probeEndpoint(endpointUrl: string): Promise<EndpointProbeResult> {
  const raw = (endpointUrl || '').trim();
  if (!raw) {
    return { ok: false, message: 'Endpoint URL cannot be empty.' };
  }

  let base: string;
  try {
    base = validateSyncEndpoint(raw);
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Invalid sync endpoint URL.' };
  }

  const healthUrl = `${base}/api/health`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(healthUrl, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      signal: controller.signal
    });

    const contentType = res.headers.get('content-type') || '';

    if (res.ok) {
      return {
        ok: true,
        status: res.status,
        message: 'Cloudflare Worker is online and active (HTTP 200 OK).'
      };
    }

    if (res.status === 404) {
      if (contentType.includes('application/json')) {
        return {
          ok: true,
          status: 404,
          message: 'Cloudflare Worker is online and responding to API requests.'
        };
      }
      return {
        ok: false,
        status: 404,
        isCloudflareUndeployed: true,
        message: 'Cloudflare subdomain reachable, but worker is not deployed yet (HTTP 404 HTML). Run "npm run deploy:worker".'
      };
    }

    return {
      ok: false,
      status: res.status,
      message: `Endpoint returned HTTP ${res.status}: ${res.statusText || 'Unexpected response'}`
    };
  } catch (err: any) {
    if (err.name === 'AbortError') {
      return {
        ok: false,
        message: 'Connection timed out (8s). Check your internet or endpoint URL.'
      };
    }
    const isWorkersDev = base.includes('workers.dev');
    return {
      ok: false,
      isCloudflareUndeployed: isWorkersDev,
      message: isWorkersDev
        ? 'Could not reach worker ("Failed to fetch"). The worker has not been deployed to your Cloudflare account yet. Run "npx wrangler login" and "npm run deploy:worker".'
        : `Connection failed: ${err.message || 'Network error or CORS restriction.'}`
    };
  } finally {
    clearTimeout(timer);
  }
}
