// Smart, confirmed bulk moderation for WANNA-CRY THANXIEE.
// Country filtering deliberately uses only full phone-number JIDs. LID or
// otherwise opaque identifiers are skipped rather than guessed.
const db = require('../lib/db');
const { brandedReply, usageGuide } = require('../lib/brand');
const { isGroupAdmin } = require('../lib/permissions');

const PENDING_KEY = (group) => `${group}:pendingBulkModeration`;
const PHONE_JID = /^([1-9]\\d{5,14})@s\\.whatsapp\\.net$/;
const COUNTRY_CODE = /^\\+[1-9]\\d{0,3}$/;
const MAX_BATCH = 10;
const EXPIRES_MS = 5 * 60 * 1000;

function phoneDigits(jid) {
  const match = PHONE_JID.exec(String(jid || ''));
  return match ? match[1] : null;
}
function countryMatches(jid, code) {
  const digits = phoneDigits(jid);
  return Boolean(digits && digits.startsWith(code.slice(1)));
}
function adminError(ctx, needsBot = true) {
  if (!ctx.isGroup) return 'This command only works inside a group.';
  if (!isGroupAdmin(ctx.participants, ctx.sender) && !ctx.isOwner) return 'Only group admins can use this.';
  if (needsBot && !isGroupAdmin(ctx.participants, ctx.botJid)) return 'I need group-admin permission to perform this action.';
  return null;
}
function normalizeParticipant(p) {
  return typeof p === 'string' ? p : p?.jid || p?.id || null;
}
function pendingRequestsAvailable(sock) {
  return typeof sock.groupRequestParticipantsList === 'function' &&
    typeof sock.groupRequestParticipantsUpdate === 'function';
}
async function requestRows(ctx) {
  if (!pendingRequestsAvailable(ctx.sock)) throw new Error('This Baileys version does not expose join-request actions.');
  const rows = await ctx.sock.groupRequestParticipantsList(ctx.chatJid);
  return Array.isArray(rows) ? rows.map(normalizeParticipant).filter(Boolean) : [];
}
function savePreview(ctx, action, ids, details = {}) {
  const pending = { action, ids, details, createdAt: Date.now(), expiresAt: Date.now() + EXPIRES_MS };
  db.set('groups', PENDING_KEY(ctx.chatJid), pending);
  return pending;
}
function previewText(action, ids, details = {}) {
  const label = action === 'kick' ? 'REMOVE MEMBERS' : action === 'accept' ? 'ACCEPT REQUESTS' : 'REJECT REQUESTS';
  return brandedReply('CONFIRM ' + label, [
    details.country ? `Country: ${details.country}` : 'Filter: all matching entries',
    `Matches: ${ids.length}`,
    details.skipped ? `Skipped: ${details.skipped} (admins / hidden numbers)` : null,
    `Next: .confirm${action}`,
    'Expires in 5 minutes. No action taken yet.'
  ].filter(Boolean));
}
async function runBatches(ctx, ids, action) {
  let attempted = 0;
  let confirmed = 0;
  const operation = action === 'kick'
    ? (batch) => ctx.sock.groupParticipantsUpdate(ctx.chatJid, batch, 'remove')
    : (batch) => ctx.sock.groupRequestParticipantsUpdate(ctx.chatJid, batch, action === 'accept' ? 'approve' : 'reject');
  for (let i = 0; i < ids.length; i += MAX_BATCH) {
    const batch = ids.slice(i, i + MAX_BATCH);
    const result = await operation(batch);
    attempted += batch.length;
    if (Array.isArray(result)) {
      confirmed += result.filter((entry) => entry && (entry.status === 200 || entry.status === '200')).length;
    } else if (result) {
      confirmed += batch.length;
    }
  }
  return { attempted, confirmed };
}
function countryArg(args) {
  const raw = String(args[0] || '');
  if (!COUNTRY_CODE.test(raw)) return null;
  const limitRaw = args[1];
  const limit = limitRaw == null ? null : Number.parseInt(limitRaw, 10);
  if (limitRaw != null && (!Number.isInteger(limit) || limit < 1 || limit > 100)) return false;
  return { code: raw, limit };
}
async function previewKick(ctx) {
  const err = adminError(ctx);
  if (err) return brandedReply('ACCESS DENIED', [err]);
  const filter = countryArg(ctx.args);
  if (filter === false) return usageGuide('kick', '.kick +<country-code> [limit]', '.kick +263 10');
  if (!filter) {
    const target = ctx.quotedParticipant || ctx.mentions?.[0];
    if (!target) return usageGuide('kick', '.kick @user or reply, OR .kick +<country-code> [limit]', '.kick +263 10');
    const participant = (ctx.participants || []).find((p) => (p.id || p.jid) === target);
    if (!participant || participant.admin || target === ctx.botJid) return brandedReply('KICK BLOCKED', ['Target is not an eligible non-admin group member.']);
    const saved = savePreview(ctx, 'kick', [target], { country: null, skipped: 0 });
    return previewText('kick', saved.ids, saved.details);
  }
  const members = (ctx.participants || []).map((p) => ({ jid: normalizeParticipant(p), admin: Boolean(p.admin) }));
  const eligible = members.filter((p) => p.jid && !p.admin && p.jid !== ctx.botJid && countryMatches(p.jid, filter.code));
  const ids = filter.limit ? eligible.slice(0, filter.limit).map((p) => p.jid) : eligible.map((p) => p.jid);
  const skipped = members.filter((p) => !phoneDigits(p.jid)).length;
  savePreview(ctx, 'kick', ids, { country: filter.code, skipped });
  return previewText('kick', ids, { country: filter.code, skipped });
}
async function previewRequests(ctx, action, all = false) {
  const err = adminError(ctx);
  if (err) return brandedReply('ACCESS DENIED', [err]);
  let filter = null;
  if (!all) {
    filter = countryArg(ctx.args);
    if (!filter || filter === false || filter.limit) return usageGuide(action, `.${action} +<country-code>`, `.${action} +263`);
  }
  try {
    const requests = await requestRows(ctx);
    const ids = all ? requests : requests.filter((jid) => countryMatches(jid, filter.code));
    const skipped = requests.length - ids.length;
    savePreview(ctx, action, ids, { country: filter?.code || null, skipped });
    return ids.length ? previewText(action, ids, { country: filter?.code || 'ALL', skipped }) :
      brandedReply('JOIN REQUESTS', [filter ? `No pending requests match ${filter.code}.` : 'No pending requests.']);
  } catch (error) {
    return brandedReply('REQUESTS UNAVAILABLE', [String(error.message || 'Could not load join requests.').slice(0, 150)]);
  }
}
async function confirm(ctx, action) {
  const err = adminError(ctx);
  if (err) return brandedReply('ACCESS DENIED', [err]);
  const key = PENDING_KEY(ctx.chatJid);
  const pending = db.get('groups', key, null);
  if (!pending || pending.action !== action || !Array.isArray(pending.ids)) {
    return brandedReply('NOTHING TO CONFIRM', [`Run the matching preview command before .confirm${action}.`]);
  }
  if (Date.now() > pending.expiresAt) {
    db.del('groups', key);
    return brandedReply('CONFIRMATION EXPIRED', ['Run the preview command again.']);
  }
  db.del('groups', key);
  if (!pending.ids.length) return brandedReply('NO MATCHES', ['No eligible targets were found.']);
  try {
    const result = await runBatches(ctx, pending.ids, action);
    return brandedReply('MODERATION COMPLETE', [
      `Action: ${action.toUpperCase()}`,
      `Processed: ${result.attempted}`,
      `Confirmed: ${result.confirmed}`,
      'Some results may be unavailable if WhatsApp rejected an individual action.'
    ]);
  } catch (error) {
    return brandedReply('MODERATION PARTIAL', [String(error.message || 'WhatsApp action failed.').slice(0, 150), `Targets queued: ${pending.ids.length}`]);
  }
}

module.exports = {
  kickcountry: { hidden: true, category: 'group', usage: '.kick +<country-code> [limit]', example: '.kick +263 10', run: previewKick },
  accept: { category: 'group', usage: '.accept +<country-code>', example: '.accept +263', run: (ctx) => previewRequests(ctx, 'accept') },
  reject: { category: 'group', usage: '.reject +<country-code>', example: '.reject +263', run: (ctx) => previewRequests(ctx, 'reject') },
  acceptallcountry: { hidden: true, category: 'group', usage: '.acceptall', example: '.acceptall', run: (ctx) => previewRequests(ctx, 'accept', true) },
  rejectallcountry: { hidden: true, category: 'group', usage: '.rejectall', example: '.rejectall', run: (ctx) => previewRequests(ctx, 'reject', true) },
  confirmkick: { hidden: true, category: 'group', usage: '.confirmkick', example: '.confirmkick', run: (ctx) => confirm(ctx, 'kick') },
  confirmaccept: { hidden: true, category: 'group', usage: '.confirmaccept', example: '.confirmaccept', run: (ctx) => confirm(ctx, 'accept') },
  confirmreject: { hidden: true, category: 'group', usage: '.confirmreject', example: '.confirmreject', run: (ctx) => confirm(ctx, 'reject') }
};
