process.env.OWNER_NUMBERS = '263780706629';
const assert = require('node:assert/strict');
const db = require('../lib/db');
const anti = require('../commands/antiSuite');
const filters = require('../lib/filters');
const media = require('../commands/mediaStatusSuite');
const group = 'anti-combined-test@g.us';
const owner = '263780706629@s.whatsapp.net';
const ctx = action => ({ isGroup:true, isOwner:true, isBotAdmin:true, sender:owner, chatJid:group, participants:[{id:owner,admin:'superadmin'}], args:['on',action] });
(async () => {
  try {
    for (const action of ['delete','warn','kick','mute','delete+warn','delete+kick']) {
      await anti.antilink.run(ctx(action));
      assert.equal(db.get('groups', group + ':antilink:action', ''), action);
    }
    const sender = '263711111111@s.whatsapp.net';
    const msg = { key:{id:'combined',remoteJid:group,participant:sender}, message:{conversation:'visit hxxps://example[.]com'} };
    assert.equal(filters.hasLink(msg.message), true);
    db.set('groups', group + ':antilink', true);
    db.set('groups', group + ':antilink:action', 'delete+warn');
    const sent = [];
    await filters.enforce({ async sendMessage(jid,payload){sent.push(payload);}, async groupParticipantsUpdate(){} }, group, msg, sender, 'antilink: link posted');
    assert.equal(sent.length, 2, 'delete+warn must delete and send a warning');
    assert.ok(sent[0].delete);
    assert.match(sent[1].text, /FILTER TRIGGERED/);

    const blocked = await media.vv.run({ quotedMsgFull:{message:{viewOnceMessageV2:{message:{imageMessage:{}}}}}, args:[] });
    assert.match(String(blocked), /VIEW-ONCE PROTECTED/);
    const missing = await media.ocr.run({ quotedMsgFull:null, args:[] });
    assert.match(String(missing), /Usage/);
    console.log('Anti-link and media privacy tests passed.');
  } finally {
    db.del('groups', group + ':antilink');
    db.del('groups', group + ':antilink:action');
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
