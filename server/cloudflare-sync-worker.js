/**
 * Standalone Reference Cloudflare Worker for Expense Tracker E2EE Cloud Sync
 * 
 * Provides zero-knowledge storage for encrypted AES-GCM envelopes.
 * The server never sees or stores plaintext data or decryption keys.
 * 
 * Prerequisites in Cloudflare Dashboard:
 * 1. Create a KV Namespace named: EXPENSE_VAULTS (or SYNC_VAULTS)
 * 2. Bind KV Namespace to variable: EXPENSE_VAULTS
 * 3. Deploy this worker script!
 */

async function computeSha256Etag(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `"${hex}"`;
}

function normalizeEtagToken(raw) {
  return String(raw || '')
    .trim()
    .replace(/^W\//i, '')
    .replace(/^"+|"+$/g, '');
}

function etagMatches(ifNoneMatchHeader, currentEtag) {
  if (!ifNoneMatchHeader || !currentEtag) return false;
  const target = normalizeEtagToken(currentEtag);
  if (!target) return false;
  return ifNoneMatchHeader
    .split(',')
    .map((part) => part.trim())
    .some((part) => part === '*' || normalizeEtagToken(part) === target);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '*';

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-App-Client, If-None-Match, If-Match',
          'Access-Control-Expose-Headers': 'ETag, X-Vault-Version',
          'Access-Control-Max-Age': '86400'
        }
      });
    }

    const corsHeaders = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-App-Client, If-None-Match, If-Match',
      'Access-Control-Expose-Headers': 'ETag, X-Vault-Version',
      'Content-Type': 'application/json'
    };

    // Health check route: /api/health or /health
    if (url.pathname === '/api/health' || url.pathname === '/health') {
      return new Response(JSON.stringify({
        status: 'ok',
        service: 'expense-tracker-sync',
        version: '1.0.0',
        timestamp: new Date().toISOString()
      }), {
        status: 200,
        headers: corsHeaders
      });
    }

    // Route: /api/vault/:vaultId
    const match = url.pathname.match(/^\/api\/vault\/([a-zA-Z0-9_-]+)$/);
    if (!match) {
      return new Response(JSON.stringify({ error: 'Endpoint not found' }), {
        status: 404,
        headers: corsHeaders
      });
    }

    const vaultId = match[1];
    const kv = env.EXPENSE_VAULTS || env.SYNC_VAULTS;
    if (!kv) {
      return new Response(JSON.stringify({ error: 'KV Namespace EXPENSE_VAULTS not configured' }), {
        status: 500,
        headers: corsHeaders
      });
    }

    try {
      const kvKey = `vault:${vaultId}`;

      if (request.method === 'GET') {
        const ifNoneMatch = request.headers.get('If-None-Match');
        let rawEnvelope = null;
        let storedEtag = null;

        if (typeof kv.getWithMetadata === 'function') {
          const entry = await kv.getWithMetadata(kvKey);
          rawEnvelope = entry?.value ?? null;
          storedEtag = entry?.metadata?.etag || null;
        } else {
          rawEnvelope = await kv.get(kvKey);
        }

        if (!rawEnvelope) {
          return new Response(JSON.stringify({ error: 'Vault not found' }), {
            status: 404,
            headers: corsHeaders
          });
        }

        const etag = storedEtag || (await computeSha256Etag(rawEnvelope));
        if (ifNoneMatch && etagMatches(ifNoneMatch, etag)) {
          return new Response(null, {
            status: 304,
            headers: {
              ...corsHeaders,
              ETag: etag
            }
          });
        }

        return new Response(rawEnvelope, {
          status: 200,
          headers: {
            ...corsHeaders,
            ETag: etag
          }
        });
      }

      if (request.method === 'PUT') {
        const rawBody = await request.text();
        let envelope;
        try {
          envelope = JSON.parse(rawBody);
        } catch {
          return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
            status: 400,
            headers: corsHeaders
          });
        }
        if (!envelope || !envelope.ciphertext || !envelope.iv) {
          return new Response(JSON.stringify({ error: 'Invalid envelope structure' }), {
            status: 400,
            headers: corsHeaders
          });
        }

        const etag = await computeSha256Etag(rawBody);

        // Store raw encrypted body directly in KV with 180-day retention and ETag metadata
        await kv.put(kvKey, rawBody, {
          expirationTtl: 60 * 60 * 24 * 180,
          metadata: { etag }
        });

        return new Response(
          JSON.stringify({
            success: true,
            vaultId,
            etag,
            updatedAt: new Date().toISOString()
          }),
          {
            status: 200,
            headers: {
              ...corsHeaders,
              ETag: etag
            }
          }
        );
      }

      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: corsHeaders
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers: corsHeaders
      });
    }
  }
};
