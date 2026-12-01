<!--
  WANNA-CRY THANXIEE
  README · THANXIEE DEV
-->

<div align="center">

# 𖤍 WANNA-CRY THANXIEE

### LINUX TERMINAL EDITION · WHATSAPP AUTOMATION

```bash
┌──[ THANXIEE@system ]─[ ~/wanna-crythanxie ]
└─$ ./boot-wanna-cry.sh
[ OK ] Core modules       loaded
[ OK ] Pairing interface  ready
[ OK ] Command engine    initialized
[ OK ] Dashboard         connected
└─$ _
```

**A modular WhatsApp automation platform powered by Node.js, Baileys and Next.js.**

[![Launch Dashboard](https://img.shields.io/badge/OPEN-DASHBOARD-00C853?style=for-the-badge&logo=vercel&logoColor=white)](https://wanna-crythanxie-v4145-loch.vercel.app/login)
[![GitHub](https://img.shields.io/badge/SOURCE-CODE-171717?style=for-the-badge&logo=github)](https://github.com/Codezerox145/wanna-crythanxie-v4145)
[![WhatsApp Channel](https://img.shields.io/badge/WHATSAPP-CHANNEL-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://whatsapp.com/channel/0029VbE9KJvJkK73C7RNvP2z)

[Dashboard](https://wanna-crythanxie-v4145-loch.vercel.app/login) · [Deployment Guide](DEPLOYMENT-ANYWHERE.md) · [English Docs](THANXIEEDEV/en/README.md) · [Report a Bug](https://github.com/Codezerox145/wanna-crythanxie-v4145/issues)

**AUTOMATE SMARTER. STAY IN CONTROL.**

</div>

---

## `01` / SYSTEM OVERVIEW

WANNA-CRY THANXIEE is a WhatsApp automation project built around a Baileys-powered API/worker and a separate web dashboard.

| COMPONENT | DESCRIPTION |
|:--|:--|
| WhatsApp connectivity | Linked-device pairing and session handling |
| Command engine | Modular commands and shared bot libraries |
| Web dashboard | Next.js interface for supported pairing and session workflows |
| Account safety | Outbound pacing, duplicate suppression, queue limits and pause controls |
| Runtime API | Health and service endpoints |

> **NOTICE** — This project uses an unofficial WhatsApp Web integration. It is not affiliated with, endorsed by, or sponsored by WhatsApp or Meta.

## `02` / FEATURE MATRIX

| MODULE | CAPABILITY |
|:--|:--|
| DEVICE PAIRING | Start the linked-device flow through the dashboard/API |
| SESSION MANAGER | Handle session records and Baileys authentication state |
| COMMAND SYSTEM | Route supported commands through reusable modules |
| ACCOUNT SAFETY CENTRE | Apply account-scoped sending safeguards and pause controls |
| ANTI-LINK GUARD | Per-group URL detection with warn, delete, kick, mute, delete+warn or delete+kick actions |\n| MEDIA UTILITIES | Shared-media copy, private save, OCR, QR reading and local speech transcription |
| DASHBOARD | Access supported platform and session workflows |
| BRANDED WELCOME CARDS | Send group join welcomes with the configured bot image when welcome is enabled |
| HEALTH MONITOR | Check API availability through `/health` |

### VIP ACCESS

VIP is an access-controlled feature area for eligible users. The README highlights the VIP experience without publishing private keys or restricted command details.

- VIP access and unlock-key workflow
- Exclusive VIP command categories
- Premium bot utilities available to authorized users
- VIP access is separate from ordinary public commands

> VIP availability depends on the features enabled in the deployed bot. Never share private unlock keys.

## `03` / ACCOUNT SAFETY

The current documented account-safety commands are:

| COMMAND | PURPOSE |
|:--|:--|
| `.antiban` | View active outbound safeguards |
| `.accounthealth` | View message, block, failure and pause counters |
| `.sendlimits` | View configured sending limits |
| `.ratelimit 4 10` | Configure supported pacing and rolling message cap |
| `.spamguard` | View duplicate and spam-prevention status |
| `.safetypause` / `.safetyresume` | Pause or resume outbound automation |
| `.safetylogs` | View recent safety events |
| `.sessioncheck` | View the current session's safety state |
| `.antilink on delete` | Remove link messages without posting a warning (bot must be a group admin) |
| `.antilink status` | Check the anti-link state and configured action |

The media tools only process content the user has shared with the bot. They do not bypass view-once, status privacy, or screenshot protections. `.savestatus` and `.statusdownload` require the user to share/forward the status into the bot chat first. OCR requires `tesseract`, QR reading requires `zbarimg`, and transcription requires a local `whisper` CLI.\n\nSafety controls reduce accidental bursts and duplicate sends. They do **not** guarantee immunity from WhatsApp restrictions. Do not use the bot for unsolicited bulk messaging.

Public menus are compact for mobile screens. `.allmenu` and category menus split long command lists into sections of ten. Owner-only VIP and Shadow Enforcement commands stay out of public menu listings.

## `04` / TECHNOLOGY

<div align="center">

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-14-000000?style=flat-square&logo=nextdotjs)
![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![Baileys](https://img.shields.io/badge/Baileys-WhatsApp_Web-25D366?style=flat-square&logo=whatsapp&logoColor=white)
![Express](https://img.shields.io/badge/Express-API-555555?style=flat-square&logo=express)
![Render](https://img.shields.io/badge/API-Render-46E3B7?style=flat-square&logo=render&logoColor=black)
![Vercel](https://img.shields.io/badge/Dashboard-Vercel-000000?style=flat-square&logo=vercel)

</div>

| LAYER | TECHNOLOGY | PROJECT PATH |
|:--|:--|:--|
| WhatsApp connection | Baileys | `bot/`, `server/` |
| API and authentication | Node.js + Express | `server/index.js` |
| Dashboard | Next.js + React | `dashboard-clean/` |
| Commands | JavaScript modules | `commands/` |
| Shared bot logic | JavaScript libraries | `lib/` |
| Runtime data | Configured storage | `PLATFORM_DATA_DIR` |

## `05` / PROJECT STRUCTURE

```text
WANNA-CRY-THANXIEE/
├── bot/                  WhatsApp worker
├── commands/             Command modules
├── lib/                  Shared bot libraries
├── server/               API, authentication and safety
├── dashboard-clean/      Next.js dashboard
├── THANXIEEDEV/          Documentation and assets
├── platform_data/        Runtime data (never commit)
├── package.json
├── render.yaml
└── DEPLOYMENT-ANYWHERE.md
```

## `06` / QUICK START

### Requirements
- Node.js **20 or 22**
- npm
- A WhatsApp account for device pairing
- Persistent storage for sessions that must survive restarts

### Clone and install

```bash
git clone https://github.com/Codezerox145/wanna-crythanxie-v4145.git
cd wanna-crythanxie-v4145
npm install
```

### Configure environment

Create a local `.env` file. Configure a strong private `JWT_SECRET`, dashboard origin, owner email settings and a suitable `PLATFORM_DATA_DIR`.

See [DEPLOYMENT-ANYWHERE.md](DEPLOYMENT-ANYWHERE.md) for the environment-variable reference. **Never commit your `.env` file, credentials or WhatsApp session data.**

### Start the API

```bash
npm run api
```

The API listens on the host-provided `PORT`. Health check:

```text
GET /health
```

### Start the dashboard

Open a second terminal:

```bash
cd dashboard-clean
npm install
```

Set `NEXT_PUBLIC_API_BASE` to the API's HTTPS origin, then run:

```bash
npm run dev
```

## `07` / DEPLOYMENT

| SERVICE | PLATFORM | CONFIGURATION |
|:--|:--|:--|
| WhatsApp API / worker | Render | Repository root · `npm install` · `npm run api` |
| Web dashboard | Vercel | Root directory `dashboard-clean` · `npm run build` |

**LIVE PROJECT**

- Dashboard: [Open WANNA-CRY Dashboard](https://wanna-crythanxie-v4145-loch.vercel.app/login)
- API health: [Check API status](https://wanna-cry-thanxie-v4145.onrender.com/health)
- Source: [GitHub repository](https://github.com/Codezerox145/wanna-crythanxie-v4145)

### Session storage warning

The active Render service is on the **Free plan**, which uses an ephemeral filesystem. WhatsApp credentials and local runtime data may be lost after a restart or redeploy.

For durable sessions, configure persistent storage or an external durable data store and point `PLATFORM_DATA_DIR` to it. Do not assume sessions are persistent until a restart-survival test has passed.

## `08` / TEST & VERIFY

Run the repository's configured checks before deploying:

```bash
npm test
```

After deployment, verify:
1. The API health endpoint returns a healthy response.
2. The dashboard reaches the configured API origin.
3. A test device completes WhatsApp pairing.
4. A test message is received and handled correctly.
5. Session restoration works after restart when persistent storage is configured.

## `09` / SECURITY

- Keep `JWT_SECRET`, API keys and provider credentials private.
- Never commit `.env`, WhatsApp auth folders or session credentials.
- Do not share pairing codes or screenshots containing account credentials.
- Keep each user's session data isolated.
- Use rate limits and pause controls responsibly.
- Respect WhatsApp rules and the privacy of people you communicate with.

Baileys is an unofficial WhatsApp Web client. Pairing behaviour, availability and account restrictions are controlled by WhatsApp and may change.

## `10` / CONTRIBUTING

Contributions, bug reports and practical improvements are welcome.

1. Fork the repository.
2. Create a focused feature branch.
3. Test changes locally.
4. Open a pull request with a clear summary and test notes.

Please do not submit secrets, real user session data or private phone numbers.

---

<div align="center">

[![GitHub](https://img.shields.io/badge/GITHUB-REPOSITORY-171717?style=for-the-badge&logo=github)](https://github.com/Codezerox145/wanna-crythanxie-v4145)
[![WhatsApp](https://img.shields.io/badge/WHATSAPP-OFFICIAL_CHANNEL-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://whatsapp.com/channel/0029VbE9KJvJkK73C7RNvP2z)
[![Dashboard](https://img.shields.io/badge/DASHBOARD-LAUNCH-00C853?style=for-the-badge&logo=vercel&logoColor=white)](https://wanna-crythanxie-v4145-loch.vercel.app/login)

### POWERED BY THANXIEE DEV

*Built with focus. Maintained with purpose.*

</div>
