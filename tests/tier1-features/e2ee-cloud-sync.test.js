import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getDbModule, getSyncModules, mockFetch, restoreFetch, resetDatabase } from '../helpers/setup.js';
import worker from '../../server/cloudflare-sync-worker.js';
import { validateHereNowUrl } from '../../scripts/deploy_herenow.js';

describe('Tier 1: End-to-End Encrypted (E2EE) Cloud Sync & QR Pairing (Issue #19)', () => {
  it('should generate valid 256-bit AES-GCM keys and roundtrip Base64URL encoding', async () => {
    const { generateSecretKey, base64UrlToBytes, bytesToBase64Url } = await getSyncModules();
    const key = await generateSecretKey();
    assert.equal(typeof key, 'string');
    assert.ok(key.length >= 42, 'Base64URL 32-byte key length');

    const bytes = base64UrlToBytes(key);
    assert.equal(bytes.length, 32, 'Must be 32 bytes (256 bits)');

    const reEncoded = bytesToBase64Url(bytes);
    assert.equal(reEncoded, key, 'Base64URL must roundtrip identically');
  });

  it('should generate valid vault identifiers', async () => {
    const { generateVaultId } = await getSyncModules();
    const vaultId = generateVaultId();
    assert.equal(typeof vaultId, 'string');
    assert.ok(vaultId.length >= 16, 'Vault ID must be at least 16 hex characters');
  });

  it('should derive deterministic AES keys from passphrases via PBKDF2', async () => {
    const { deriveKeyFromPassphrase } = await getSyncModules();
    const passphrase = 'correct horse battery staple';
    const salt = new Uint8Array(16).fill(42);

    const derived1 = await deriveKeyFromPassphrase(passphrase, salt);
    const derived2 = await deriveKeyFromPassphrase(passphrase, salt);

    assert.equal(derived1.secretKey, derived2.secretKey, 'Identical passphrase and salt must yield identical keys');
  });

  it('should encrypt and decrypt payloads with AES-GCM 256-bit authenticated encryption', async () => {
    const { generateSecretKey, encryptPayload, decryptPayload } = await getSyncModules();
    const secretKey = await generateSecretKey();
    const deviceId = 'test-device-1';

    const samplePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      deviceId,
      transactions: [
        {
          id: 'tx-sync-1',
          date: '2026-10-31',
          amount: 85.50,
          type: 'expense',
          paymentModeId: 'bank',
          category: 'Dining',
          description: 'Obsidian Cafe',
          createdAt: 1700000000000,
          updatedAt: 1700000001000
        }
      ],
      paymentModes: [
        { id: 'bank', name: 'Everyday Bank', icon: 'landmark', color: '#10b981', updatedAt: 1700000000000 }
      ],
      categories: ['Dining', 'Groceries'],
      banners: [
        { id: 'b-trip', name: 'Tokyo Trip', color: '#6366f1', createdAt: 1700000000000, updatedAt: 1700000000000 }
      ],
      tombstones: []
    };

    // Encrypt
    const envelope = await encryptPayload(samplePayload, secretKey, deviceId);
    assert.equal(envelope.v, 1);
    assert.ok(envelope.iv, 'Must contain IV');
    assert.ok(envelope.ciphertext, 'Must contain ciphertext');
    assert.equal(envelope.deviceId, deviceId);

    // Decrypt
    const decrypted = await decryptPayload(envelope, secretKey);
    assert.deepEqual(decrypted.transactions, samplePayload.transactions);
    assert.deepEqual(decrypted.paymentModes, samplePayload.paymentModes);
    assert.deepEqual(decrypted.categories, samplePayload.categories);
    assert.deepEqual(decrypted.banners, samplePayload.banners);
  });

  it('should reject decryption when ciphertext is tampered or key is wrong', async () => {
    const { generateSecretKey, encryptPayload, decryptPayload } = await getSyncModules();
    const secretKey1 = await generateSecretKey();
    const secretKey2 = await generateSecretKey();

    const samplePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      deviceId: 'dev',
      transactions: [],
      paymentModes: [],
      categories: [],
      banners: [],
      tombstones: []
    };

    const envelope = await encryptPayload(samplePayload, secretKey1, 'dev');

    // Wrong key
    await assert.rejects(
      async () => {
        await decryptPayload(envelope, secretKey2);
      },
      /operation failed|tag mismatch|decrypt/i
    );

    // Tampered ciphertext
    const tampered = { ...envelope, ciphertext: envelope.ciphertext.slice(0, -4) + 'AAAA' };
    await assert.rejects(
      async () => {
        await decryptPayload(tampered, secretKey1);
      },
      /operation failed|tag mismatch|decrypt/i
    );
  });

  it('should use fresh random IVs on every encryption call', async () => {
    const { generateSecretKey, encryptPayload } = await getSyncModules();
    const secretKey = await generateSecretKey();
    const samplePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      deviceId: 'dev',
      transactions: [],
      paymentModes: [],
      categories: [],
      banners: [],
      tombstones: []
    };

    const env1 = await encryptPayload(samplePayload, secretKey, 'dev');
    const env2 = await encryptPayload(samplePayload, secretKey, 'dev');

    assert.notEqual(env1.iv, env2.iv, 'IVs must be fresh and unique');
    assert.notEqual(env1.ciphertext, env2.ciphertext, 'Ciphertexts must differ due to unique IV');
  });

  it('should merge entities using Last-Write-Wins (LWW) and respect tombstones', async () => {
    const { mergeSyncPayload } = await getSyncModules();
    const now = Date.now();
    const localTx = [
      {
        id: 'tx-1',
        date: '2026-10-01',
        amount: 50,
        type: 'expense',
        paymentModeId: 'bank',
        category: 'Food',
        description: 'Local Version',
        createdAt: now - 10000,
        updatedAt: now - 8000
      },
      {
        id: 'tx-deleted-locally',
        date: '2026-10-02',
        amount: 20,
        type: 'expense',
        paymentModeId: 'bank',
        category: 'Food',
        description: 'Should be deleted',
        createdAt: now - 10000,
        updatedAt: now - 5000
      }
    ];

    const remoteTx = [
      {
        id: 'tx-1',
        date: '2026-10-01',
        amount: 65,
        type: 'expense',
        paymentModeId: 'bank',
        category: 'Food',
        description: 'Remote Winner',
        createdAt: now - 10000,
        updatedAt: now - 2000
      },
      {
        id: 'tx-new-from-remote',
        date: '2026-10-03',
        amount: 100,
        type: 'income',
        paymentModeId: 'bank',
        category: 'Salary',
        description: 'Remote Income',
        createdAt: now - 3000,
        updatedAt: now - 3000
      }
    ];

    const localTombstones = [
      {
        id: 'tx-deleted-locally',
        type: 'transaction',
        deletedAt: new Date(now - 1000).toISOString()
      }
    ];

    const remotePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      deviceId: 'remote-phone',
      transactions: remoteTx,
      paymentModes: [],
      categories: ['Food', 'Salary'],
      banners: [],
      tombstones: []
    };

    const result = mergeSyncPayload(
      localTx,
      [],
      ['Food'],
      [],
      localTombstones,
      remotePayload
    );

    assert.equal(result.hasChanges, true);
    assert.equal(result.mergedTransactions.some(t => t.id === 'tx-deleted-locally'), false);

    const tx1 = result.mergedTransactions.find(t => t.id === 'tx-1');
    assert.ok(tx1);
    assert.equal(tx1.amount, 65);
    assert.equal(tx1.description, 'Remote Winner');

    const newTx = result.mergedTransactions.find(t => t.id === 'tx-new-from-remote');
    assert.ok(newTx);
    assert.equal(newTx.amount, 100);
  });

  it('should prune tombstones older than 30 days', async () => {
    const { pruneTombstones } = await getSyncModules();
    const now = Date.now();
    const freshTombstone = {
      id: 'tx-fresh',
      type: 'transaction',
      deletedAt: new Date(now - 5 * 86400000).toISOString()
    };
    const staleTombstone = {
      id: 'tx-stale',
      type: 'transaction',
      deletedAt: new Date(now - 35 * 86400000).toISOString()
    };

    const pruned = pruneTombstones([freshTombstone, staleTombstone]);
    assert.equal(pruned.length, 1);
    assert.equal(pruned[0].id, 'tx-fresh');
  });

  it('should generate valid QR code matrices and SVG elements without external dependencies', async () => {
    const { generateQrMatrix, generateQrSvg } = await getSyncModules();
    const pairingUrl = 'https://expense-tracker-vault.here.now/#sync=v1:vault123:secret456';
    const matrix = generateQrMatrix(pairingUrl);

    assert.ok(Array.isArray(matrix));
    assert.ok(matrix.length >= 21, 'QR matrix dimension at least version 1 (21x21)');
    assert.equal(matrix.length, matrix[0].length, 'QR matrix must be square');

    const svg = generateQrSvg(pairingUrl, { color: '#ffffff', background: '#0b0f17' });
    assert.ok(svg.includes('<svg'), 'SVG must include root tag');
    assert.ok(svg.includes('<rect'), 'SVG must include background rect');
    assert.ok(svg.includes('<path'), 'SVG must include module path');
  });

  it('should construct secure pairing URLs targeting canonical hosted URL', async () => {
    const { SyncManager, CANONICAL_HOSTED_URL } = await getSyncModules();
    const manager = new SyncManager();
    const url = manager.generatePairingUrl('vault_abc', 'key_xyz');

    assert.ok(url.startsWith(CANONICAL_HOSTED_URL) || url.startsWith('http'));
    assert.ok(url.includes('#sync=v1:vault_abc:key_xyz'));
  });

  it('should create vault locally with offline status when cloud endpoint returns 404 (local-first resilience, Issue #24)', async () => {
    const { SyncManager } = await getSyncModules();
    const manager = new SyncManager();

    // Mock fetch returning HTML 404 (simulating undeployed worker or network error)
    mockFetch(async (url, init) => {
      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        headers: new Headers({ 'Content-Type': 'text/html' }),
        text: async () => '<!DOCTYPE html><title>Page not found</title>',
        json: async () => { throw new Error('Not JSON'); }
      };
    });

    try {
      const config = await manager.createNewVault('custom', 'https://offline-test.workers.dev');
      assert.ok(config, 'Config must be returned');
      assert.ok(config.vaultId, 'Must generate vault ID');
      assert.ok(config.secretKey, 'Must generate AES-GCM secret key');
      assert.equal(config.enabled, true);

      const status = manager.getStatus();
      assert.equal(status.state, 'offline', 'Status must be set to offline instead of throwing');
      assert.ok(status.errorMessage?.includes('Vault created locally'), 'Informative offline error message set');
    } finally {
      restoreFetch();
    }
  });

  it('should probe sync endpoints and distinguish active worker JSON from undeployed HTML 404 (Issue #24)', async () => {
    const { probeEndpoint } = await getSyncModules();

    // Probe 1: Undeployed Cloudflare domain returning HTML 404
    mockFetch(async () => {
      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        headers: new Headers({ 'Content-Type': 'text/html' }),
        text: async () => 'Page not found',
        json: async () => { throw new Error('Not JSON'); }
      };
    });

    const undeployedResult = await probeEndpoint('https://undeployed.workers.dev');
    assert.equal(undeployedResult.ok, false);
    assert.equal(undeployedResult.status, 404);
    assert.equal(undeployedResult.isCloudflareUndeployed, true);
    assert.ok(undeployedResult.message.includes('npm run deploy:worker'));

    // Probe 2: Active Worker returning 200 JSON
    mockFetch(async () => {
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        text: async () => JSON.stringify({ status: 'ok', service: 'expense-tracker-sync' }),
        json: async () => ({ status: 'ok', service: 'expense-tracker-sync' })
      };
    });

    const activeResult = await probeEndpoint('https://active-worker.workers.dev');
    assert.equal(activeResult.ok, true);
    assert.equal(activeResult.status, 200);
    assert.ok(activeResult.message.includes('online and active'));

    restoreFetch();
  });

  it('should update custom endpoint and persist to storage (Issue #24)', async () => {
    const { SyncManager } = await getSyncModules();
    const manager = new SyncManager();

    mockFetch(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      text: async () => JSON.stringify({}),
      json: async () => ({})
    }));

    try {
      await manager.createNewVault();
      manager.updateEndpoint('https://custom-sync-proxy.mycompany.com');
      assert.equal(manager.getConfig()?.customEndpoint, 'https://custom-sync-proxy.mycompany.com');
      assert.throws(() => manager.updateEndpoint('javascript:alert(1)'), /https:\/\//);
      assert.throws(() => manager.updateEndpoint('http://evil.example.com'), /https:\/\//);
      assert.throws(() => manager.updateEndpoint('https://user:pass@example.com'), /credentials/);
    } finally {
      manager.disconnectVault();
      restoreFetch();
    }
  });

  it('should leave default Cloudflare worker URL blank when VITE_SYNC_WORKER_URL is unset and guard empty endpoints', async () => {
    const { DEFAULT_CLOUDFLARE_WORKER_URL, CustomWorkerLocker } = await getSyncModules();
    assert.equal(DEFAULT_CLOUDFLARE_WORKER_URL, '');

    const locker = new CustomWorkerLocker('');
    await assert.rejects(
      () => locker.get('vault123'),
      /Cloud sync endpoint is not configured/
    );
    await assert.rejects(
      () => locker.put('vault123', { version: 1, iv: 'x', ciphertext: 'y', updatedAt: new Date().toISOString() }),
      /Cloud sync endpoint is not configured/
    );
  });

  it('should derive per-vault HKDF SHA-256 Bearer auth tokens matching the shared contract', async () => {
    const {
      generateSecretKey,
      deriveVaultAuthToken,
      base64UrlToBytes,
      bytesToBase64Url
    } = await getSyncModules();

    const secretKey1 = await generateSecretKey();
    const secretKey2 = await generateSecretKey();

    const token1a = await deriveVaultAuthToken(secretKey1);
    const token1b = await deriveVaultAuthToken(secretKey1);
    const token2 = await deriveVaultAuthToken(secretKey2);

    assert.equal(token1a, token1b, 'Derivation must be deterministic');
    assert.notEqual(token1a, secretKey1, 'Derived auth token must differ from raw AES key');
    assert.notEqual(token1a, token2, 'Distinct secret keys must produce distinct auth tokens');
    assert.equal(base64UrlToBytes(token1a).byteLength, 32, 'Derived token must be 256 bits (32 bytes)');

    // Verify byte-for-byte parity with raw Web Crypto HKDF spec
    const enc = new TextEncoder();
    const hkdfKey = await crypto.subtle.importKey(
      'raw',
      base64UrlToBytes(secretKey1),
      { name: 'HKDF' },
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: enc.encode('app-directory-sync-auth-salt-v1'),
        info: enc.encode('app-directory-sync-auth-v1')
      },
      hkdfKey,
      256
    );
    assert.equal(token1a, bytesToBase64Url(new Uint8Array(bits)), 'Must match shared HKDF parameters');
  });

  it('should attach derived HKDF Bearer token on CustomWorkerLocker GET/PUT and prefer customAuthHeader', async () => {
    const { generateSecretKey, deriveVaultAuthToken, createLockerAdapter } = await getSyncModules();
    const secretKey = await generateSecretKey();
    const expectedToken = await deriveVaultAuthToken(secretKey);

    const captured = [];
    mockFetch(async (url, init) => {
      captured.push({ url, method: init?.method, headers: init?.headers || {} });
      if (init?.method === 'GET') {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers({ 'Content-Type': 'application/json', 'X-Vault-Version': '7' }),
          json: async () => ({ v: 1, iv: 'iv', ciphertext: 'ct', updatedAt: new Date().toISOString(), deviceId: 'dev1' })
        };
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        json: async () => ({ success: true })
      };
    });

    try {
      const derivedAdapter = createLockerAdapter({
        enabled: true,
        vaultId: 'vault_auth_1',
        secretKey,
        provider: 'custom',
        customEndpoint: 'https://worker.example.com',
        autoSync: true,
        deviceId: 'dev1'
      });

      const env = await derivedAdapter.get('vault_auth_1');
      assert.equal(env?.revision, 7, 'Must fall back to X-Vault-Version header when envelope omits revision');
      await derivedAdapter.put('vault_auth_1', {
        v: 1,
        iv: 'iv',
        ciphertext: 'ct',
        updatedAt: new Date().toISOString(),
        deviceId: 'dev1',
        expectedRevision: env?.revision
      });

      assert.equal(captured.length, 2);
      assert.equal(captured[0].method, 'GET');
      assert.equal(captured[0].headers.Authorization, `Bearer ${expectedToken}`);
      assert.equal(captured[1].method, 'PUT');
      assert.equal(captured[1].headers.Authorization, `Bearer ${expectedToken}`);

      captured.length = 0;
      const customAdapter = createLockerAdapter({
        enabled: true,
        vaultId: 'vault_auth_1',
        secretKey,
        provider: 'custom',
        customEndpoint: 'https://worker.example.com',
        customAuthHeader: 'custom-static-token',
        autoSync: true,
        deviceId: 'dev1'
      });

      await customAdapter.get('vault_auth_1');
      await customAdapter.put('vault_auth_1', {
        v: 1,
        iv: 'iv',
        ciphertext: 'ct',
        updatedAt: new Date().toISOString(),
        deviceId: 'dev1'
      });

      assert.equal(captured[0].headers.Authorization, 'Bearer custom-static-token');
      assert.equal(captured[1].headers.Authorization, 'Bearer custom-static-token');
    } finally {
      restoreFetch();
    }
  });

  it('should send expectedRevision on PUT when GET returns revision and omit it on 404', async () => {
    const {
      SyncManager,
      generateSecretKey,
      deriveVaultAuthToken,
      encryptPayload
    } = await getSyncModules();
    const manager = new SyncManager();
    const secretKey = await generateSecretKey();
    const expectedToken = await deriveVaultAuthToken(secretKey);

    const samplePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      deviceId: 'remote-dev',
      transactions: [],
      paymentModes: [],
      categories: [],
      banners: [],
      tombstones: []
    };
    const remoteEnvelope = await encryptPayload(samplePayload, secretKey, 'remote-dev');
    remoteEnvelope.revision = 4;

    const requests = [];
    mockFetch(async (url, init) => {
      requests.push({
        method: init?.method,
        headers: init?.headers || {},
        body: init?.body ? JSON.parse(init.body) : null
      });
      if (init?.method === 'GET') {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: async () => remoteEnvelope
        };
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        json: async () => ({ success: true })
      };
    });

    try {
      manager.joinVault('vault_rev_1', secretKey, 'custom', 'https://worker.example.com');
      // Provide a local transaction so merge produces remoteNeedsUpdate: true and sends PUT
      manager.setStateProvider(() => ({
        version: 1,
        transactions: [
          {
            id: 'tx-rev-local-1',
            date: '2026-10-31',
            amount: 12,
            type: 'expense',
            paymentModeId: 'bank',
            category: 'Food',
            description: 'Coffee',
            createdAt: 1700000000000,
            updatedAt: 1700000001000
          }
        ],
        paymentModes: [],
        categories: ['Food'],
        banners: []
      }));
      await manager.syncNow();

      assert.equal(requests.length, 2);
      assert.equal(requests[0].method, 'GET');
      assert.equal(requests[0].headers.Authorization, `Bearer ${expectedToken}`);
      assert.equal(requests[1].method, 'PUT');
      assert.equal(requests[1].headers.Authorization, `Bearer ${expectedToken}`);
      assert.equal(requests[1].body.expectedRevision, 4, 'Outgoing PUT must include expectedRevision from GET');

      // New vault (GET 404) should omit expectedRevision
      requests.length = 0;
      mockFetch(async (url, init) => {
        requests.push({
          method: init?.method,
          headers: init?.headers || {},
          body: init?.body ? JSON.parse(init.body) : null
        });
        if (init?.method === 'GET') {
          return {
            ok: false,
            status: 404,
            statusText: 'Not Found',
            headers: new Headers({ 'Content-Type': 'application/json' }),
            json: async () => ({ error: 'Not found' })
          };
        }
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: async () => ({ success: true })
        };
      });

      await manager.syncNow();
      assert.equal(requests[1].method, 'PUT');
      assert.equal(requests[1].body.expectedRevision, undefined, 'New vault PUT must omit expectedRevision');
      assert.equal('expectedRevision' in requests[1].body, false);
    } finally {
      manager.disconnectVault();
      restoreFetch();
    }
  });

  it('should stage pending pairing request without auto-joining and validate parameters (P0)', async () => {
    const { SyncManager, generateSecretKey, CustomWorkerLocker, probeEndpoint } = await getSyncModules();
    const manager = new SyncManager();
    const secretKey = await generateSecretKey();
    const existingKey = await generateSecretKey();

    const hadLocation = Object.prototype.hasOwnProperty.call(globalThis.window, 'location');
    const prevLocation = globalThis.window.location;
    const hadHistory = Object.prototype.hasOwnProperty.call(globalThis.window, 'history');
    const prevHistory = globalThis.window.history;

    let replacedUrls = [];
    const setMockHash = (hash) => {
      replacedUrls = [];
      globalThis.window.location = {
        hash,
        pathname: '/',
        search: '',
        protocol: 'http:',
        hostname: '127.0.0.1'
      };
      globalThis.window.history = {
        replaceState: (_state, _title, url) => {
          replacedUrls.push(url);
          globalThis.window.location.hash = '';
        }
      };
    };

    const fetchCalls = [];
    mockFetch(async (url, init) => {
      fetchCalls.push({ url, method: init?.method });
      if (init?.method === 'GET') {
        return {
          ok: false,
          status: 404,
          statusText: 'Not Found',
          headers: new Headers({ 'Content-Type': 'application/json' }),
          json: async () => ({ error: 'Not found' })
        };
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        json: async () => ({ success: true })
      };
    });

    try {
      // Seed an existing connected vault
      manager.joinVault('existing-vault-id', existingKey, 'custom', 'https://trusted.example.com');
      fetchCalls.length = 0;

      // 1. Valid pairing link scrubs hash, stages pendingPairing, does NOT overwrite existing config or fetch
      setMockHash(
        `#sync=v1:marker-vault-id:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('http://127.0.0.1:4321')}`
      );
      const didStage = manager.checkUrlHashForPairing();
      assert.equal(didStage, true);
      assert.equal(globalThis.window.location.hash, '');
      assert.deepEqual(replacedUrls, ['/']);
      assert.equal(manager.getConfig()?.vaultId, 'existing-vault-id', 'Existing vault must remain untouched');
      assert.equal(fetchCalls.length, 0, 'No network request may fire before confirmation');

      const pending = manager.getPendingPairing();
      assert.equal(pending?.vaultId, 'marker-vault-id');
      assert.equal(pending?.customEndpoint, 'http://127.0.0.1:4321');
      assert.equal(pending?.endpointOrigin, 'http://127.0.0.1:4321');

      // 2. Cancelling leaves existing vault untouched
      manager.clearPendingPairing();
      assert.equal(manager.getPendingPairing(), null);
      assert.equal(manager.getConfig()?.vaultId, 'existing-vault-id');

      // 3. Invalid endpoints, malformed URLs, credentials, bad vaultId, bad key are rejected & hash scrubbed
      const badCases = [
        `#sync=v1:marker-vault-id:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('javascript:alert(1)')}`,
        `#sync=v1:marker-vault-id:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('http://attacker.example.com')}`,
        `#sync=v1:marker-vault-id:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('https://user:pass@example.com')}`,
        `#sync=v1:marker-vault-id:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('not-a-valid-url')}`,
        `#sync=v1:bad!id:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('https://worker.example.com')}`,
        `#sync=v1:marker-vault-id:shortkey:custom:${encodeURIComponent('https://worker.example.com')}`
      ];
      for (const badHash of badCases) {
        setMockHash(badHash);
        assert.equal(manager.checkUrlHashForPairing(), false, `Must reject ${badHash}`);
        assert.equal(globalThis.window.location.hash, '', 'Hash must always be scrubbed');
        assert.equal(manager.getPendingPairing(), null);
        assert.equal(manager.getConfig()?.vaultId, 'existing-vault-id');
      }

      // 4. Confirming pending pairing switches vault and runs syncNow()
      setMockHash(
        `#sync=v1:vault_pair_confirm:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('https://worker.example.com')}`
      );
      assert.equal(manager.checkUrlHashForPairing(), true);
      await manager.confirmPendingPairing();
      assert.equal(manager.getPendingPairing(), null);
      assert.equal(manager.getConfig()?.vaultId, 'vault_pair_confirm');
      assert.ok(fetchCalls.length >= 1, 'Sync must run after explicit confirmation');

      // 5. Direct adapter, joinVault, and probeEndpoint enforce endpoint validation
      const badLocker = new CustomWorkerLocker('http://insecure.example.com', undefined, secretKey);
      await assert.rejects(() => badLocker.get('vault_pair_confirm'), /https:\/\//);
      await assert.rejects(() => badLocker.put('vault_pair_confirm', { v: 1, iv: 'a', ciphertext: 'b', updatedAt: '', deviceId: 'd' }), /https:\/\//);
      assert.throws(() => manager.joinVault('valid_vault_id', secretKey, 'custom', 'http://insecure.example.com'), /https:\/\//);
      const badProbe = await probeEndpoint('http://insecure.example.com');
      assert.equal(badProbe.ok, false);
      assert.match(badProbe.message, /https:\/\//);
    } finally {
      manager.disconnectVault();
      restoreFetch();
      if (hadLocation) globalThis.window.location = prevLocation;
      else delete globalThis.window.location;
      if (hadHistory) globalThis.window.history = prevHistory;
      else delete globalThis.window.history;
    }
  });

  it('should encode Base64 identically in chunked browser fallback when Buffer is undefined (#12A)', async () => {
    const { bytesToBase64, generateSecretKey, encryptPayload, decryptPayload } = await getSyncModules();
    const origBuffer = globalThis.Buffer;
    const sampleCases = [
      new Uint8Array(0),
      new Uint8Array([0]),
      new Uint8Array([255]),
      new Uint8Array(0x4000).map((_, i) => i % 256),
      new Uint8Array(0x8000).map((_, i) => (i * 7) % 256),
      new Uint8Array(1024 * 1024).map((_, i) => (i * 31 + 17) % 256)
    ];

    const expected = sampleCases.map(bytes => origBuffer.from(bytes).toString('base64'));

    try {
      globalThis.Buffer = undefined;
      for (let i = 0; i < sampleCases.length; i++) {
        assert.equal(bytesToBase64(sampleCases[i]), expected[i], `Mismatch for sample case ${i} (len=${sampleCases[i].byteLength})`);
      }

      const key = await generateSecretKey();
      const payload = {
        version: 1,
        updatedAt: new Date().toISOString(),
        deviceId: 'browser-dev',
        transactions: [
          {
            id: 'tx-b64-1',
            date: '2026-10-31',
            amount: 42.5,
            type: 'expense',
            paymentModeId: 'bank',
            category: 'Food',
            description: 'Chunked Base64 Test',
            createdAt: 1700000000000
          }
        ],
        paymentModes: [],
        categories: ['Food'],
        banners: [],
        tombstones: []
      };
      const env = await encryptPayload(payload, key, 'browser-dev');
      const dec = await decryptPayload(env, key);
      assert.deepEqual(dec.transactions, payload.transactions);
    } finally {
      globalThis.Buffer = origBuffer;
    }
  });

  it('should compute order-independent ID-based deltas and remoteNeedsUpdate in mergeSyncPayload (#4A, #9A)', async () => {
    const { mergeSyncPayload } = await getSyncModules();
    const txA = {
      id: 'tx-a',
      date: '2026-10-01',
      amount: 10,
      type: 'expense',
      paymentModeId: 'bank',
      category: 'Food',
      description: 'A',
      notes: 'initial',
      bannerIds: ['b1'],
      createdAt: 1000,
      updatedAt: 2000
    };
    const txB = {
      id: 'tx-b',
      date: '2026-10-02',
      amount: 20,
      type: 'transfer',
      paymentModeId: 'bank',
      toPaymentModeId: 'cash',
      fee: 1.5,
      category: 'Transfers',
      description: 'B',
      status: 'completed',
      createdAt: 1000,
      updatedAt: 2000
    };

    // Reordered identical payload => no local changes, no remote upload needed
    const noopRes = mergeSyncPayload(
      [txA, txB],
      [],
      ['Food', 'Transfers'],
      [{ id: 'b1', name: 'Trip', color: '#fff', createdAt: 1, updatedAt: 1 }],
      [],
      {
        version: 1,
        updatedAt: new Date().toISOString(),
        deviceId: 'remote',
        transactions: [txB, txA],
        paymentModes: [],
        categories: ['Transfers', 'Food'],
        banners: [{ id: 'b1', name: 'Trip', color: '#fff', createdAt: 1, updatedAt: 1 }],
        tombstones: []
      }
    );
    assert.equal(noopRes.hasChanges, false);
    assert.equal(noopRes.remoteNeedsUpdate, false);
    assert.equal(noopRes.delta.upsertTransactions.length, 0);
    assert.equal(noopRes.delta.deleteTransactionIds.length, 0);

    // Optional field edit (notes) without updatedAt change still detected cleanly
    const remoteEditedNotes = { ...txA, notes: 'edited', bannerIds: ['b1', 'b2'], updatedAt: 2000 };
    const editRes = mergeSyncPayload(
      [txA, txB],
      [],
      ['Food', 'Transfers'],
      [],
      [],
      {
        version: 1,
        updatedAt: new Date().toISOString(),
        deviceId: 'remote',
        transactions: [txB, remoteEditedNotes],
        paymentModes: [],
        categories: ['Food', 'Transfers'],
        banners: [],
        tombstones: []
      }
    );
    assert.equal(editRes.hasChanges, true);
    assert.equal(editRes.remoteNeedsUpdate, false);
    assert.equal(editRes.delta.upsertTransactions.length, 1);
    assert.equal(editRes.delta.upsertTransactions[0].id, 'tx-a');
    assert.equal(editRes.delta.upsertTransactions[0].notes, 'edited');
    assert.deepEqual(editRes.delta.upsertTransactions[0].bannerIds, ['b1', 'b2']);
  });

  it('should apply incremental Dexie deltas without calling clear() and skip empty deltas (#9A)', async () => {
    await resetDatabase();
    const { db } = await getDbModule();
    await db.bulkAddTransactions([
      { id: 'tx-keep', date: '2026-10-01', amount: 5, type: 'expense', paymentModeId: 'bank', category: 'Food', description: 'Keep', createdAt: 1 },
      { id: 'tx-del', date: '2026-10-02', amount: 8, type: 'expense', paymentModeId: 'bank', category: 'Food', description: 'Del', createdAt: 2 }
    ]);

    let clearCalls = 0;
    const origTxClear = db.transactions.clear;
    const origBannerClear = db.banners.clear;
    db.transactions.clear = () => { clearCalls++; return origTxClear.call(db.transactions); };
    db.banners.clear = () => { clearCalls++; return origBannerClear.call(db.banners); };

    try {
      // Empty delta should return early without opening a transaction
      await db.applySyncDelta({
        upsertTransactions: [],
        deleteTransactionIds: [],
        upsertPaymentModes: [],
        deletePaymentModeIds: [],
        upsertCategories: [],
        deleteCategoryIds: [],
        upsertBanners: [],
        deleteBannerIds: []
      });

      await db.applySyncDelta({
        upsertTransactions: [
          { id: 'tx-new', date: '2026-10-03', amount: 15, type: 'income', paymentModeId: 'bank', category: 'Salary', description: 'New', createdAt: 3 }
        ],
        deleteTransactionIds: ['tx-del'],
        upsertPaymentModes: [],
        deletePaymentModeIds: [],
        upsertCategories: ['Salary'],
        deleteCategoryIds: [],
        upsertBanners: [{ id: 'b-new', name: 'New', color: '#00ff00', createdAt: 3 }],
        deleteBannerIds: []
      });

      assert.equal(clearCalls, 0, 'applySyncDelta must never call clear()');
      assert.ok(await db.transactions.get('tx-keep'));
      assert.ok(await db.transactions.get('tx-new'));
      assert.equal(await db.transactions.get('tx-del'), undefined);
      assert.ok(await db.categories.get('Salary'));
      assert.ok(await db.banners.get('b-new'));
    } finally {
      db.transactions.clear = origTxClear;
      db.banners.clear = origBannerClear;
    }
  });

  it('should short-circuit idle 304, upload directly on dirty 304, and skip PUT on remote-only 200 (#4A)', async () => {
    await resetDatabase();
    const { SyncManager, generateSecretKey, encryptPayload } = await getSyncModules();
    const manager = new SyncManager();
    const secretKey = await generateSecretKey();

    let localState = {
      version: 1,
      transactions: [],
      paymentModes: [],
      categories: [],
      banners: []
    };
    manager.setStateProvider(() => localState);
    manager.onStateChange((updated) => { localState = updated; });

    const remoteTx = {
      id: 'tx-remote-only',
      date: '2026-10-10',
      amount: 30,
      type: 'expense',
      paymentModeId: 'bank',
      category: 'Food',
      description: 'Remote Pull',
      createdAt: 1700000000000,
      updatedAt: 1700000001000
    };
    const remoteEnvelope = await encryptPayload(
      {
        version: 1,
        updatedAt: new Date().toISOString(),
        deviceId: 'other-device',
        transactions: [remoteTx],
        paymentModes: [],
        categories: ['Food'],
        banners: [],
        tombstones: []
      },
      secretKey,
      'other-device'
    );

    const calls = [];
    try {
      // 1. Remote-only 200 OK => applies delta locally, skips PUT, caches ETag & revision
      mockFetch(async (_url, init) => {
        calls.push({ method: init?.method, headers: init?.headers || {}, body: init?.body ? JSON.parse(init.body) : null });
        if (init?.method === 'GET') {
          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            headers: new Headers({ 'Content-Type': 'application/json', ETag: '"etag-v1"', 'X-Vault-Version': '10' }),
            json: async () => remoteEnvelope
          };
        }
        throw new Error('Unexpected PUT on remote-only pull');
      });

      manager.joinVault('vault_cond_1', secretKey, 'custom', 'https://worker.example.com');
      await manager.syncNow();
      assert.equal(calls.length, 1);
      assert.equal(calls[0].method, 'GET');
      assert.equal(localState.transactions.length, 1);
      assert.equal(manager.getConfig()?.lastSyncedEtag, '"etag-v1"');
      assert.equal(manager.getConfig()?.lastSyncedRevision, 10);

      // 2. Idle 304 Not Modified => sends If-None-Match, 0 PUTs
      calls.length = 0;
      mockFetch(async (_url, init) => {
        calls.push({ method: init?.method, headers: init?.headers || {} });
        return {
          ok: false,
          status: 304,
          statusText: 'Not Modified',
          headers: new Headers({ ETag: '"etag-v1"', 'X-Vault-Version': '10' })
        };
      });

      await manager.syncNow();
      assert.equal(calls.length, 1);
      assert.equal(calls[0].method, 'GET');
      assert.equal(calls[0].headers['If-None-Match'], '"etag-v1"');

      // 3. Dirty local state + 304 Not Modified => keeps If-None-Match, skips decrypt/merge, PUTs with expectedRevision
      calls.length = 0;
      localState = {
        ...localState,
        transactions: [
          ...localState.transactions,
          { ...remoteTx, id: 'tx-local-new', description: 'Local Edit', updatedAt: 1700000005000 }
        ]
      };
      manager.markLocalDirty();

      mockFetch(async (_url, init) => {
        calls.push({ method: init?.method, headers: init?.headers || {}, body: init?.body ? JSON.parse(init.body) : null });
        if (init?.method === 'GET') {
          return {
            ok: false,
            status: 304,
            statusText: 'Not Modified',
            headers: new Headers({ ETag: '"etag-v1"', 'X-Vault-Version': '10' })
          };
        }
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers({ 'Content-Type': 'application/json', ETag: '"etag-v2"', 'X-Vault-Version': '11' }),
          json: async () => ({ success: true, etag: '"etag-v2"', version: 11 })
        };
      });

      await manager.syncNow();
      assert.equal(calls.length, 2);
      assert.equal(calls[0].method, 'GET');
      assert.equal(calls[0].headers['If-None-Match'], '"etag-v1"');
      assert.equal(calls[1].method, 'PUT');
      assert.equal(calls[1].body.expectedRevision, 10);
      assert.equal(manager.getConfig()?.lastSyncedEtag, '"etag-v2"');
      assert.equal(manager.getConfig()?.lastSyncedRevision, 11);
      assert.equal(manager.getConfig()?.hasPendingLocalChanges, false);
    } finally {
      manager.disconnectVault();
      restoreFetch();
    }
  });

  it('should enforce auth, vault ID length, CORS allowlist, body cap, revision checks & generic 500s in shared Worker (P1)', async () => {
    const { generateSecretKey, deriveVaultAuthToken } = await getSyncModules();
    const key1 = await generateSecretKey();
    const key2 = await generateSecretKey();
    const token1 = await deriveVaultAuthToken(key1);
    const token2 = await deriveVaultAuthToken(key2);
    const vaultId = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6'; // 32 chars
    const allowedOrigin = 'https://waxen-acorn-7854.here.now';

    const store = new Map();
    const kv = {
      async get(key) {
        return store.has(key) ? store.get(key).value : null;
      },
      async getWithMetadata(key) {
        return store.has(key) ? store.get(key) : { value: null, metadata: null };
      },
      async put(key, value, opts) {
        store.set(key, { value, metadata: opts?.metadata || null });
      }
    };
    const env = { EXPENSE_VAULTS: kv, MAX_BODY_BYTES: 1024 };

    // OPTIONS preflight allows listed origin with Vary: Origin and blocks unlisted origin
    const preflightAllowed = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'OPTIONS',
        headers: { Origin: allowedOrigin }
      }),
      env
    );
    assert.equal(preflightAllowed.headers.get('Access-Control-Allow-Origin'), allowedOrigin);
    assert.equal(preflightAllowed.headers.get('Vary'), 'Origin');
    assert.ok(preflightAllowed.headers.get('Access-Control-Allow-Headers')?.includes('If-None-Match'));
    assert.ok(preflightAllowed.headers.get('Access-Control-Expose-Headers')?.includes('ETag'));

    const preflightDenied = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://example.invalid' }
      }),
      env
    );
    assert.equal(preflightDenied.headers.get('Access-Control-Allow-Origin'), null);

    // Reject short vaultId
    const shortRes = await worker.fetch(
      new Request('https://worker.example.com/api/vault/marker-vault', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
        body: JSON.stringify({ v: 1, iv: 'abc', ciphertext: 'xyz' })
      }),
      env
    );
    assert.equal(shortRes.status, 400);

    // Reject unauthenticated PUT and GET (fail-closed REQUIRE_AUTH default)
    const unauthPut = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Origin: 'https://example.invalid' },
        body: JSON.stringify({ v: 1, iv: 'abc', ciphertext: 'xyz' })
      }),
      env
    );
    assert.equal(unauthPut.status, 401);
    assert.equal(unauthPut.headers.get('Access-Control-Allow-Origin'), null);

    // Reject oversized payload (> MAX_BODY_BYTES)
    const bigPut = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
        body: JSON.stringify({ v: 1, iv: 'abc', ciphertext: 'x'.repeat(2048) })
      }),
      env
    );
    assert.equal(bigPut.status, 413);

    // Reject invalid envelope version/types
    const badEnvPut = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
        body: JSON.stringify({ v: 2, iv: 'abc', ciphertext: 'xyz' })
      }),
      env
    );
    assert.equal(badEnvPut.status, 400);

    // Valid authenticated PUT succeeds, binds authHash, returns ETag and version=1
    const putRes = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Origin: allowedOrigin,
          Authorization: `Bearer ${token1}`
        },
        body: JSON.stringify({ v: 1, iv: 'abc', ciphertext: 'xyz', updatedAt: '2026-12-28T00:00:00Z', deviceId: 'dev1' })
      }),
      env
    );
    assert.equal(putRes.status, 200);
    const etag = putRes.headers.get('ETag');
    assert.ok(etag && etag.startsWith('"'));
    assert.equal(putRes.headers.get('X-Vault-Version'), '1');

    // Wrong bearer token returns 403 on GET and PUT even if If-None-Match matches
    const wrongGet = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token2}`, 'If-None-Match': etag }
      }),
      env
    );
    assert.equal(wrongGet.status, 403);

    const wrongPut = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token2}` },
        body: JSON.stringify({ v: 1, iv: 'bad', ciphertext: 'bad', expectedRevision: 1 })
      }),
      env
    );
    assert.equal(wrongPut.status, 403);

    // Valid GET with matching If-None-Match returns 304 empty body
    const notMod = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token1}`, 'If-None-Match': etag, Origin: allowedOrigin }
      }),
      env
    );
    assert.equal(notMod.status, 304);
    assert.equal(notMod.headers.get('ETag'), etag);
    assert.equal(await notMod.text(), '');

    // Optimistic concurrency conflict returns 409
    const conflictPut = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token1}` },
        body: JSON.stringify({ v: 1, iv: 'abc', ciphertext: 'new', expectedRevision: 99 })
      }),
      env
    );
    assert.equal(conflictPut.status, 409);

    // Internal KV error returns generic 500 without leaking raw message
    const brokenEnv = {
      EXPENSE_VAULTS: {
        async get() { throw new Error('SECRET_INTERNAL_STACK_INFO'); },
        async getWithMetadata() { throw new Error('SECRET_INTERNAL_STACK_INFO'); }
      }
    };
    const errRes = await worker.fetch(
      new Request(`https://worker.example.com/api/vault/${vaultId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token1}` }
      }),
      brokenEnv
    );
    assert.equal(errRes.status, 500);
    const errJson = await errRes.json();
    assert.equal(errJson.error, 'Internal server error');
  });

  it('should enforce TLS and validate upload/finalize URLs in deploy_herenow.js (P2)', () => {
    assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, '0');
    assert.equal(validateHereNowUrl('https://storage.example.com/upload'), 'https://storage.example.com/upload');
    assert.equal(
      validateHereNowUrl('https://here.now/api/v1/finalize', { requiredOrigin: 'https://here.now' }),
      'https://here.now/api/v1/finalize'
    );
    assert.throws(() => validateHereNowUrl('http://here.now/api/v1/finalize'), /non-HTTPS/);
    assert.throws(() => validateHereNowUrl('javascript:alert(1)'), /non-HTTPS/);
    assert.throws(() => validateHereNowUrl('https://user:pass@here.now/api/v1/finalize'), /credentials/);
    assert.throws(
      () => validateHereNowUrl('https://evil.example/api/v1/finalize', { requiredOrigin: 'https://here.now' }),
      /unexpected origin/
    );
  });

  it('should gzip-compress E2EE payloads, stay backward-compatible with uncompressed vaults & enforce 32-byte keys', async () => {
    const {
      generateSecretKey,
      encryptPayload,
      decryptPayload,
      deriveVaultAuthToken,
      bytesToBase64Url
    } = await getSyncModules();

    const secretKey = await generateSecretKey();
    const repetitivePayload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      deviceId: 'dev-gzip',
      transactions: Array.from({ length: 40 }, (_, i) => ({
        id: `tx-gz-${i}`,
        date: '2026-12-28',
        amount: 25.5,
        type: 'expense',
        paymentModeId: 'bank',
        category: 'Groceries',
        description: 'Weekly supermarket groceries and household essentials',
        createdAt: 1700000000000 + i
      })),
      paymentModes: [],
      categories: ['Groceries'],
      banners: [],
      tombstones: []
    };

    const compressedEnv = await encryptPayload(repetitivePayload, secretKey, 'dev-gzip');
    const plainEnv = await encryptPayload(repetitivePayload, secretKey, 'dev-gzip', { compress: false });

    assert.ok(
      compressedEnv.ciphertext.length < plainEnv.ciphertext.length,
      `Expected gzip ciphertext (${compressedEnv.ciphertext.length}) < plain ciphertext (${plainEnv.ciphertext.length})`
    );

    const decCompressed = await decryptPayload(compressedEnv, secretKey);
    const decPlain = await decryptPayload(plainEnv, secretKey);
    assert.deepEqual(decCompressed.transactions, repetitivePayload.transactions);
    assert.deepEqual(decPlain.transactions, repetitivePayload.transactions);

    // Enforce strict 32-byte key length across encrypt, decrypt & HKDF derivation
    const shortKey = bytesToBase64Url(new Uint8Array(16).fill(1));
    await assert.rejects(() => encryptPayload(repetitivePayload, shortKey, 'dev-gzip'), /32 bytes/);
    await assert.rejects(() => decryptPayload(compressedEnv, shortKey), /32 bytes/);
    await assert.rejects(() => deriveVaultAuthToken(shortKey), /32 bytes/);

    // Reject malformed envelope missing iv/ciphertext
    await assert.rejects(() => decryptPayload({ v: 1, iv: '', ciphertext: 'abc' }, secretKey), /Malformed/);
  });
});
