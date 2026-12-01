process.env.OWNER_NUMBERS = '263780706629';
const assert = require('assert');
const db = require('../lib/db');
const moderation = require('../commands/smartModeration');

const group = 'smart-moderation-test@g.us';
const owner = '263780706629@s.whatsapp.net';
const members = [
  { id: owner, admin: 'superadmin' },
  { id: '263771111111@s.whatsapp.net', admin: null },
  { id: '263772222222@s.whatsapp.net', admin: null },
  { id: '277311111111@s.whatsapp.net', admin: null },
  { id: 'opaque-user@lid', admin: null }
];
const removed = [];
const requestActions = [];
const sock = {
  async groupParticipantsUpdate(jid, ids, action) {
    removed.push(...ids);
    return ids.map(() => ({ status: '200' }));
  },
  async groupRequestParticipantsList() {
    return [
      '263771111111@s.whatsapp.net',
      '263772222222@s.whatsapp.net',
      '277311111111@s.whatsapp.net',
      'unknown@lid'
    ];
  },
  async groupRequestParticipantsUpdate(jid, ids, action) {
    requestActions.push({ ids: [...ids], action });
    return ids.map(() => ({ status: '200' }));
  }
};
function ctx(args = []) {
  return {
    sock, chatJid: group, isGroup: true, sender: owner, botJid: owner,
    isOwner: true, args, participants: members, mentions: [], quotedParticipant: null
  };
}
function output(value) { return typeof value === 'string' ? value : value?.text || ''; }

(async () => {
  try {
    let result = await moderation.kickcountry.run(ctx(['+263']));
    assert(output(result).includes('Matches: 2'), 'country kick preview must match only two ordinary +263 members');
    assert.strictEqual(removed.length, 0, 'preview must not remove anyone');
    result = await moderation.confirmkick.run(ctx());
    assert(output(result).includes('Confirmed: 2'));
    assert.deepStrictEqual(removed.sort(), ['263771111111@s.whatsapp.net', '263772222222@s.whatsapp.net'].sort());

    result = await moderation.accept.run(ctx(['+263']));
    assert(output(result).includes('Matches: 2'), 'accept filter must match only +263 pending requests');
    assert.strictEqual(requestActions.length, 0, 'request preview must not approve anyone');
    result = await moderation.confirmaccept.run(ctx());
    assert(output(result).includes('Confirmed: 2'));
    assert.strictEqual(requestActions[0].action, 'approve');
    assert.deepStrictEqual(requestActions[0].ids.sort(), ['263771111111@s.whatsapp.net', '263772222222@s.whatsapp.net'].sort());

    result = await moderation.reject.run(ctx(['+27']));
    assert(output(result).includes('Matches: 1'));
    result = await moderation.confirmreject.run(ctx());
    assert(output(result).includes('Confirmed: 1'));
    assert.strictEqual(requestActions[1].action, 'reject');
    assert.deepStrictEqual(requestActions[1].ids, ['277311111111@s.whatsapp.net']);

    result = await moderation.confirmkick.run(ctx());
    assert(output(result).includes('NOTHING TO CONFIRM'), 'confirmation must be single-use');
    console.log('Smart moderation tests passed.');
  } finally {
    db.del('groups', group + ':pendingBulkModeration');
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
