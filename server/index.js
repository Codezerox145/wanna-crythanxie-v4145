'use strict';

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const whatsapp = require('./whatsapp');
const safety = require('./safety');
const persistence = require('../lib/supabase-persistence');

const app = express();
let server = null;
const PORT = Number(process.env.SERVER_PORT || process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.PLATFORM_DATA_DIR || './platform_data');
const SESSION_DIR = path.join(DATA_DIR, 'sessions');
const JWT_SECRET = process.env.JWT_SECRET;
const SERVICE = 'wanna-cry-thanxiee-api';
const HOST_PROVIDER = process.env.HOSTING_PROVIDER || (process.env.RENDER ? 'Render' : 'Unknown');
const HOST_REGION = process.env.HOSTING_REGION || process.env.RENDER_REGION || null;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('JWT_SECRET must be set to a random value of at least 32 characters.');
  process.exit(1);
}
fs.mkdirSync(SESSION_DIR, { recursive: true });

function messageEncryptionKey() {
  return crypto.createHash('sha256').update(JWT_SECRET).digest();
}
function readStore(name, fallback) {
  const file = path.join(DATA_DIR, name + '.json');
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    if (name !== 'messages' || !parsed || parsed.$encrypted !== 'aes-256-gcm') return parsed;
    const decipher = crypto.createDecipheriv('aes-256-gcm', messageEncryptionKey(), Buffer.from(parsed.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
    const clear = Buffer.concat([decipher.update(Buffer.from(parsed.data, 'base64')), decipher.final()]).toString('utf8');
    return JSON.parse(clear);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Store read failed:', name, error.message);
    return fallback;
  }
}
function writeStore(name, value) {
  const file = path.join(DATA_DIR, name + '.json');
  const temp = file + '.' + process.pid + '.tmp';
  let serialized = JSON.stringify(value, null, 2);
  if (name === 'messages') {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', messageEncryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
    serialized = JSON.stringify({ $encrypted: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64') });
  }
  fs.writeFileSync(temp, serialized, { mode: 0o600 });
  fs.renameSync(temp, file);
  persistence.put('platform:' + name + '.json', serialized)
    .catch(error => console.error('[persistence] Platform data sync failed:', name, error.message));
}
function isOwnerEmail(email) {
  const owners = (process.env.OWNER_EMAILS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return owners.includes(String(email || '').trim().toLowerCase());
}
function safeUser(user) {
  return { id: user.id, email: user.email, role: isOwnerEmail(user.email) ? 'owner' : 'user', is_owner: isOwnerEmail(user.email), created_at: user.created_at };
}
function ownerOnly(req, res, next) {
  if (!isOwnerEmail(req.user?.email)) return res.status(403).json({ error: 'Owner access is restricted to the configured OWNER_EMAILS account.' });
  next();
}
function serverRegistry() {
  try {
    const value = JSON.parse(process.env.SERVER_REGISTRY_JSON || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter(item => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string').slice(0, 243);
  } catch (_) { return []; }
}
function issueToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, {
    expiresIn: '7d', issuer: SERVICE, audience: 'dashboard'
  });
}
function publicSession(session) {
  const { user_id, auth_dir, data_dir, ...safe } = session;
  return safe;
}
function updateSession(id, patch) {
  const sessions = readStore('sessions', []);
  const index = sessions.findIndex(item => item.id === id);
  if (index < 0) return null;
  sessions[index] = { ...sessions[index], ...patch, updated_at: new Date().toISOString() };
  writeStore('sessions', sessions);
  return sessions[index];
}
function messageCount() {
  const saved = readStore('message_count', null);
  if (saved && Number.isInteger(saved.count) && saved.count >= 0) return saved.count;
  const count = readStore('messages', []).length;
  writeStore('message_count', { count });
  return count;
}
function recordMessage(message) {
  const messages = readStore('messages', []);
  messages.push(message);
  const retained = messages.slice(-10000);
  writeStore('messages', retained);
  writeStore('message_count', { count: retained.length });
}
function sessionPaths(id) {
  const base = path.join(SESSION_DIR, id);
  return { authDir: path.join(base, 'auth'), dataDir: path.join(base, 'bot-data') };
}

const allowedOrigins = (process.env.DASHBOARD_ORIGIN || '')
  .split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin.replace(/\/+$/, ''))) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400
}));
app.use(express.json({ limit: '256kb' }));

app.get('/health', (_req, res) => res.json({
  ok: true, status: 'ok', service: SERVICE, version: require('../package.json').version,
  worker_connected: whatsapp.runningCount() > 0,
  active_workers: whatsapp.runningCount(),
  persistence: persistence.isEnabled() ? 'supabase' : 'local',
  timestamp: new Date().toISOString()
}));

function auth(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET, { issuer: SERVICE, audience: 'dashboard' });
    const users = readStore('users', []);
    const user = users.find(item => item.id === payload.sub);
    if (!user) return res.status(401).json({ error: 'Account not found. Please sign in again.' });
    req.user = user;
    next();
  } catch (_) {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

// Anonymous guest access: visitors can open the dashboard without registering.
// A short-lived guest identity scopes each visitor's WhatsApp sessions.
const guestAttempts = new Map();
app.post('/auth/guest', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (guestAttempts.get(ip) || []).filter(time => now - time < 60 * 60 * 1000);
  if (recent.length >= 12) return res.status(429).json({ error: 'Too many guest sessions from this connection. Please try again later.' });
  recent.push(now); guestAttempts.set(ip, recent);
  const id = crypto.randomUUID();
  const user = { id, email: 'guest+' + id + '@guest.local', password_hash: null, guest: true, created_at: new Date().toISOString() };
  const users = readStore('users', []);
  users.push(user);
  writeStore('users', users.slice(-10000));
  return res.status(201).json({ token: issueToken(user), user: safeUser(user) });
});

app.post('/auth/signup', (_req, res) => {
  return res.status(410).json({ error: 'Account registration is temporarily disabled. The dashboard is currently open to guests.' });
});

app.post('/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const users = readStore('users', []);
  const user = users.find(item => item.email === email);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  return res.json({ token: issueToken(user), user: safeUser(user) });
});

app.get('/sessions', auth, (req, res) => {
  const sessions = readStore('sessions', []).filter(item => item.user_id === req.user.id);
  res.json({ sessions: sessions.map(publicSession) });
});

app.get('/sessions/:id', auth, (req, res) => {
  const session = readStore('sessions', []).find(item => item.id === req.params.id && item.user_id === req.user.id);
  if (!session) return res.status(404).json({ error: 'Session not found.' });
  return res.json(publicSession(session));
});

app.post('/sessions', auth, async (req, res) => {
  const phoneNumber = String(req.body?.phoneNumber || '').replace(/\D/g, '');
  const region = String(req.body?.region || 'auto').toLowerCase();
  const label = String(req.body?.label || '').trim().slice(0, 60);
  if (phoneNumber.length < 8 || phoneNumber.length > 15) return res.status(400).json({ error: 'Enter a valid international WhatsApp number including its country calling code (8–15 digits).' });
  if (!['auto', 'africa', 'europe', 'north_america', 'south_america', 'asia_pacific', 'middle_east', 'backup'].includes(region)) return res.status(400).json({ error: 'Choose a supported server region.' });

  const sessions = readStore('sessions', []);
  const owned = sessions.filter(item => item.user_id === req.user.id);
  const max = Math.max(1, Math.min(10, Number(process.env.MAX_SESSIONS_PER_USER || 3)));
  if (owned.length >= max) return res.status(409).json({ error: 'You have reached the maximum of ' + max + ' WhatsApp sessions for this account.' });
  const existingSession = sessions.find(item => item.phone_number === phoneNumber && item.status !== 'deleted');
  if (existingSession) {
    if (existingSession.user_id === req.user.id && ['error', 'logged_out'].includes(existingSession.status)) {
      await whatsapp.stopSession(existingSession.id);
      await persistence.deletePrefix('auth:' + existingSession.id + ':');
      await persistence.deletePrefix('bot:' + existingSession.id + ':');
      sessions.splice(sessions.indexOf(existingSession), 1);
      writeStore('sessions', sessions);
      fs.rmSync(path.join(SESSION_DIR, existingSession.id), { recursive: true, force: true });
    } else {
      return res.status(409).json({ error: existingSession.user_id === req.user.id
        ? 'This number already has a WhatsApp session. Open Bot Management to reconnect or unlink it first.'
        : 'This WhatsApp number is already registered to another account on this platform.' });
    }
  }

  const id = crypto.randomUUID();
  const paths = sessionPaths(id);
  const session = {
    id, user_id: req.user.id, phone_number: phoneNumber, region, label,
    status: 'starting', pairing_code: null, error: null,
    created_at: new Date().toISOString(), last_seen_at: new Date().toISOString(),
    auth_dir: paths.authDir, data_dir: paths.dataDir
  };
  sessions.push(session);
  writeStore('sessions', sessions);
  // Return the session immediately; Baileys connects and requests the code in the background.
  whatsapp.startSession({
    id, phoneNumber, ...paths,
    accountId: req.user.id, accountRole: isOwnerEmail(req.user.email) ? 'owner' : 'user',
    onUpdate: patch => updateSession(id, patch),
    onMessage: message => recordMessage(message)
  }).catch(error => {
    updateSession(id, { status: 'error', pairing_code: null, error: String(error.message || 'Unable to start WhatsApp pairing.').slice(0, 240) });
  });
  return res.status(201).json({ sessionId: id, ...publicSession(session) });
});

app.post('/sessions/:id/pairing-code', auth, async (req, res) => {
  const session = readStore('sessions', []).find(item => item.id === req.params.id && item.user_id === req.user.id);
  if (!session) return res.status(404).json({ error: 'Session not found.' });
  if (session.status === 'online') return res.status(409).json({ error: 'This WhatsApp device is already connected.' });
  try {
    if (!whatsapp.isRunning(session.id)) {
      const paths = sessionPaths(session.id);
      updateSession(session.id, { status: 'starting', pairing_code: null, error: null });
      whatsapp.startSession({
        id: session.id, phoneNumber: session.phone_number, ...paths,
        accountId: req.user.id, accountRole: isOwnerEmail(req.user.email) ? 'owner' : 'user',
        onUpdate: patch => updateSession(session.id, patch),
        onMessage: message => recordMessage(message)
      }).catch(error => updateSession(session.id, { status: 'error', pairing_code: null, error: String(error.message || 'Unable to restart WhatsApp pairing.').slice(0, 240) }));
      return res.status(202).json({ ok: true, starting: true, message: 'A fresh WhatsApp connection is starting. This page will update automatically.' });
    }
    const code = await whatsapp.refreshPairingCode(session.id);
    const updated = updateSession(session.id, { status: 'pairing', pairing_code: code, error: null, last_seen_at: new Date().toISOString() });
    return res.json({ ok: true, pairing_code: code, session: publicSession(updated || session) });
  } catch (error) {
    return res.status(409).json({ error: String(error.message || 'Could not refresh the WhatsApp pairing code.') });
  }
});

app.delete('/sessions/:id', auth, async (req, res) => {
  const sessions = readStore('sessions', []);
  const index = sessions.findIndex(item => item.id === req.params.id && item.user_id === req.user.id);
  if (index < 0) return res.status(404).json({ error: 'Session not found.' });
  const session = sessions[index];
  await whatsapp.logoutSession(session.id);
  await persistence.deletePrefix('auth:' + session.id + ':');
  await persistence.deletePrefix('bot:' + session.id + ':');
  sessions.splice(index, 1);
  writeStore('sessions', sessions);
  fs.rmSync(path.join(SESSION_DIR, session.id), { recursive: true, force: true });
  return res.json({ ok: true });
});

app.post('/sessions/:id/restart', auth, async (req, res) => {
  const session = readStore('sessions', []).find(item => item.id === req.params.id && item.user_id === req.user.id);
  if (!session) return res.status(404).json({ error: 'Session not found.' });
  const paths = sessionPaths(session.id);
  try {
    updateSession(session.id, { status: 'restarting', error: null });
    const result = await whatsapp.restartSession({
      id: session.id, phoneNumber: session.phone_number, ...paths,
      accountId: req.user.id, accountRole: isOwnerEmail(req.user.email) ? 'owner' : 'user',
      onUpdate: patch => updateSession(session.id, patch),
      onMessage: message => recordMessage(message)
    });
    return res.json({ ok: true, ...result, session: publicSession(updateSession(session.id, { status: result.status || 'connecting', pairing_code: result.pairing_code || null }) || session) });
  } catch (error) {
    updateSession(session.id, { status: 'error', error: String(error.message || 'Restart failed.').slice(0, 240) });
    return res.status(502).json({ error: 'Could not restart this WhatsApp session.' });
  }
});


app.get('/safety/me', auth, (req, res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  return res.json({
    role: isOwnerEmail(req.user.email) ? 'owner' : 'user',
    account: safety.accountSnapshot(req.user.id),
    events: safety.accountEvents(req.user.id, 50)
  });
});
app.patch('/safety/me', auth, (req, res) => {
  try {
    safety.updateAccountSettings(req.user.id, req.body || {});
    return res.json({ ok: true, account: safety.accountSnapshot(req.user.id) });
  } catch (error) {
    return res.status(400).json({ error: error.message || 'Safety settings could not be updated.' });
  }
});
app.post('/safety/pause', auth, (req, res) => {
  safety.setAccountPaused(req.user.id, true);
  return res.json({ ok: true, account: safety.accountSnapshot(req.user.id) });
});
app.post('/safety/resume', auth, (req, res) => {
  safety.setAccountPaused(req.user.id, false);
  return res.json({ ok: true, account: safety.accountSnapshot(req.user.id) });
});
app.get('/safety/events', auth, (req, res) => {
  return res.json({ events: safety.accountEvents(req.user.id, 100) });
});

app.get('/runtime', auth, (_req, res) => {
  const memory = process.memoryUsage();
  res.json({
    platform: HOST_PROVIDER,
    provider: HOST_PROVIDER,
    region: HOST_REGION,
    location: HOST_REGION,
    node: process.version,
    operating_system: os.type() + ' ' + os.release(),
    architecture: os.arch(),
    cpu_cores_visible: os.cpus().length,
    cpu_limit_percent: process.env.HOSTING_CPU_LIMIT_PERCENT ? Number(process.env.HOSTING_CPU_LIMIT_PERCENT) : null,
    load_average: os.loadavg(),
    uptime_seconds: Math.floor(process.uptime()),
    memory: { rss: memory.rss, heapTotal: memory.heapTotal, heapUsed: memory.heapUsed, external: memory.external },
    memory_limit_bytes: process.env.HOSTING_MEMORY_LIMIT_MB ? Number(process.env.HOSTING_MEMORY_LIMIT_MB) * 1024 * 1024 : null,
    storage_limit_mb: process.env.HOSTING_STORAGE_LIMIT_MB ? Number(process.env.HOSTING_STORAGE_LIMIT_MB) : null,
    max_sessions_per_account: Math.max(1, Number(process.env.MAX_SESSIONS_PER_USER || 3)),
    bot_name: process.env.BOT_NAME || 'WANNA-CRY THANXIEE',
    prefix: process.env.BOT_PREFIX || '.',
    worker_connected: whatsapp.runningCount() > 0,
    active_workers: whatsapp.runningCount(),
    active_bot_processes: whatsapp.runningCount(),
    configured_server_count: serverRegistry().length + 1
  });
});
app.get('/analytics', auth, (req, res) => {
  const sessions = readStore('sessions', []).filter(item => item.user_id === req.user.id);
  res.json({ sessions_total: sessions.length, sessions_connected: sessions.filter(s => s.status === 'online').length });
});
app.get('/servers', auth, (_req, res) => {
  const configured = serverRegistry().map(item => ({ ...item, status: item.status || 'unverified', verified: false }));
  const current = {
    id: 'current-api', name: 'WhatsApp API + Baileys worker', provider: HOST_PROVIDER,
    region: HOST_REGION || 'Not exposed by host', country: process.env.HOSTING_COUNTRY || 'Not exposed by host', location: HOST_REGION || 'Not exposed by host',
    cpu: process.env.HOSTING_CPU_LIMIT_PERCENT ? process.env.HOSTING_CPU_LIMIT_PERCENT + '% allocated' : 'Not exposed by host',
    ram: process.env.HOSTING_MEMORY_LIMIT_MB ? process.env.HOSTING_MEMORY_LIMIT_MB + ' MiB allocated' : 'Not exposed by host',
    storage: process.env.HOSTING_STORAGE_LIMIT_MB ? process.env.HOSTING_STORAGE_LIMIT_MB + ' MiB allocated' : 'Not exposed by host',
    operating_system: os.type() + ' ' + os.release(), status: 'online', verified: true,
    note: whatsapp.runningCount() + ' Baileys worker(s) active in this API instance.'
  };
  const servers = [current, ...configured.filter(item => item.id !== current.id)];
  res.json({ total: servers.length, verified: 1, servers });
});

app.post('/groups/invite', auth, async (req, res) => {
  const sessionId = String(req.body?.sessionId || '');
  const groupJid = String(req.body?.groupJid || '');
  const owned = readStore('sessions', []).some(item => item.id === sessionId && item.user_id === req.user.id);
  if (!owned) return res.status(404).json({ error: 'WhatsApp session not found.' });
  if (!/^[0-9]+(?:-[0-9]+)?@g\\.us$/.test(groupJid)) return res.status(400).json({ error: 'Choose a valid WhatsApp group.' });
  try {
    const code = await whatsapp.groupInviteCode(sessionId, groupJid);
    return res.json({ inviteUrl: 'https://chat.whatsapp.com/' + code });
  } catch (error) { return res.status(409).json({ error: String(error.message || 'Invite link is unavailable. The connected bot may need group admin access.') }); }
});
// WhatsApp group discovery and native poll creation.
app.get('/groups', auth, async (req, res) => {
  const sessionId = String(req.query.sessionId || '');
  const owned = readStore('sessions', []).some(item => item.id === sessionId && item.user_id === req.user.id);
  if (!owned) return res.status(404).json({ error: 'WhatsApp session not found.' });
  try { return res.json({ groups: await whatsapp.listGroups(sessionId) }); }
  catch (error) { return res.status(409).json({ error: String(error.message || 'Could not load groups.') }); }
});
app.post('/polls/create', auth, async (req, res) => {
  const sessionId = String(req.body?.sessionId || '');
  const groupJid = String(req.body?.groupJid || '');
  const question = String(req.body?.question || '').trim();
  const options = Array.isArray(req.body?.options) ? req.body.options : [];
  const owned = readStore('sessions', []).some(item => item.id === sessionId && item.user_id === req.user.id);
  if (!owned) return res.status(404).json({ error: 'WhatsApp session not found.' });
  if (!/^[0-9]+(?:-[0-9]+)?@g\.us$/.test(groupJid)) return res.status(400).json({ error: 'Select a valid WhatsApp group.' });
  try {
    const result = await whatsapp.sendPoll(sessionId, groupJid, question, options, req.body?.selectableCount);
    return res.status(201).json({ ok: true, message: 'WhatsApp poll sent to the selected group.', messageId: result?.key?.id || null });
  } catch (error) { return res.status(409).json({ error: String(error.message || 'Could not send poll.') }); }
});

// Dashboard Chat Centre: messages are persisted per WhatsApp session owner.
app.get('/chat/conversations', auth, (req, res) => {
  const sessions = readStore('sessions', []).filter(item => item.user_id === req.user.id);
  const allowed = new Set(sessions.map(item => item.id));
  const messages = readStore('messages', []).filter(item => allowed.has(item.session_id));
  const map = new Map();
  for (const item of messages) {
    const key = item.session_id + ':' + item.chat_jid;
    const prev = map.get(key);
    if (!prev || prev.timestamp < item.timestamp) map.set(key, { session_id: item.session_id, chat_jid: item.chat_jid, last_message: item.text, timestamp: item.timestamp, direction: item.direction });
  }
  res.json({ conversations: [...map.values()].sort((a,b) => b.timestamp-a.timestamp) });
});
app.get('/chat/messages', auth, (req, res) => {
  const sessionId = String(req.query.sessionId || '');
  const chatJid = String(req.query.chatJid || '');
  const owned = readStore('sessions', []).some(item => item.id === sessionId && item.user_id === req.user.id);
  if (!owned || !chatJid) return res.status(404).json({ error: 'Conversation not found.' });
  const messages = readStore('messages', []).filter(item => item.session_id === sessionId && item.chat_jid === chatJid).slice(-200);
  res.json({ messages });
});
app.post('/chat/send', auth, async (req, res) => {
  const sessionId = String(req.body?.sessionId || '');
  const chatJid = String(req.body?.chatJid || '');
  const message = String(req.body?.message || '').trim().slice(0, 4000);
  const owned = readStore('sessions', []).some(item => item.id === sessionId && item.user_id === req.user.id);
  if (!owned || !chatJid || !/^[0-9]+(?:-[0-9]+)?@(s\.whatsapp\.net|g\.us)$/.test(chatJid)) return res.status(400).json({ error: 'Choose a valid conversation.' });
  if (!message) return res.status(400).json({ error: 'Enter a message before sending.' });
  try {
    await whatsapp.sendText(sessionId, chatJid, message);
    const messages = readStore('messages', []);
    messages.push({ id: crypto.randomUUID(), session_id: sessionId, chat_jid: chatJid, text: message, direction: 'outbound', timestamp: Date.now() });
    const retained = messages.slice(-10000);
    writeStore('messages', retained);
    writeStore('message_count', { count: retained.length });
    res.json({ ok: true });
  } catch (error) { res.status(503).json({ error: error.message || 'WhatsApp session is not connected.' }); }
});

app.get('/community/users', auth, (req, res) => {
  const query = String(req.query?.q || '').trim().toLowerCase().slice(0, 60);
  const users = readStore('users', [])
    .filter(user => user.id !== req.user.id)
    .map(user => ({
      id: user.id,
      display_name: user.display_name || (user.guest ? 'Guest ' + String(user.id).slice(0, 5).toUpperCase() : String(user.email || 'Member').split('@')[0]),
      role: isOwnerEmail(user.email) ? 'Owner' : (user.guest ? 'Guest' : 'Member'),
      joined_at: user.created_at || null
    }))
    .filter(user => !query || (user.display_name + ' ' + user.role).toLowerCase().includes(query))
    .slice(0, 100);
  res.set('Cache-Control', 'no-store');
  return res.json({ users, total: users.length });
});
app.post('/feedback', auth, (req, res) => {
  const category = String(req.body?.category || 'Suggestion').trim().slice(0, 40);
  const message = String(req.body?.message || '').trim().slice(0, 3000);
  if (message.length < 8) return res.status(400).json({ error: 'Please enter at least 8 characters of feedback.' });
  const rows = readStore('feedback', []);
  rows.push({ id: crypto.randomUUID(), user_id: req.user.id, category, message, created_at: new Date().toISOString(), status: 'new' });
  writeStore('feedback', rows.slice(-5000));
  return res.status(201).json({ ok: true, message: 'Thank you. Your feedback has been submitted.' });
});
app.post('/ratings', auth, (req, res) => {
  const rating = Number(req.body?.rating);
  const review = String(req.body?.review || '').trim().slice(0, 1000);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ error: 'Choose a rating from 1 to 5 stars.' });
  const rows = readStore('ratings', []);
  const existing = rows.findIndex(row => row.user_id === req.user.id);
  const record = { user_id: req.user.id, rating, review, updated_at: new Date().toISOString() };
  if (existing >= 0) rows[existing] = record; else rows.push(record);
  writeStore('ratings', rows.slice(-5000));
  return res.status(201).json({ ok: true, message: 'Thank you for rating WANNA-CRY THANXIEE.' });
});

app.post('/supporter/verify', auth, async (req, res) => {
  const username = String(req.body?.githubUsername || '').trim().replace(/^@/, '');
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(username)) return res.status(400).json({ error: 'Enter a valid GitHub username.' });
  const owner = 'Codezerox145';
  const repo = 'wanna-crythanxie-v4145';
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'WANNA-CRY-THANXIEE' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  try {
    const [starredRepos, ownedRepos] = await Promise.all([
      (async () => {
        const all = [];
        for (let page = 1; page <= 10; page++) {
          const response = await fetch('https://api.github.com/users/' + encodeURIComponent(username) + '/starred?per_page=100&page=' + page, { headers });
          if (response.status === 403 || response.status === 429) throw Object.assign(new Error('GitHub rate limited'), { rateLimited: true });
          if (!response.ok) throw new Error('GitHub star lookup failed');
          const batch = await response.json(); all.push(...batch);
          if (!Array.isArray(batch) || batch.length < 100) break;
        }
        return all;
      })(),
      (async () => {
        const all = [];
        for (let page = 1; page <= 10; page++) {
          const response = await fetch('https://api.github.com/users/' + encodeURIComponent(username) + '/repos?type=owner&per_page=100&page=' + page, { headers });
          if (response.status === 403 || response.status === 429) throw Object.assign(new Error('GitHub rate limited'), { rateLimited: true });
          if (!response.ok) throw new Error('GitHub fork lookup failed');
          const batch = await response.json(); all.push(...batch);
          if (!Array.isArray(batch) || batch.length < 100) break;
        }
        return all;
      })()
    ]);
    const targetRepo = (owner + '/' + repo).toLowerCase();
    const isStarred = starredRepos.some(item => String(item.full_name || '').toLowerCase() === targetRepo);
    const isForked = ownedRepos.some(item => item.fork && String(item.parent?.full_name || '').toLowerCase() === targetRepo);
    if (!isStarred || !isForked) return res.status(403).json({ error: 'GitHub verification incomplete. Both a star and a fork of the official repository are required.', starred: isStarred, forked: isForked, repository: 'https://github.com/' + owner + '/' + repo });
    if (req.body?.issueOtp === false) return res.json({ ok: true, starred: true, forked: true, github_username: username, message: 'GitHub star and fork verified.' });
    const code = String(crypto.randomInt(100000, 1000000));
    const records = readStore('supporter_otps', []).filter(item => item.user_id !== req.user.id || item.used || item.expires_at > Date.now());
    records.push({ user_id: req.user.id, github_username: username, code_hash: crypto.createHash('sha256').update(code).digest('hex'), expires_at: Date.now() + 10 * 60 * 1000, used: false });
    writeStore('supporter_otps', records.slice(-5000));
    return res.json({ ok: true, otp: code, expires_in_seconds: 600, message: 'GitHub star and fork verified. This one-time code expires in 10 minutes. Send it to the owner to request a VIP unlock key.' });
  } catch (error) { if (error.rateLimited) return res.status(503).json({ error: 'GitHub verification is rate limited. Please try again later.' }); return res.status(502).json({ error: 'Could not verify your GitHub activity right now. Please retry later.' }); }
});
app.post('/supporter/redeem-otp', auth, (req, res) => {
  const code = String(req.body?.otp || '').trim();
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the six-digit OTP.' });
  const records = readStore('supporter_otps', []);
  const record = [...records].reverse().find(item => item.user_id === req.user.id && !item.used && item.expires_at > Date.now());
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  if (!record || record.code_hash !== hash) return res.status(400).json({ error: 'OTP is invalid, expired or already used. Verify your GitHub star and fork again.' });
  record.used = true; record.used_at = Date.now(); writeStore('supporter_otps', records);
  return res.json({ ok: true, message: 'Supporter OTP accepted. Contact the owner with your GitHub username to request a VIP unlock key.' });
});

app.get('/dashboard/metrics', auth, (req, res) => {
  const users = readStore('users', []);
  const sessions = readStore('sessions', []);
  const mine = sessions.filter(item => item.user_id === req.user.id);
  const online = sessions.filter(item => item.status === 'online');
  const pairing = sessions.filter(item => ['pairing', 'starting', 'connecting', 'reconnecting', 'qr', 'pending'].includes(String(item.status || '').toLowerCase()));
  const pairedUsers = new Set(online.map(item => item.user_id));
  res.set('Cache-Control', 'no-store, max-age=0');
  return res.json({
    users_total: users.length,
    paired_users: pairedUsers.size,
    sessions_total: sessions.length,
    sessions_online: online.length,
    sessions_pairing: pairing.length,
    sessions_offline: Math.max(0, sessions.length - online.length - pairing.length),
    active_workers: whatsapp.runningCount(),
    messages_total: messageCount(),
    my_sessions: mine.map(publicSession).sort((a, b) => new Date(b.last_seen_at || b.created_at) - new Date(a.last_seen_at || a.created_at)).slice(0, 20),
    updated_at: new Date().toISOString()
  });
});

app.get('/owner/overview', auth, ownerOnly, (_req, res) => {
  const users = readStore('users', []);
  const sessions = readStore('sessions', []);
  const otp = readStore('supporter_otps', []);
  res.json({
    users_total: users.length,
    owner_accounts: users.filter(user => isOwnerEmail(user.email)).length,
    sessions_total: sessions.length,
    sessions_online: sessions.filter(item => item.status === 'online').length,
    paired_users: new Set(sessions.filter(item => item.status === 'online').map(item => item.user_id)).size,
    messages_total: messageCount(),
    feedback_total: readStore('feedback', []).length,
    ratings_total: readStore('ratings', []).length,
    supporter_verifications: otp.filter(item => item.used).length,
    pending_otps: otp.filter(item => !item.used && item.expires_at > Date.now()).length,
    worker_count: whatsapp.runningCount(),
    api_uptime_seconds: Math.floor(process.uptime()),
    environment: { server_registry_configured: serverRegistry().length > 0, owner_emails_configured: (process.env.OWNER_EMAILS || '').split(',').filter(Boolean).length > 0, github_verification: true, email_delivery_configured: Boolean(process.env.RESEND_API_KEY && process.env.OWNER_EMAILS) }
  });
});

app.get('/owner/safety', auth, ownerOnly, (_req, res) => {
  const users = readStore('users', []);
  const sessions = readStore('sessions', []);
  const accounts = users.map(user => {
    const owned = sessions.filter(session => session.user_id === user.id);
    return {
      id: user.id,
      email: user.email,
      role: isOwnerEmail(user.email) ? 'owner' : 'user',
      sessions_total: owned.length,
      sessions_online: owned.filter(session => session.status === 'online').length,
      safety: safety.accountSnapshot(user.id)
    };
  }).sort((a, b) => Number(b.role === 'owner') - Number(a.role === 'owner') || b.sessions_total - a.sessions_total);
  return res.json({ global: safety.globalSnapshot(), accounts, events: safety.globalEvents(100) });
});
app.patch('/owner/safety/accounts/:userId', auth, ownerOnly, (req, res) => {
  const userId = String(req.params.userId || '').slice(0, 128);
  const target = readStore('users', []).find(user => user.id === userId);
  if (!target) return res.status(404).json({ error: 'Dashboard account not found.' });
  if (typeof req.body?.paused !== 'boolean') return res.status(400).json({ error: 'Provide paused as true or false.' });
  safety.setAccountPaused(userId, req.body.paused, req.user.id);
  return res.json({ ok: true, account: safety.accountSnapshot(userId) });
});
app.post('/owner/safety/global', auth, ownerOnly, (req, res) => {
  if (typeof req.body?.paused !== 'boolean') return res.status(400).json({ error: 'Provide paused as true or false.' });
  safety.setGlobalPaused(req.body.paused, req.user.id);
  return res.json({ ok: true, global: safety.globalSnapshot() });
});
app.get('/owner/safety/events', auth, ownerOnly, (_req, res) => {
  return res.json({ events: safety.globalEvents(200) });
});

app.get('/owner/users', auth, ownerOnly, (_req, res) => {
  const users = readStore('users', []).map(user => ({ id: user.id, email: user.email, role: isOwnerEmail(user.email) ? 'owner' : 'user', created_at: user.created_at }));
  res.json({ users });
});
app.use((error, _req, res, _next) => {
  console.error('API request error:', error.message);
  res.status(500).json({ error: 'An unexpected API error occurred.' });
});

async function boot() {
  const restored = await persistence.init();
  // Restore durable platform records before any API route can read local caches.
  for (const [recordKey, contents] of restored.entries()) {
    if (!recordKey.startsWith('platform:')) continue;
    const filename = recordKey.slice('platform:'.length);
    if (!/^[a-z0-9_-]+\\.json$/i.test(filename)) continue;
    fs.writeFileSync(path.join(DATA_DIR, filename), contents, { mode: 0o600 });
  }
  // Import pre-existing local JSON stores on the first Supabase-enabled boot.
  for (const filename of fs.readdirSync(DATA_DIR).filter(name => /^[a-z0-9_-]+\\.json$/i.test(name))) {
    const recordKey = 'platform:' + filename;
    if (!restored.has(recordKey)) persistence.put(recordKey, fs.readFileSync(path.join(DATA_DIR, filename), 'utf8'));
  }

  const saved = readStore('sessions', []);
  for (const session of saved) {
    const paths = sessionPaths(session.id);
    await persistence.hydratePrefix('bot:' + session.id + ':', paths.dataDir);
    await persistence.persistDirectory('bot:' + session.id + ':', paths.dataDir);
  }
  await persistence.flush();

  server = app.listen(PORT, '0.0.0.0', () => {
    console.log(SERVICE + ' listening on port ' + PORT);
    for (const session of saved) {
      if (!['online', 'reconnecting', 'connecting'].includes(session.status)) continue;
      const paths = sessionPaths(session.id);
      const ownerUser = readStore('users', []).find(user => user.id === session.user_id);
      whatsapp.startSession({
        id: session.id, phoneNumber: session.phone_number, ...paths,
        accountId: session.user_id, accountRole: isOwnerEmail(ownerUser?.email) ? 'owner' : 'user',
        onUpdate: patch => updateSession(session.id, patch),
        onMessage: message => recordMessage(message)
      }).catch(error => updateSession(session.id, { status: 'error', error: String(error.message || 'Reconnect failed.').slice(0, 200) }));
    }
  });
}

boot().catch(error => {
  console.error('Startup persistence initialization failed:', error.message);
  process.exit(1);
});

function shutdown(signal) {
  console.log('Received ' + signal + ', closing WhatsApp sessions.');
  const sessions = readStore('sessions', []);
  Promise.all(sessions.map(session => whatsapp.stopSession(session.id)))
    .then(() => persistence.flush())
    .finally(() => server?.close(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
