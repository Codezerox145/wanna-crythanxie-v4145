<!--
  WANNA-CRY THANXIEE
  Project documentation · THANXIEE DEV
-->

<div align="center">

# 𖤍 WANNA-CRY THANXIEE

### WHATSAPP AUTOMATION • DEVICE PAIRING • CONTROL DASHBOARD

**A modular WhatsApp automation platform built with Node.js, Baileys and Next.js.**

<br/>

[![Open Dashboard](https://img.shields.io/badge/LAUNCH-DASHBOARD-7C3AED?style=for-the-badge&logo=vercel&logoColor=white)](https://wanna-crythanxie-v4145-loch.vercel.app/login)
[![Source Code](https://img.shields.io/badge/SOURCE-GITHUB-181717?style=for-the-badge&logo=github)](https://github.com/Codezerox145/wanna-crythanxie-v4145)
[![WhatsApp Channel](https://img.shields.io/badge/FOLLOW-WHATSAPP-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://whatsapp.com/channel/0029VbE9KJvJkK73C7RNvP2z)

[Dashboard](https://wanna-crythanxie-v4145-loch.vercel.app/login) · [Deployment Guide](DEPLOYMENT-ANYWHERE.md) · [English Documentation](THANXIEEDEV/en/README.md) · [Report an Issue](https://github.com/Codezerox145/wanna-crythanxie-v4145/issues)

<br/>

> **AUTOMATE SMARTER. STAY IN CONTROL.**

</div>

---

## 𖤍 / PROJECT OVERVIEW

WANNA-CRY THANXIEE is a WhatsApp automation project built around a Baileys-powered API/worker and a separate web dashboard.

The repository brings together:

- **WhatsApp connectivity** — device pairing and Baileys session handling.
- **Command system** — shared command modules and reusable bot libraries.
- **Web dashboard** — a Next.js interface for platform and session workflows.
- **Account safety controls** — outbound pacing, duplicate suppression, queue limits and pause controls.
- **Operational API** — health and runtime endpoints for service monitoring.

This project uses an unofficial WhatsApp Web integration. It is not affiliated with or endorsed by WhatsApp or Meta.

## 𖤍 / TECH STACK

<div align="center">

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-14-000000?style=flat-square&logo=nextdotjs)
![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![Baileys](https://img.shields.io/badge/Baileys-WhatsApp_Web-25D366?style=flat-square&logo=whatsapp&logoColor=white)
![Express](https://img.shields.io/badge/Express-API-555555?style=flat-square&logo=express)
![Render](https://img.shields.io/badge/API-Render-46E3B7?style=flat-square&logo=render&logoColor=black)
![Vercel](https://img.shields.io/badge/Dashboard-Vercel-000000?style=flat-square&logo=vercel)

</div>

| Layer | Technology | Project path |
|---|---|---|
| WhatsApp connection | Baileys | `bot/`, `server/` |
| API and authentication | Node.js + Express | `server/index.js` |
| Dashboard | Next.js + React | `dashboard-clean/` |
| Commands | JavaScript modules | `commands/` |
| Shared bot logic | JavaScript libraries | `lib/` |
| Runtime data | Local data directory / configured storage | `PLATFORM_DATA_DIR` |

## 𖤍 / CORE MODULES

| Module | What it does |
|---|---|
| Device pairing | Starts the WhatsApp linked-device flow through the dashboard/API. |
| Session manager | Handles session records and Baileys authentication state. |
| Command engine | Loads and routes bot commands through shared modules. |
| Account Safety Centre | Provides account-scoped sending safeguards and pause controls. |
| Health endpoint | Exposes API health at `/health`. |
| Dashboard | Provides the web interface for supported platform workflows. |

### Account safety commands

The current documentation includes these account-safety commands:

| Command | Purpose |
|---|---|
| `.antiban` | View active outbound safeguards. |
| `.accounthealth` | View message, block, failure and pause counters. |
| `.sendlimits` | View configured sending limits. |
| `.ratelimit 4 10` | Configure the supported pacing and rolling message cap. |
| `.spamguard` | View duplicate and spam-prevention status. |
| `.safetypause` / `.safetyresume` | Pause or resume outbound automation for the account. |
| `.safetylogs` | View recent safety events. |
| `.sessioncheck` | View the current session's safety state. |

> Safety controls reduce accidental bursts and duplicate sends. They do **not** guarantee immunity from WhatsApp restrictions. Do not use the bot for unsolicited bulk messaging.

## 𖤍 / PROJECT ARCHITECTURE

```text
WANNA-CRY-THANXIEE
│
├── bot/                  WhatsApp worker
├── commands/             Command modules
├── lib/                  Shared bot libraries
├── server/               API, authentication and safety
├── dashboard-clean/      Next.js dashboard
├── THANXIEEDEV/          Documentation and project assets
├── platform_data/        Runtime data (never commit)
│
├── package.json
├── render.yaml
└── DEPLOYMENT-ANYWHERE.md
```

## 𖤍 / RUN LOCALLY

### Requirements

- Node.js **20 or 22**
- npm
- A WhatsApp account for device pairing
- A persistent data directory for sessions you need to retain

### 1. Clone the repository

```bash
git clone https://github.com/Codezerox145/wanna-crythanxie-v4145.git
cd wanna-crythanxie-v4145
```

### 2. Install API dependencies

```bash
npm install
```

### 3. Configure environment

Create a local `.env` file and configure the required API values. At minimum, provide a strong private `JWT_SECRET`, the dashboard origin, owner email configuration and a suitable `PLATFORM_DATA_DIR`.

See [DEPLOYMENT-ANYWHERE.md](DEPLOYMENT-ANYWHERE.md) for the environment-variable reference. **Never commit your `.env` file or credentials.**

### 4. Start the API

```bash
npm run api
```

The API listens on the host-provided `PORT` and exposes:

```text
GET /health
```

### 5. Start the dashboard

Open a second terminal:

```bash
cd dashboard-clean
npm install
```

Set `NEXT_PUBLIC_API_BASE` to your API's HTTPS origin, then run:

```bash
npm run dev
```

## 𖤍 / DEPLOYMENT

The project is split into two independently deployed services:

| Service | Platform | Configuration |
|---|---|---|
| WhatsApp API / worker | Render | Repository root · `npm install` · `npm run api` |
| Web dashboard | Vercel | Root directory `dashboard-clean` · `npm run build` |

**Live project links**

- Dashboard: [wanna-crythanxie-v4145-loch.vercel.app](https://wanna-crythanxie-v4145-loch.vercel.app/login)
- API health: [wanna-crythanxie-v4145.onrender.com/health](https://wanna-crythanxie-v4145.onrender.com/health)
- Repository: [Codezerox145/wanna-crythanxie-v4145](https://github.com/Codezerox145/wanna-crythanxie-v4145)

For deployment steps and environment configuration, read **[DEPLOYMENT-ANYWHERE.md](DEPLOYMENT-ANYWHERE.md)**.

### Important: session storage

The active Render service is on the **Free plan**, which uses an ephemeral filesystem. WhatsApp credentials and local runtime data may be lost after a restart or redeploy.

For durable sessions, configure a persistent volume or an external durable data store and point `PLATFORM_DATA_DIR` to it. Do not assume sessions are persistent until a restart-survival test has passed.

## 𖤍 / TESTS & QUALITY CHECKS

Run the repository's configured checks before deploying changes:

```bash
npm test
```

The test script includes syntax checks and the command, safety and API integration test suites.

After deployment, verify:

1. The API health endpoint returns a healthy response.
2. The dashboard can reach the configured API origin.
3. A test device can complete the WhatsApp pairing flow.
4. A test message is received and handled correctly.
5. Session restoration works after restart **when persistent storage is configured**.

## 𖤍 / SECURITY & RESPONSIBLE USE

- Keep `JWT_SECRET`, API keys and provider credentials private.
- Never commit `.env`, WhatsApp auth folders or session credential files.
- Do not share pairing codes or screenshots containing account credentials.
- Keep each user's session data isolated.
- Use rate limits and pause controls responsibly.
- Respect WhatsApp rules and the privacy of people you communicate with.

Baileys is an unofficial WhatsApp Web client. Availability, pairing behaviour and account restrictions are controlled by WhatsApp and may change.

## 𖤍 / CONTRIBUTING

Contributions, bug reports and practical improvements are welcome.

1. Fork the repository.
2. Create a focused feature branch.
3. Test your changes locally.
4. Open a pull request with a clear summary and test notes.

Please avoid submitting secrets, real user session data or private phone numbers.

## 𖤍 / COMMUNITY & PROJECT LINKS

<div align="center">

[![GitHub](https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github)](https://github.com/Codezerox145/wanna-crythanxie-v4145)
[![WhatsApp](https://img.shields.io/badge/WhatsApp-Official_Channel-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://whatsapp.com/channel/0029VbE9KJvJkK73C7RNvP2z)
[![Dashboard](https://img.shields.io/badge/Dashboard-Launch-7C3AED?style=for-the-badge&logo=vercel&logoColor=white)](https://wanna-crythanxie-v4145-loch.vercel.app/login)

<br/>

**POWERED BY THANXIEE DEV**

*Built with focus. Maintained with purpose.*

</div>
