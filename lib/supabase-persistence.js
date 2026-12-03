'use strict';

// Encrypted Supabase-backed key/value persistence. The service key is server-only.
// Local files remain a cache/fallback; Supabase is the durable source of truth.
const crypto = require('node:crypto');

const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const encryptionSecret = String(process.env.PERSISTENCE_ENCRYPTION_KEY || '').trim();
const enabled = Boolean(url && key);

if (Boolean(url) !== Boolean(key)) {
  throw new Error('Set both SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY), or leave both unset.');
}
if (enabled && encryptionSecret.length < 32) {
  throw new Error('PERSISTENCE_ENCRYPTION_KEY must contain at least 32 characters when Supabase persistence is enabled.');
}

const encryptionKey = enabled ? crypto.createHash('sha256').update(encryptionSecret).digest() : null;
const cache = new Map();
const pending = new Map();
let flushTimer = null;
let flushing = null;

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  const body = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join(':');
}

function decrypt(value) {
  const [version, iv, tag, body] = String(value || '').split(':');
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('Unsupported or damaged Supabase persistence payload.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
}

function requestHeaders() {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  // New sb_secret keys are not JWTs. Legacy service_role keys are JWTs.
  if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key;
  return headers;
}

async function request(path, options = {}) {
  const response = await fetch(url + '/rest/v1/' + path, {
    ...options,
    headers: { ...requestHeaders(), ...(options.headers || {}) }
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error('Supabase persistence request failed (' + response.status + '): ' + detail);
  }
  return response.status === 204 ? null : response.json().catch(() => null);
}

async function init() {
  if (!enabled) {
    console.warn('[persistence] Supabase is not configured; using local filesystem storage.');
    return new Map();
  }
  cache.clear();
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await request('app_kv?select=key,value&order=key.asc', {
      headers: { 'Range-Unit': 'items', Range: offset + '-' + (offset + 999) }
    });
    const batch = Array.isArray(page) ? page : [];
    rows.push(...batch);
    if (batch.length < 1000) break;
  }
  for (const row of rows) {
    const plain = decrypt(row.value);
    cache.set(String(row.key), plain);
  }
  console.log('[persistence] Supabase connected; restored ' + cache.size + ' encrypted records.');
  return new Map(cache);
}

function scheduleFlush() {
  if (!enabled || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flush().catch(error => console.error('[persistence] Supabase write queue failed:', error.message));
  }, 100);
  flushTimer.unref?.();
}

async function flush() {
  if (!enabled) return;
  if (flushing) return flushing;
  flushing = (async () => {
    while (pending.size) {
      const batch = [...pending.entries()];
      pending.clear();
      try {
        await request('app_kv?on_conflict=key', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(batch.map(([recordKey, encrypted]) => ({
            key: recordKey, value: encrypted, updated_at: new Date().toISOString()
          })))
        });
      } catch (error) {
        for (const [recordKey, encrypted] of batch) {
          if (!pending.has(recordKey)) pending.set(recordKey, encrypted);
        }
        scheduleFlush();
        throw error;
      }
    }
  })();
  try { await flushing; }
  finally { flushing = null; }
}

function put(recordKey, plainText) {
  if (!enabled) return Promise.resolve(false);
  const value = String(plainText);
  cache.set(String(recordKey), value);
  pending.set(String(recordKey), encrypt(value));
  scheduleFlush();
  return Promise.resolve(true);
}

async function hydratePrefix(prefix, targetDir) {
  if (!enabled) return 0;
  const fs = require('node:fs');
  const path = require('node:path');
  let count = 0;
  for (const [recordKey, plain] of cache.entries()) {
    if (!recordKey.startsWith(prefix)) continue;
    const relative = recordKey.slice(prefix.length);
    if (!relative || relative.split(/[\\/]/).some(part => !part || part === '.' || part === '..')) continue;
    const destination = path.resolve(targetDir, relative);
    if (!destination.startsWith(path.resolve(targetDir) + path.sep)) continue;
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, plain, { mode: 0o600 });
    count++;
  }
  return count;
}

async function persistDirectory(prefix, sourceDir) {
  if (!enabled) return 0;
  const fs = require('node:fs');
  const path = require('node:path');
  if (!fs.existsSync(sourceDir)) return 0;
  let count = 0;
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const relative = path.relative(sourceDir, full).split(path.sep).join('/');
        const recordKey = prefix + relative;
        const contents = fs.readFileSync(full, 'utf8');
        if (cache.get(recordKey) !== contents) put(recordKey, contents);
        count++;
      }
    }
  };
  walk(sourceDir);
  await flush();
  return count;
}

async function deletePrefix(prefix) {
  if (!enabled) return;
  await flush();
  const keys = [...cache.keys()].filter(value => value.startsWith(prefix));
  if (!keys.length) return;
  const quoted = keys.map(value => '"' + value.replace(/"/g, '\\"') + '"').join(',');
  await request('app_kv?key=in.(' + encodeURIComponent(quoted) + ')', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  for (const value of keys) cache.delete(value);
  for (const value of keys) pending.delete(value);
}

function isEnabled() { return enabled; }
module.exports = { init, put, flush, hydratePrefix, persistDirectory, deletePrefix, isEnabled, encrypt, decrypt };
