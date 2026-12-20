# VORNIX Free Launch Setup

This document covers all free services you can use to launch VORNIX from your local Windows PC, plus a ready-to-use Vercel deployment config and step-by-step setup instructions.

**Important:** Public deployment is postponed per your instruction. Do not push to GitHub or deploy publicly until you change that. Everything here is prepared and ready for when you give the go-ahead.

---

## Recommended platform: Vercel (free Hobby tier)

I chose **Vercel** over Netlify because VORNIX is Next.js 15 App Router, and Vercel builds and maintains Next.js — so all App Router features (Server Actions, middleware, ISR, image optimization) work natively with no adapter needed.

| Feature | Vercel Free | Netlify Free |
|---|---|---|
| Cost | $0 | $0 |
| Commercial use | Personal/non-commercial only | Allowed |
| Bandwidth | 100 GB/month | ~15 GB |
| Build minutes | 6,000/month | 300 credits (shared pool) |
| Next.js App Router | Native | Via OpenNext adapter |
| Custom domains | Unlimited | Unlimited |
| SSL | Automatic/free | Automatic/free |

If you later want commercial use or more bandwidth, Netlify is the alternative — but Vercel is the better fit for this stack today.

---

## Free domain options (no credit card required)

A truly free, lifetime `.com`/`.net`/`.org` domain with no credit card does not exist through mainstream registrars. Here are your realistic free options:

| Option | TLD | Cost | Notes |
|---|---|---|---|
| **Vercel `.vercel.app` subdomain** | `yourname.vercel.app` | Free forever | Easiest — automatic SSL, one click in Vercel |
| **Cloudflare Pages `.pages.dev`** | `yourname.pages.dev` | Free forever | If you deploy to Cloudflare Pages instead |
| **Free TLDs** | `.tk`, `.ml`, `.ga`, `.cf`, `.gq` | Free | Not recommended — often blocked by email providers, short-lived, look untrusted |
| **First-year free** | `.xyz`, `.online`, `.site`, `.club` | Free year 1, ~$10–20/year after | Requires credit card + paid hosting plan bundle |
| **Paid custom domain** | `.com`, `.net`, etc. | ~$10–15/year | Namecheap, Cloudflare Registrar, Porkbun — cheapest reputable option |

**Recommendation:** Start with a free `yourname.vercel.app` subdomain. It's instant, free forever, includes SSL, and you can add a custom domain later when you're ready to buy one.

---

## All free services VORNIX uses

| Service | Purpose | Free tier | What you do |
|---|---|---|---|
| **Vercel** | Website hosting (Next.js) | Hobby, $0 | Sign in, import GitHub repo, add env vars, deploy |
| **Neon** | PostgreSQL database | Free tier (development branch) | Already configured — your `.env.local` has Neon dev credentials |
| **GitHub** | Source code | Free | Already have the repo — push when authorized |
| **Gmail (SMTP)** | Email delivery (OTP, notices, assignment emails) | Free | Already configured with `vornixfunding@gmail.com` |
| **Cloudflare** | DNS + SSL (if custom domain later) | Free | Optional — add when you buy a domain |
| **MetaMask** | Owner wallet for USDC payments | Free software | You create and back it up yourself — never share seed phrase |
| **Public RPC endpoints** | Blockchain reads (Polygon, Base, Arbitrum) | Free | Already configured in code — no signup needed |
| **MetaTrader 5** | Desktop terminal for MT5 monitoring | Free | Already running on your Windows PC |

---

## Vercel environment variables

The obsolete top-level env mapping has been removed from vercel.json. Vercel values belong in **Project Settings → Environment Variables**; do not use legacy @secret references or variable substitutions in vercel.json.

**Do not copy the current local environment into Vercel Production.** The local .env, .env.local, and .env.vercel files point to the Neon **development** branch, and their auth URL is localhost. They are for local development only.

Before enabling a Production deployment, configure and verify a separate production setup:

| Variable | Production requirement |
|---|---|
| DATABASE_URL | TLS connection to the approved production database branch; use the pooled endpoint for app queries. |
| NEXTAUTH_SECRET | Dedicated strong secret for the deployed app. Keep it private. |
| NEXTAUTH_URL | The app's real public HTTPS origin. |
| NEXT_PUBLIC_APP_URL | The same approved public HTTPS origin; needed by public links and branded email URLs. |
| SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_APP_PASSWORD, EMAIL_FROM | A verified sender configuration. Keep the app password private. |
| EMAIL_OTP_SECRET | Optional separate OTP signing secret; if omitted, the app uses NEXTAUTH_SECRET. |
| DIRECT_WALLET_ADDRESS | Approved public receiving address, only if direct-wallet checkout is enabled. |
| CREDENTIAL_ENCRYPTION_KEY | The exact key matching encrypted account credentials. Replacing it with a new random value can make existing credentials unreadable. |
| MONITORING_AGENT_API_KEY | Configure only with a reviewed, authenticated monitoring-agent deployment. A Vercel serverless app does not keep a local Windows MT5 monitor running. |

Do not carry NEON_BRANCH=development or development database URLs into Production. Do not run production migrations until the production branch, backup, current schema, and migration plan have been verified. Email delivery, payment callbacks, and MT5 monitoring also need their own production architecture checks; adding environment values alone does not make those services operational.
## Pre-launch checklist (what's ready vs. what's pending)

**Already verified / ready:**
- [x] All 776 vitest tests pass
- [x] All 31 Python MT5 agent tests pass
- [x] TypeScript typecheck clean
- [x] ESLint clean
- [x] Production build succeeds (93 pages)
- [x] Neon development database connected, 27 migrations current
- [x] MT5 agent healthy, stock verified
- [x] Gmail SMTP email delivery working
- [x] `.env.local` secrets rotated after chat exposure
- [x] `vercel.json` deployment config created (this session)
- [x] Browser tabs open: GitHub, Neon, Vercel, Gmail, Telegram, XM

**Pending your action:**
- [ ] Sign in to GitHub, Neon, Vercel, Gmail, Telegram, XM in the browser tabs
- [ ] Push code to GitHub (postponed until you authorize)
- [ ] Deploy to Vercel (postponed until you authorize)
- [ ] Set up production Neon database (separate from development)
- [ ] Configure custom domain (optional, free `.vercel.app` works immediately)
- [ ] Controlled funded USDC transfer test (EV-005)
- [ ] Email deliverability check (SPF/DKIM/DMARC, spam placement)
- [ ] Rotate Gmail App Password and Telegram token (were visible in chat)
- [ ] Legal/compliance review before collecting real money

---

## Next steps (when you're ready)

1. **Sign in** to the open browser tabs: GitHub (tab: seed), Neon Console (tab-2), Vercel Dashboard (tab-3), Gmail (tab-4), Telegram Web (tab-5), XM (tab-6).
2. **Tell me which services you're signed into** and whether you want to proceed with:
   - Pushing to GitHub
   - Deploying to Vercel
   - Setting up a custom domain vs. using the free `.vercel.app` subdomain
3. I'll then walk you through the Vercel deployment steps with your accounts already signed in.

**Nothing is pushed or deployed yet.** Everything is prepared locally and waiting for your go-ahead.
