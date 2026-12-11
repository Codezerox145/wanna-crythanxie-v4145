// WANNA-CRY THANXIEE v20.2.3 — live-registry, paginated command directory.
// Public menus never disclose VIP, Shadow Enforcement, or Group Protection tools.
const { isPrimaryOwner } = require('./permissions');

const MENU_SECTIONS = [
  {
    id: '1', key: 'group', title: 'GROUP MANAGEMENT', cmd: '.groupmenu', icon: '👥',
    pages: [
      ['add', 'del', 'kick', 'promote', 'unpromote', 'demote', 'groupaudit', 'groupmembers', 'admins', 'tagadmins'],
      ['tagall', 'hidetag', 'grouplink', 'setname', 'gcstatus', 'leavegc', 'acceptall', 'rejectall', 'listrequest', 'members']
    ]
  },
  {
    id: '2', key: 'mute', title: 'MUTE MANAGEMENT', cmd: '.mutemenu', icon: '🔇',
    pages: [
      ['mute', 'unmute', 'unmuteuser', 'setmute', 'antilink', 'antiaction', 'antipreset', 'antireset', 'warn', 'setwarnlimit']
    ]
  },
  {
    id: '3', key: 'security', title: 'ANTI SECURITY', cmd: '.antisecmenu', icon: '🛡️',
    pages: [
      ['antibot', 'antispam', 'antiflood', 'antiraid', 'anticall', 'antidelete', 'antiforward', 'antimention', 'antitagall', 'antirename'],
      ['anticaps', 'antibadword', 'addbadword', 'delbadword', 'listbadword', 'antitoxic', 'antiarabic', 'antiunicode', 'antiinvisible', 'antimalformed'],
      ['antiphishing', 'antiscam', 'antifake', 'antijoin', 'antiinvite', 'antiprivate', 'anticontact', 'antimedia', 'antidocument', 'antisticker'],
      ['antiviewonce', 'antivoice', 'antilocation', 'antilongtext', 'antipromote', 'antidemote', 'antibug', 'anticrash', 'antimalware', 'antivirtex']
    ]
  },
  { id: '4', key: 'groupsettings', title: 'GROUP SETTINGS', cmd: '.groupset', keys: ['groupset'], icon: '⚒️' },
  { id: '5', key: 'bot', title: 'BOT CONTROL & AUTOMATION', cmd: '.botmenu', keys: ['botctl', 'automation'], icon: '⚙️' },
  { id: '6', key: 'ai', title: 'AI INTELLIGENCE', cmd: '.aimenu', keys: ['ai'], icon: '🧠' },
  { id: '7', key: 'download', title: 'DOWNLOAD CENTRE', cmd: '.downloadmenu', keys: ['download'], icon: '📥' },
  { id: '8', key: 'media', title: 'MEDIA & STICKER TOOLS', cmd: '.mediamenu', keys: ['sticker'], icon: '🎬' },
  { id: '9', key: 'utility', title: 'UTILITIES & TOOLS', cmd: '.toolsmenu', keys: ['tools'], icon: '🧰' },
  { id: '10', key: 'community', title: 'COMMUNITY & ENTERTAINMENT', cmd: '.communitymenu', keys: ['profile', 'fun', 'economy'], icon: '🎮' },
  { id: '11', key: 'channel', title: 'CHANNEL & NEWS', cmd: '.channelmenu', keys: [], prefixes: ['channel'], icon: '📡' },
  { id: '12', key: 'diag', title: 'DIAGNOSTICS & MAINTENANCE', cmd: '.diagmenu', keys: ['bug'], icon: '🔧' }
];

const VERSION = 'v20.2.3';
const HEADER = \`〔 WANNA-CRY THANXIEE · \${VERSION} 〕\`;
const FRAME_TOP = '┆𖤍╭───────𖤍';
const FRAME_BOTTOM = '┆𖤍╰────────𖤍';
const MENU_EXCLUDED_COMMANDS = new Set([
  'takeback', 'ownerlock', 'lockdown', 'antiimpersonate'
]);
const line = (label, value) => \`┃𖤍│➣ \${label}: \${value}\`;

function publicCommands(commandMap = {}) {
  // List every registered runnable command except VIP and explicitly protected tools.
  // Shadow Enforcement commands are included; Group Protection stays restricted.
  return Object.entries(commandMap).filter(([name, def]) =>
    !MENU_EXCLUDED_COMMANDS.has(String(name).toLowerCase()) &&
    def && !def.hidden && def.category !== 'vip' &&
    typeof def.run === 'function'
  ).map(([name]) => name).sort();
}
function commandCount(commandMap) { return publicCommands(commandMap).length; }
function getMode() {
  try { return String(require('./db').get('settings', 'mode', 'public')).toUpperCase(); }
  catch (_) { return 'PUBLIC'; }
}
function menuHeader(ctx = {}, commandMap = {}, opts = {}) {
  const now = new Date();
  const sender = String(ctx.sender || '').split('@')[0].split(':')[0] || 'user';
  const seconds = Math.floor(process.uptime());
  const uptime = \`\${Math.floor(seconds / 3600)}h \${Math.floor((seconds % 3600) / 60)}m\`;
  const date = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(now);
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(now);
  return [
    HEADER, FRAME_TOP,
    line('Owner', process.env.OWNER_NICKNAME || 'THANXIEE DEV'),
    line('Contact', process.env.OWNER_NUMBERS || '+263780706629'),
    line('Bot', process.env.BOT_DISPLAY_NAME || process.env.BOT_NAME || 'WANNA-CRY THANXIEE'),
    line('Version', VERSION), line('Status', ctx.sock?.user ? 'Online' : 'Ready'),
    line('Prefix', \`[ \${process.env.BOT_PREFIX || '.'} ]\`), line('Mode', getMode()),
    line('Uptime', uptime), line('User', '@' + sender), line('Date', date), line('Time', time),
    line('Cmds', \`\${commandCount(commandMap)} public\`),
    ...(opts.vip ? [line('VIP Console', 'OWNER ACCESS 🔒')] : []), FRAME_BOTTOM
  ];
}
function menuCard(title, caption, body = []) {
  const sections = Array.isArray(body) ? body : [body];
  const searchable = [String(caption || ''), ...sections.map(String)].join('\\n');
  return {
    menuCard: true, title, caption, body: sections,
    includes(value) { return searchable.includes(String(value)); },
    indexOf(value) { return searchable.indexOf(String(value)); },
    toString() { return searchable; }
  };
}
function mainMenu(ctx = {}, commandMap = {}) {
  const ownerPrivate = !ctx.isGroup && isPrimaryOwner(ctx.sender);
  const sender = String(ctx.sender || '').split('@')[0].split(':')[0] || 'user';
  const now = new Date();
  const date = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' }).format(now);
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(now);
  const seconds = Math.floor(process.uptime());
  const uptime = \`\${Math.floor(seconds / 3600)}h \${Math.floor((seconds % 3600) / 60)}m\`;
  const prefix = process.env.BOT_PREFIX || '.';
  const dashboard = process.env.DASHBOARD_URL || 'https://wanna-crythanxie-v4145-loch.vercel.app';
  const caption = [
    HEADER, '〔 MAIN MENU 〕', FRAME_TOP,
    line('Welcome', '@' + sender), line('Owner', process.env.OWNER_NICKNAME || 'THANXIEE DEV'),
    line('User', '@' + sender), line('Date', date), line('Time', time),
    line('Mode', getMode()), line('Uptime', uptime), line('Runtime', process.version),
    line('Cmds', String(commandCount(commandMap))), FRAME_BOTTOM,
    '〔 QUICK ACCESS 〕', FRAME_TOP,
    \`┃𖤍│➣ \${prefix}menu\`, \`┃𖤍│➣ \${prefix}allmenu\`,
    \`┃𖤍│➣ \${prefix}help\`, \`┃𖤍│➣ \${prefix}ping\`,
    \`┃𖤍│➣ \${prefix}alive\`, \`┃𖤍│➣ \${prefix}owner\`,
    ...(ownerPrivate ? [\`┃𖤍│➣ \${prefix}vipmenu\`] : []),
    FRAME_BOTTOM, '┃𖤍│ Powered by THANXIEE DEV', '┃𖤍│ ' + dashboard
  ].join('\\n');
  return menuCard('MAIN MENU', caption);
}
function minMenu(ctx = {}, commandMap = {}) { return mainMenu(ctx, commandMap); }
function categoryByNumberOrKey(input) {
  const value = String(input).trim().toLowerCase().replace(/^\\./, '');
  return MENU_SECTIONS.find(c => c.id === value || c.key === value || c.cmd.slice(1) === value);
}
function categoryPages(category, commandMap = {}) {
  const available = new Set(publicCommands(commandMap));
  if (category.pages) return category.pages.map(page => page.filter(name => available.has(name))).filter(page => page.length);
  const names = publicCommands(commandMap).filter(name => matchesCategory(name, commandMap[name], category));
  const pages = [];
  for (let offset = 0; offset < names.length; offset += 10) pages.push(names.slice(offset, offset + 10));
  return pages;
}
function matchesCategory(name, def, category) {
  if (category.pages) return category.pages.some(page => page.includes(name));
  if (category.prefixes?.some(prefix => name.toLowerCase().startsWith(prefix))) return true;
  return (category.keys || []).includes(def?.category);
}
function renderCategory(category, commandMap = {}, ctx = {}) {
  if (!category) return mainMenu(ctx, commandMap);
  const pages = categoryPages(category, commandMap);
  const total = pages.reduce((n, page) => n + page.length, 0);
  const first = pages[0] || [];
  const caption = [
    \`𖤍〔 \${category.icon || '📂'} \${category.title} I 〕\`, FRAME_TOP,
    ...first.map((name, i) => \`┃𖤍│ \${String(i + 1).padStart(2, '0')}. .\${name}\`),
    FRAME_BOTTOM, \`┃𖤍│Commands: \${first.length} / \${total}\`,
    '┃𖤍│Use .help <command> for usage.', '┃𖤍│Powered by THANXIEE DEV'
  ].join('\\n');
  const body = pages.slice(1).map((page, index) => [
    \`〔 \${category.title} \${romanNumeral(index + 2)} 〕\`, FRAME_TOP,
    ...page.map((name, i) => \`┃𖤍│ \${String((index + 1) * 10 + i + 1).padStart(2, '0')}. .\${name}\`),
    FRAME_BOTTOM, \`┃𖤍│Commands: \${page.length} / \${total}\`
  ].join('\\n'));
  return menuCard(category.title, caption, body);
}
function romanNumeral(value) {
  const numerals = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let number = value, result = '';
  for (const [amount, symbol] of numerals) while (number >= amount) { result += symbol; number -= amount; }
  return result;
}
function renderAllMenu(commandMap = {}, ctx = {}) {
  const ownerPrivate = !ctx.isGroup && isPrimaryOwner(ctx.sender);
  const names = publicCommands(commandMap);
  const printed = new Set();
  const body = [];
  let sectionNumber = 0;

  for (const category of MENU_SECTIONS) {
    const pages = categoryPages(category, commandMap).map(page => page.filter(name => !printed.has(name)));
    const categoryTotal = pages.reduce((count, page) => count + page.length, 0);
    for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
      const page = pages[pageIndex];
      if (!page.length) continue;
      page.forEach(name => printed.add(name));
      sectionNumber += 1;
      const suffix = pages.length > 1 ? \` \${romanNumeral(pageIndex + 1)}\` : '';
      body.push([
        \`〔 \${category.icon || '📂'} \${String(sectionNumber).padStart(2, '0')} · \${category.title}\${suffix} 〕\`,
        FRAME_TOP, ...page.map(name => \`┃𖤍│➣ .\${name}\`), FRAME_BOTTOM,
        \`┃𖤍│Commands: \${page.length} / \${page.length} in this section\`
      ].join('\\n'));
    }
  }

  const remaining = names.filter(name => !printed.has(name));
  for (let offset = 0; offset < remaining.length; offset += 10) {
    const page = remaining.slice(offset, offset + 10);
    sectionNumber += 1;
    body.push([
      \`〔 🧰 \${String(sectionNumber).padStart(2, '0')} · OTHER PUBLIC COMMANDS\${offset ? ' ' + romanNumeral(Math.floor(offset / 10) + 1) : ''} 〕\`,
      FRAME_TOP, ...page.map(name => \`┃𖤍│➣ .\${name}\`), FRAME_BOTTOM,
      \`┃𖤍│Commands: \${page.length}\`
    ].join('\\n'));
  }

  body.push([
    '〔 QUICK ACCESS 〕', FRAME_TOP,
    '┃𖤍│➣ .menu — Main menu', '┃𖤍│➣ .allmenu — Full command directory',
    '┃𖤍│➣ .help <command> — Command instructions',
    '┃𖤍│➣ .pair — Pairing website', FRAME_BOTTOM
  ].join('\\n'));
  if (ownerPrivate) body.push([
    '〔 OWNER CONSOLE 🔒 〕', FRAME_TOP, '┃𖤍│➣ .vipmenu',
    '┃𖤍│➣ Verified owner identity and passlock required', FRAME_BOTTOM
  ]);

  const caption = [
    '𖤍━━━━━━━━━━━━━━━━━━━━𖤍', 'WANNA-CRY THANXIEE · COMPLETE DIRECTORY',
    ...menuHeader(ctx, commandMap, { vip: ownerPrivate }),
    \`┃𖤍│Public commands: \${names.length}\`,
    \`┃𖤍│Sections: \${sectionNumber}\`,
    '┃𖤍│Commands are read from the active command registry.',
    '┃𖤍│Powered by THANXIEE DEV'
  ].join('\\n');
  return menuCard('ALL COMMANDS', caption, body);
}
module.exports = { VERSION, CATEGORIES: MENU_SECTIONS, MENU_SECTIONS, mainMenu, minMenu, categoryByNumberOrKey, renderCategory, renderAllMenu, publicCommands };
