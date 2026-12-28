import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSyncModules, mockFetch, restoreFetch } from '../helpers/setup.js';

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

  it('should require explicit confirmation and validate endpoint before joining #sync=v1: URL hash links', async () => {
    const { SyncManager, generateSecretKey } = await getSyncModules();
    const manager = new SyncManager();
    const secretKey = await generateSecretKey();

    const hadLocation = Object.prototype.hasOwnProperty.call(globalThis.window, 'location');
    const prevLocation = globalThis.window.location;
    const hadHistory = Object.prototype.hasOwnProperty.call(globalThis.window, 'history');
    const prevHistory = globalThis.window.history;
    const hadConfirm = Object.prototype.hasOwnProperty.call(globalThis.window, 'confirm');
    const prevConfirm = globalThis.window.confirm;

    let replacedUrls = [];
    const setMockHash = (hash) => {
      replacedUrls = [];
      globalThis.window.location = {
        hash,
        pathname: '/',
        search: ''
      };
      globalThis.window.history = {
        replaceState: (_state, _title, url) => {
          replacedUrls.push(url);
          globalThis.window.location.hash = '';
        }
      };
    };

    const waitForSettledSync = async () => {
      for (let i = 0; i < 20 && manager.isSyncing; i++) {
        await new Promise((r) => setTimeout(r, 10));
      }
      await new Promise((r) => setTimeout(r, 10));
    };

    mockFetch(async (_url, init) => {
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
      // 1. Without confirm callback or window.confirm, fail closed and scrub hash
      delete globalThis.window.confirm;
      setMockHash(`#sync=v1:vault_pair_1:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('https://worker.example.com')}`);
      assert.equal(manager.checkUrlHashForPairing(), false);
      assert.equal(manager.isConfigured(), false);
      assert.equal(globalThis.window.location.hash, '');
      assert.deepEqual(replacedUrls, ['/']);

      // 2. User declines via confirmPairing
      setMockHash(`#sync=v1:vault_pair_1:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('https://worker.example.com')}`);
      const declined = manager.checkUrlHashForPairing({ confirmPairing: () => false });
      assert.equal(declined, false);
      assert.equal(manager.isConfigured(), false);
      assert.equal(globalThis.window.location.hash, '');

      // 3. Reject unsafe endpoint scheme and still scrub hash
      setMockHash(`#sync=v1:vault_pair_1:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('javascript:alert(1)')}`);
      const rejectedScheme = manager.checkUrlHashForPairing({ confirmed: true });
      assert.equal(rejectedScheme, false);
      assert.equal(manager.isConfigured(), false);
      assert.equal(globalThis.window.location.hash, '');

      // 4. Confirm via confirmPairing callback joins vault
      let receivedDetails = null;
      setMockHash(`#sync=v1:vault_pair_1:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('https://worker.example.com')}`);
      const accepted = manager.checkUrlHashForPairing({
        confirmPairing: (details) => {
          receivedDetails = details;
          return true;
        }
      });
      assert.equal(accepted, true);
      assert.equal(manager.isConfigured(), true);
      assert.equal(manager.getConfig()?.vaultId, 'vault_pair_1');
      assert.equal(receivedDetails?.customEndpoint, 'https://worker.example.com');
      await waitForSettledSync();
      manager.disconnectVault();

      // 5. Confirm via window.confirm joins vault
      let confirmPrompt = '';
      globalThis.window.confirm = (msg) => {
        confirmPrompt = msg;
        return true;
      };
      setMockHash(`#sync=v1:vault_pair_2:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('https://worker.example.com')}`);
      const acceptedViaConfirm = manager.checkUrlHashForPairing();
      assert.equal(acceptedViaConfirm, true);
      assert.ok(confirmPrompt.includes('vault_pair_2'));
      assert.ok(confirmPrompt.includes('https://worker.example.com'));
      assert.equal(manager.getConfig()?.vaultId, 'vault_pair_2');
      await waitForSettledSync();
      manager.disconnectVault();

      // 6. Confirm via { confirmed: true } joins vault
      setMockHash(`#sync=v1:vault_pair_3:${encodeURIComponent(secretKey)}:custom:${encodeURIComponent('https://worker.example.com')}`);
      assert.equal(manager.checkUrlHashForPairing({ confirmed: true }), true);
      assert.equal(manager.getConfig()?.vaultId, 'vault_pair_3');
      await waitForSettledSync();
    } finally {
      await waitForSettledSync();
      manager.disconnectVault();
      restoreFetch();
      if (hadLocation) globalThis.window.location = prevLocation;
      else delete globalThis.window.location;
      if (hadHistory) globalThis.window.history = prevHistory;
      else delete globalThis.window.history;
      if (hadConfirm) globalThis.window.confirm = prevConfirm;
      else delete globalThis.window.confirm;
    }
  });
});
