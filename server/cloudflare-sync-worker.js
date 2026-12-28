/**
 * Shared Cloudflare Worker for E2EE Cloud Sync
 * (App Directory, BingeLog, Finance/Expense Tracker, youtube-cust-subs, Uni-Dash)
 *
 * Prerequisites in Cloudflare Dashboard:
 * 1. KV Namespace bound to: EXPENSE_VAULTS (or SYNC_VAULTS)
 * 2. Optional env vars:
 *    - ALLOWED_ORIGINS:       Comma-separated extra/override https origins
 *    - ALLOWED_EXTENSION_IDS: Comma-separated Chrome extension IDs (optional)
 *    - REQUIRE_AUTH:          Defaults to "true" (fail-closed 401); set "false" to allow legacy unauthenticated clients
 *    - ALLOW_FILE_ORIGIN:     Defaults to "true" (for standalone file:// Uni-Dash); set "false" to disable
 *    - MAX_BODY_BYTES:        Optional positive integer override for max PUT body size (default 24 MiB)
 */

const DEFAULT_ALLOWED_ORIGINS = [
  'https://smooth-harbor-jsy6.here.now', // App Directory
  'https://scarlet-oyster-rs75.here.now', // BingeLog (current)
  'https://oaken-lasso-3vh8.here.now',    // BingeLog (legacy)
  'https://waxen-acorn-7854.here.now'     // Finance / Expense Tracker
];

const VAULT_ID_REGEX = /^[A-Za-z0-9_-]{32,64}$/;
const DEFAULT_MAX_BODY_BYTES = 24 * 1024 * 1024; // 24 MiB (just under Cloudflare KV's 25 MiB limit)
const VAULT_TTL_SECONDS = 60 * 60 * 24 * 180; // 180 days

function getMaxBodyBytes(env) {
  const raw = env?.MAX_BODY_BYTES;
  if (raw === undefined || raw === null || raw === '') return DEFAULT_MAX_BODY_BYTES;
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_BODY_BYTES;
}

function isOriginAllowed(reqOrigin, env) {
  if (!reqOrigin) return false;

  // Allow standalone file:// apps (e.g. Uni-Dash index.html) unless explicitly disabled
  if (reqOrigin === 'null') {
    return String(env?.ALLOW_FILE_ORIGIN ?? 'true').toLowerCase() !== 'false';
  }

  // Allow Chrome extensions (e.g. youtube-cust-subs)
  if (reqOrigin.startsWith('chrome-extension://')) {
    const extAllow = typeof env?.ALLOWED_EXTENSION_IDS === 'string' ? env.ALLOWED_EXTENSION_IDS.trim() : '';
    if (!extAllow) return true;
    const id = reqOrigin.slice('chrome-extension://'.length).replace(/\/+$/, '');
    return extAllow.split(',').map((s) => s.trim()).includes(id);
  }

  // Check exact hosted allowlist
  const configured = typeof env?.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS.trim() : '';
  const allowSet = new Set(
    configured
      ? configured.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean)
      : DEFAULT_ALLOWED_ORIGINS
  );
  if (allowSet.has(reqOrigin)) return true;

  // Allow local dev loopback (http://localhost:<port> / http://127.0.0.1:<port>)
  try {
    const parsed = new URL(reqOrigin);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

function buildCorsHeaders(request, env, isPreflight = false) {
  const reqOrigin = request.headers.get('Origin');
  const headers = {
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-App-Client, If-None-Match, If-Match',
    'Access-Control-Expose-Headers': 'ETag, X-Vault-Version'
  };

  if (reqOrigin && isOriginAllowed(reqOrigin, env)) {
    headers['Access-Control-Allow-Origin'] = reqOrigin;
    headers['Vary'] = 'Origin';
  }

  if (isPreflight) {
    headers['Access-Control-Allow-Methods'] = 'GET, PUT, OPTIONS';
    headers['Access-Control-Max-Age'] = '86400';
  } else {
    headers['Content-Type'] = 'application/json';
  }

  return headers;
}

function jsonResponse(body, status, corsHeaders, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, ...extraHeaders }
  });
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeSha256Etag(text) {
  return `"${await sha256Hex(text)}"`;
}

function normalizeEtagToken(raw) {
  return String(raw || '')
    .trim()
    .replace(/^W\//i, '')
    .replace(/^"+|"+$/g, '');
}

function etagMatches(headerVal, currentEtag) {
  if (!headerVal || !currentEtag) return false;
  const target = normalizeEtagToken(currentEtag);
  if (!target) return false;
  return headerVal
    .split(',')
    .map((part) => part.trim())
    .some((part) => part === '*' || normalizeEtagToken(part) === target);
}

function parseVersionTag(headerVal) {
  if (!headerVal || typeof headerVal !== 'string') return null;
  const cleaned = normalizeEtagToken(headerVal);
  const m = cleaned.match(/^v?(\d+)$/i);
  return m ? Number.parseInt(m[1], 10) : null;
}

function extractBearerToken(request) {
  const auth = request.headers.get('Authorization') || '';
  const match = auth.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (token.length < 16 || token.length > 256) return null;
  return token;
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function readKvVault(kv, kvKey) {
  if (typeof kv.getWithMetadata === 'function') {
    const entry = await kv.getWithMetadata(kvKey);
    return {
      raw: entry?.value ?? null,
      meta: entry?.metadata && typeof entry.metadata === 'object' ? entry.metadata : {}
    };
  }
  const raw = await kv.get(kvKey);
  return { raw: raw ?? null, meta: {} };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(request, env, true)
      });
    }

    const corsHeaders = buildCorsHeaders(request, env, false);

    // Health check routes (used by Finance Tracker probeEndpoint)
    if ((url.pathname === '/api/health' || url.pathname === '/health') && request.method === 'GET') {
      return jsonResponse({ ok: true, status: 'ok', service: 'e2ee-sync-worker' }, 200, corsHeaders);
    }

    // Route: /api/vault/:vaultId
    const match = url.pathname.match(/^\/api\/vault\/([^/]+)$/);
    if (!match) {
      return jsonResponse({ error: 'Endpoint not found' }, 404, corsHeaders);
    }

    const vaultId = match[1];
    if (!VAULT_ID_REGEX.test(vaultId)) {
      return jsonResponse({ error: 'Invalid vault identifier' }, 400, corsHeaders);
    }

    const kv = env?.EXPENSE_VAULTS || env?.SYNC_VAULTS;
    if (!kv) {
      return jsonResponse({ error: 'Vault storage not configured' }, 500, corsHeaders);
    }

    const requireAuthGlobally = String(env?.REQUIRE_AUTH ?? 'true').toLowerCase() !== 'false';
    const token = extractBearerToken(request);
    if (requireAuthGlobally && !token) {
      return jsonResponse(
        { error: 'Missing or invalid Authorization bearer token' },
        401,
        corsHeaders,
        { 'WWW-Authenticate': 'Bearer' }
      );
    }

    const maxBodyBytes = getMaxBodyBytes(env);
    const presentedHash = token ? await sha256Hex(token) : null;
    const kvKey = `vault:${vaultId}`;

    try {
      if (request.method === 'GET') {
        const { raw, meta } = await readKvVault(kv, kvKey);
        if (!raw) {
          return jsonResponse({ error: 'Vault not found' }, 404, corsHeaders);
        }

        // Enforce auth if this vault is bound (before ETag / 304 checks)
        if (meta.authHash) {
          if (!presentedHash) {
            return jsonResponse(
              { error: 'Missing or invalid Authorization bearer token' },
              401,
              corsHeaders,
              { 'WWW-Authenticate': 'Bearer' }
            );
          }
          if (!timingSafeEqualHex(presentedHash, meta.authHash)) {
            return jsonResponse({ error: 'Forbidden' }, 403, corsHeaders);
          }
        }

        const version = Number.isInteger(meta.version) ? meta.version : 1;
        const etag = meta.etag || (await computeSha256Etag(raw));

        // Opt-in 304 Not Modified
        const ifNoneMatch = request.headers.get('If-None-Match');
        if (ifNoneMatch && etagMatches(ifNoneMatch, etag)) {
          return new Response(null, {
            status: 304,
            headers: {
              ...corsHeaders,
              ETag: etag,
              'X-Vault-Version': String(version)
            }
          });
        }

        let responseBody = raw;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            responseBody = JSON.stringify({ ...parsed, revision: version });
          }
        } catch {
          responseBody = raw;
        }

        return new Response(responseBody, {
          status: 200,
          headers: {
            ...corsHeaders,
            ETag: etag,
            'X-Vault-Version': String(version)
          }
        });
      }

      if (request.method === 'PUT') {
        const contentLengthHeader = request.headers.get('Content-Length');
        if (contentLengthHeader) {
          const declaredLen = Number.parseInt(contentLengthHeader, 10);
          if (Number.isFinite(declaredLen) && declaredLen > maxBodyBytes) {
            return jsonResponse({ error: 'Payload too large' }, 413, corsHeaders);
          }
        }

        const bodyBuf = await request.arrayBuffer();
        if (bodyBuf.byteLength > maxBodyBytes) {
          return jsonResponse({ error: 'Payload too large' }, 413, corsHeaders);
        }

        let incoming;
        try {
          incoming = JSON.parse(new TextDecoder().decode(bodyBuf));
        } catch {
          return jsonResponse({ error: 'Invalid JSON body' }, 400, corsHeaders);
        }

        if (
          !incoming ||
          typeof incoming !== 'object' ||
          incoming.v !== 1 ||
          typeof incoming.ciphertext !== 'string' ||
          !incoming.ciphertext ||
          typeof incoming.iv !== 'string' ||
          !incoming.iv ||
          (incoming.updatedAt !== undefined && typeof incoming.updatedAt !== 'string') ||
          (incoming.deviceId !== undefined && typeof incoming.deviceId !== 'string')
        ) {
          return jsonResponse({ error: 'Invalid envelope structure' }, 400, corsHeaders);
        }

        const { expectedRevision, revision: _ignoredRev, ...cleanEnvelope } = incoming;
        const { raw: existingRaw, meta: existingMeta } = await readKvVault(kv, kvKey);

        let nextVersion = 1;
        let boundAuthHash = presentedHash;

        if (existingRaw) {
          const currentVersion = Number.isInteger(existingMeta.version) ? existingMeta.version : 1;
          const currentEtag = existingMeta.etag || (await computeSha256Etag(existingRaw));

          if (existingMeta.authHash) {
            if (!presentedHash) {
              return jsonResponse(
                { error: 'Missing or invalid Authorization bearer token' },
                401,
                corsHeaders,
                { 'WWW-Authenticate': 'Bearer' }
              );
            }
            if (!timingSafeEqualHex(presentedHash, existingMeta.authHash)) {
              return jsonResponse({ error: 'Forbidden' }, 403, corsHeaders);
            }
            boundAuthHash = existingMeta.authHash;
          } else if (presentedHash) {
            // Auto-migrate legacy vault on first authenticated write
            boundAuthHash = presentedHash;
          }

          // Optimistic concurrency check
          const ifMatchHeader = request.headers.get('If-Match');
          const hasExpectedRev = typeof expectedRevision === 'number' && Number.isInteger(expectedRevision);

          if (ifMatchHeader) {
            const matchesEtag = etagMatches(ifMatchHeader, currentEtag);
            const ifMatchVer = parseVersionTag(ifMatchHeader);
            const matchesVer = ifMatchVer !== null && ifMatchVer === currentVersion;
            if (!matchesEtag && !matchesVer) {
              return jsonResponse(
                { error: 'Version conflict', currentVersion },
                409,
                corsHeaders,
                { ETag: currentEtag, 'X-Vault-Version': String(currentVersion) }
              );
            }
          } else if (hasExpectedRev) {
            if (expectedRevision !== currentVersion) {
              return jsonResponse(
                { error: 'Version conflict', currentVersion },
                409,
                corsHeaders,
                { ETag: currentEtag, 'X-Vault-Version': String(currentVersion) }
              );
            }
          } else if (existingMeta.authHash) {
            return jsonResponse(
              { error: 'Version conflict: missing If-Match or expectedRevision', currentVersion },
              409,
              corsHeaders,
              { ETag: currentEtag, 'X-Vault-Version': String(currentVersion) }
            );
          }

          nextVersion = currentVersion + 1;
        }

        const bodyStr = JSON.stringify(cleanEnvelope);
        const etag = await computeSha256Etag(bodyStr);
        const metadata = {
          etag,
          version: nextVersion,
          ...(boundAuthHash ? { authHash: boundAuthHash } : {})
        };

        await kv.put(kvKey, bodyStr, {
          expirationTtl: VAULT_TTL_SECONDS,
          metadata
        });

        return jsonResponse(
          {
            success: true,
            vaultId,
            version: nextVersion,
            updatedAt: new Date().toISOString(),
            etag
          },
          200,
          {
            ...corsHeaders,
            ETag: etag,
            'X-Vault-Version': String(nextVersion)
          }
        );
      }

      return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
    } catch {
      return jsonResponse({ error: 'Internal server error' }, 500, corsHeaders);
    }
  }
};
