// Privacy-respecting media and status helpers for WANNA-CRY THANXIEE.
// These commands only process media the user has legitimately shared with the bot.
// View-once payloads are deliberately rejected; no privacy or screenshot bypass.

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { brandedReply, usageGuide } = require('../lib/brand');
const { askGemini, PRESETS } = require('../lib/gemini');

const TMP = path.join(require('node:os').tmpdir(), 'wanna-cry-thanxiee');
fs.mkdirSync(TMP, { recursive: true });

function unwrap(message) {
  let current = message || {};
  for (let i = 0; i < 5; i++) {
    if (current.ephemeralMessage?.message) current = current.ephemeralMessage.message;
    else if (current.documentWithCaptionMessage?.message) current = current.documentWithCaptionMessage.message;
    else break;
  }
  return current;
}
function viewOnce(message) {
  const m = unwrap(message);
  return Boolean(m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension ||
    Object.values(m).some(v => v && typeof v === 'object' && (v.viewOnce || v.isViewOnce)));
}
function quotedMedia(ctx) {
  const message = ctx.quotedMsgFull?.message;
  if (!message) return null;
  if (viewOnce(message)) return { blocked: true };
  const m = unwrap(message);
  const type = ['imageMessage','videoMessage','audioMessage','documentMessage','stickerMessage'].find(k => m[k]);
  return type ? { message: ctx.quotedMsgFull, type, content: m[type] } : null;
}
async function getBuffer(ctx) {
  const media = quotedMedia(ctx);
  if (!media || media.blocked) return media;
  const buffer = await downloadMediaMessage(media.message, 'buffer', {}, {
    logger: require('pino')({ level: 'silent' }),
    reuploadRequest: ctx.sock?.updateMediaMessage
  });
  return { ...media, buffer };
}
function safeText(ctx) { return (ctx.args || []).join(' ').trim() || String(ctx.quotedText || '').trim(); }
function command(name, usage, example, run) {
  return { category: 'sticker', usage, example, async run(ctx) { return run(ctx); } };
}
function toolUnavailable(label, binary) {
  return brandedReply(label, [`Install the optional local tool "${binary}" on the bot host to enable this command.`, 'No paid API is used.']);
}
function runBinary(binary, args, timeout = 60000) {
  return new Promise((resolve, reject) => execFile(binary, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) return reject(err);
    resolve(String(stdout || stderr || '').trim());
  }));
}

const commands = {
  vv: command('vv', '.vv (reply to media shared in chat)', '.vv', async ctx => {
    const media = await getBuffer(ctx);
    if (!media) return usageGuide('vv', '.vv (reply to an image/video/audio/document)', '.vv');
    if (media.blocked) return brandedReply('VIEW-ONCE PROTECTED', ['This media is view-once. I cannot bypass WhatsApp viewing or screenshot protections.']);
    if (media.type === 'imageMessage') return { image: media.buffer, caption: 'Shared media copy' };
    if (media.type === 'videoMessage') return { video: media.buffer, caption: 'Shared media copy' };
    if (media.type === 'audioMessage') return { document: media.buffer, mimetype: media.content.mimetype || 'audio/ogg', fileName: 'shared-audio.ogg' };
    return { document: media.buffer, mimetype: media.content.mimetype || 'application/octet-stream', fileName: media.content.fileName || 'shared-file' };
  }),
  vv2: command('vv2', '.vv2 (reply to media shared in chat)', '.vv2', async ctx => {
    const media = await getBuffer(ctx);
    if (!media) return usageGuide('vv2', '.vv2 (reply to media shared in chat)', '.vv2');
    if (media.blocked) return brandedReply('VIEW-ONCE PROTECTED', ['View-once content cannot be recovered or copied by this bot.']);
    return { document: media.buffer, mimetype: media.content.mimetype || 'application/octet-stream', fileName: media.content.fileName || (media.type === 'imageMessage' ? 'shared-image.jpg' : 'shared-media') };
  }),
  save: command('save', '.save (reply to media shared with the bot)', '.save', async ctx => {
    const media = await getBuffer(ctx);
    if (!media) return usageGuide('save', '.save (reply to media)', '.save');
    if (media.blocked) return brandedReply('SAVE BLOCKED', ['View-once content is not eligible for saving.']);
    const ownJid = ctx.sock?.user?.id;
    if (!ownJid) return brandedReply('SAVE UNAVAILABLE', ['Could not identify this bot session private chat.']);
    const caption = brandedReply('SAVED MEDIA', ['A copy of the media you shared has been sent to this bot account chat.']);
    try {
      const payload = media.type === 'imageMessage' ? { image: media.buffer } :
        media.type === 'videoMessage' ? { video: media.buffer } :
        media.type === 'audioMessage' ? { audio: media.buffer, mimetype: media.content.mimetype || 'audio/ogg' } :
        { document: media.buffer, mimetype: media.content.mimetype || 'application/octet-stream', fileName: media.content.fileName || 'saved-file' };
      await ctx.sock.sendMessage(ownJid, payload);
      return brandedReply('SAVED', ['A private copy was sent to the paired account chat.']);
    } catch (_) { return brandedReply('SAVE FAILED', ['Could not send the media copy to the paired account chat.']); }
  }),
  savestatus: command('savestatus', '.savestatus (reply to a status you are allowed to share)', '.savestatus', async ctx => {
    const media = await getBuffer(ctx);
    if (!media) return brandedReply('STATUS SAVE', ['Share or forward the status into your chat first, then reply to that shared media with .savestatus.']);
    if (media.blocked) return brandedReply('STATUS NOT SAVED', ['View-once content cannot be saved.']);
    const ownJid = ctx.sock?.user?.id;
    if (!ownJid) return brandedReply('SAVE UNAVAILABLE', ['Could not identify this bot session private chat.']);
    const payload = media.type === 'imageMessage' ? { image: media.buffer } :
      media.type === 'videoMessage' ? { video: media.buffer } :
      media.type === 'audioMessage' ? { audio: media.buffer, mimetype: media.content.mimetype || 'audio/ogg' } :
      { document: media.buffer, mimetype: media.content.mimetype || 'application/octet-stream', fileName: media.content.fileName || 'status-media' };
    await ctx.sock.sendMessage(ownJid, payload);
    return brandedReply('STATUS COPY SAVED', ['The status media you shared was copied to the paired account chat.']);
  }),
  ocr: command('ocr', '.ocr (reply to an image)', '.ocr', async ctx => {
    const media = await getBuffer(ctx);
    if (!media) return usageGuide('ocr', '.ocr (reply to an image)', '.ocr');
    if (media.blocked) return brandedReply('OCR BLOCKED', ['View-once media is not processed.']);
    if (media.type !== 'imageMessage') return brandedReply('IMAGE REQUIRED', ['Reply to a normal image.']);
    const inPath = path.join(TMP, `ocr-${Date.now()}.png`);
    try {
      fs.writeFileSync(inPath, media.buffer);
      const text = await runBinary(process.env.TESSERACT_PATH || 'tesseract', [inPath, 'stdout'], 45000);
      return brandedReply('OCR RESULT', [text.slice(0, 3500) || 'No readable text found.']);
    } catch (_) { return toolUnavailable('OCR NOT AVAILABLE', 'tesseract'); }
    finally { try { fs.unlinkSync(inPath); } catch (_) {} }
  }),
  readqr: command('readqr', '.readqr (reply to an image containing a QR code)', '.readqr', async ctx => {
    const media = await getBuffer(ctx);
    if (!media) return usageGuide('readqr', '.readqr (reply to an image)', '.readqr');
    if (media.blocked) return brandedReply('QR SCAN BLOCKED', ['View-once media is not processed.']);
    if (media.type !== 'imageMessage') return brandedReply('IMAGE REQUIRED', ['Reply to a normal image.']);
    const inPath = path.join(TMP, `qr-${Date.now()}.png`);
    try {
      fs.writeFileSync(inPath, media.buffer);
      const text = await runBinary(process.env.ZBARIMG_PATH || 'zbarimg', ['--quiet', '--raw', inPath], 30000);
      return brandedReply('QR CONTENT', [text.slice(0, 1500)]);
    } catch (_) { return toolUnavailable('QR READER NOT AVAILABLE', 'zbarimg'); }
    finally { try { fs.unlinkSync(inPath); } catch (_) {} }
  }),
  transcribe: command('transcribe', '.transcribe (reply to audio)', '.transcribe', async ctx => {
    const media = await getBuffer(ctx);
    if (!media) return usageGuide('transcribe', '.transcribe (reply to audio or voice note)', '.transcribe');
    if (media.blocked) return brandedReply('TRANSCRIPTION BLOCKED', ['View-once media is not processed.']);
    if (media.type !== 'audioMessage' && media.type !== 'videoMessage') return brandedReply('AUDIO REQUIRED', ['Reply to a voice note, audio clip or video.']);
    const inPath = path.join(TMP, `audio-${Date.now()}.bin`);
    try {
      fs.writeFileSync(inPath, media.buffer);
      const text = await runBinary(process.env.WHISPER_CLI_PATH || 'whisper', [inPath, '--model', process.env.WHISPER_MODEL || 'base', '--output_format', 'txt', '--output_dir', TMP], 180000);
      const outPath = inPath.replace(/\.bin$/, '.txt');
      const transcript = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : text;
      return brandedReply('TRANSCRIPTION', [transcript.slice(0, 3500) || 'No speech detected.']);
    } catch (_) { return toolUnavailable('TRANSCRIPTION NOT AVAILABLE', 'whisper'); }
    finally {
      try { fs.unlinkSync(inPath); } catch (_) {}
      try { fs.unlinkSync(inPath.replace(/\.bin$/, '.txt')); } catch (_) {}
    }
  }),
  caption: command('caption', '.caption <image description request> (reply to an image)', '.caption describe this image', async ctx => {
    const prompt = safeText(ctx) || 'Write a concise, accessible caption for this image.';
    const media = await getBuffer(ctx);
    if (!media) return usageGuide('caption', '.caption [instruction] (reply to an image)', '.caption describe this image');
    if (media.blocked) return brandedReply('CAPTION BLOCKED', ['View-once media is not processed.']);
    if (media.type !== 'imageMessage') return brandedReply('IMAGE REQUIRED', ['Reply to a normal image.']);
    try {
      const answer = await askGemini(`${prompt}\n\nImage metadata: ${JSON.stringify({ mimetype: media.content.mimetype, width: media.content.width, height: media.content.height })}. Do not claim to see image pixels; write a neutral caption template based only on metadata.`, PRESETS.chat);
      return brandedReply('IMAGE CAPTION', [answer]);
    } catch (_) { return brandedReply('AI UNAVAILABLE', ['Image captioning needs a configured vision-capable model.']); }
  })
};

module.exports = commands;
