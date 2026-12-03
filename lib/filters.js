// lib/filters.js
// Group filters run before command routing; enabled link protection applies to
// all regular members, including links in captions and wrapped message content.

const db = require('../lib/db');
const { brandedReply } = require('./brand');
const { RateLimiter } = require('./antiban');

const spamLimiter = new RateLimiter({ windowMs: 10_000, maxPerWindow: 6 });

function getFlag(groupJid, flag) {
  return db.get('groups', `${groupJid}:${flag}`, false);
}

function isWhitelisted(groupJid, sender) {
  return db.get('groups', `${groupJid}:whitelist`, []).includes(sender);
}

function collectText(value, seen = new Set(), depth = 0) {
  if (!value || typeof value !== 'object' || seen.has(value) || depth > 8) return [];
  seen.add(value);
  const found = [];
  for (const key of ['conversation', 'text', 'caption', 'title', 'description', 'matchedText']) {
    if (typeof value[key] === 'string' && value[key]) found.push(value[key]);
  }
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') found.push(...collectText(child, seen, depth + 1));
  }
  return found;
}

function normalizeLinkText(text) {
  return String(text || '')
    .replace(/h\s*tt\s*ps?/gi, match => match.replace(/\s+/g, ''))
    .replace(/\[(?:\.|dot)\]|\((?:\.|dot)\)|\{(?:\.|dot)\}/gi, '.')
    .replace(/\s+(?:dot)\s+/gi, '.')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\s*:\s*\/\s*\/\s*/g, '://')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s*@\s*/g, '@')
    .replace(/\bhxxps?:\/\//gi, 'https://')
    .replace(/\bwww\s*\./gi, 'www.');
}

const LINK_RE = /(?:\b(?:https?|ftp):\/\/|\bwww\.|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:[a-z]{2,63})(?::\d{2,5})?(?:[/?#][^\s<>()]*)?|\b(?:wa\.me|chat\.whatsapp\.com|t\.me|telegram\.me|bit\.ly|tinyurl\.com|shorturl\.at|rb\.gy)\b)/i;

function hasLink(value) {
  const text = normalizeLinkText(collectText(value).join(' '));
  return LINK_RE.test(text);
}

function checkViolations(groupJid, msg, sender, isSenderAdmin) {
  if (isSenderAdmin || isWhitelisted(groupJid, sender)) return null;
  if (db.get('groups', `${groupJid}:muted`, []).includes(sender)) return 'muted: member is muted';
  const text = collectText(msg?.message || {}).join(' ');
  const mentions = msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];

  if (getFlag(groupJid, 'antilink') && hasLink(msg?.message)) return 'antilink: link posted';
  if (getFlag(groupJid, 'antiinvite') && /chat\s*\.\s*whatsapp\s*\.\s*com\s*\//i.test(normalizeLinkText(text))) return 'antiinvite: group invite link posted';

  if (getFlag(groupJid, 'antibadword')) {
    const badwords = db.get('groups', `${groupJid}:badwords`, []);
    const lower = text.toLowerCase();
    if (badwords.some(w => w && lower.includes(w))) return 'antibadword: banned word used';
  }
  if (getFlag(groupJid, 'antimention') && mentions.length > 10) return 'antimention: excessive mentions';
  if (getFlag(groupJid, 'anticaps') && text.length > 10) {
    const letters = text.replace(/[^a-zA-Z]/g, '');
    const upper = text.replace(/[^A-Z]/g, '');
    if (letters.length > 10 && upper.length / letters.length > 0.8) return 'anticaps: excessive caps';
  }
  if (getFlag(groupJid, 'antilongtext') && text.length > 2000) return 'antilongtext: message too long';
  if (getFlag(groupJid, 'antimedia') && (msg.message?.imageMessage || msg.message?.videoMessage)) return 'antimedia: media not allowed';
  if (getFlag(groupJid, 'antisticker') && msg.message?.stickerMessage) return 'antisticker: stickers not allowed';
  if (getFlag(groupJid, 'antivoice') && msg.message?.audioMessage?.ptt) return 'antivoice: voice notes not allowed';
  if (getFlag(groupJid, 'antidocument') && msg.message?.documentMessage) return 'antidocument: documents not allowed';
  if (getFlag(groupJid, 'anticontact') && msg.message?.contactMessage) return 'anticontact: contact cards not allowed';
  if (getFlag(groupJid, 'antilocation') && msg.message?.locationMessage) return 'antilocation: location sharing not allowed';
  if (getFlag(groupJid, 'antiviewonce') && (msg.message?.viewOnceMessage || msg.message?.viewOnceMessageV2)) return 'antiviewonce: view-once media not allowed';
  if (getFlag(groupJid, 'antispam') && !spamLimiter.allow(`${groupJid}:${sender}`)) return 'antispam: sending too fast';
  return null;
}

async function enforce(sock, groupJid, msg, sender, violation) {
  const mutedViolation = String(violation || '').startsWith('muted:');
  const filterName = String(violation || '').split(':')[0];
  const configured = db.get('groups', `${groupJid}:${filterName}:action`, db.get('groups', `${groupJid}:antiaction`, 'warn'));
  const action = mutedViolation ? 'delete' : configured;
  const wantsDelete = action !== 'warn';
  let deleteFailed = false;

  if (wantsDelete) {
    try { await sock.sendMessage(groupJid, { delete: msg.key }); }
    catch (_) { deleteFailed = true; }
  }

  if (mutedViolation) return;
  const parts = [`Reason : ${violation}`, `Action : ${action}`];
  let removed = false;
  let removalFailed = false;

  if (action === 'kick' || action === 'delete+kick') {
    try {
      const results = await sock.groupParticipantsUpdate(groupJid, [sender], 'remove');
      if (Array.isArray(results) && results.length) {
        const target = String(sender || '').split(':')[0];
        const result = results.find(item => String(item.jid || '').split(':')[0] === target) || results[0];
        removed = String(result.status || '200') === '200' && !result.error;
        removalFailed = !removed;
      } else {
        removalFailed = true;
      }
    } catch (_) {
      removalFailed = true;
    }
    parts.push(removed ? 'Member removal : SUCCESS' : 'Member removal : FAILED — check bot admin rights and participant ID');
  } else if (action === 'mute') {
    const key = `${groupJid}:muted`;
    const muted = db.get('groups', key, []);
    if (!muted.includes(sender)) muted.push(sender);
    db.set('groups', key, muted);
  } else if (action === 'warn' || action === 'delete+warn') {
    const key = `${groupJid}:${sender}`;
    const warns = db.get('modlog', key, []);
    warns.push({ by: 'auto-filter', reason: violation, time: Date.now() });
    db.set('modlog', key, warns);
  }

  if (deleteFailed) parts.push('Message deletion : FAILED — check bot admin rights');
  if (action === 'delete' && !deleteFailed) return;
  if (action === 'kick' && removed && !deleteFailed) return;
  if (action === 'delete+kick' && removed && !deleteFailed) return;
  if (removalFailed || deleteFailed || action === 'warn' || action === 'delete+warn' || action === 'mute' || action === 'kick' || action === 'delete+kick') {
    await sock.sendMessage(groupJid, {
      text: brandedReply('FILTER TRIGGERED', [`@${sender.split('@')[0]} violated a group filter.`, ...parts]),
      mentions: [sender]
    });
  }
}

module.exports = { checkViolations, enforce, hasLink, normalizeLinkText };
