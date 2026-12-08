# Free service setup (1 December 2026)

This is an operator checklist for VORNIX's current Windows-first setup. No VORNIX site or source code has been deployed to the services below.

| Service | Current state | Next useful action |
| --- | --- | --- |
| Netlify | VORNIX team created on the free plan; no site deployed. | Decide the public deployment design after separating the persistent email/payment workers and local MT5 agent from request-driven hosting. Netlify supports Next.js SSR, but its Next.js runtime uses functions and does not keep this application's `setInterval` workers alive. Do not connect the Neon development database to a public deployment. |
| UptimeRobot | VORNIX free account created; zero monitors. | Create an HTTP monitor when a stable public VORNIX URL exists. Free heartbeat monitoring for the local PC is not available. |
| Brevo | An existing VORNIX free account was found; Gmail sender is verified, with no owned sender domain authenticated. | Keep the working Gmail SMTP configuration until VORNIX owns a domain, authenticates it, and tests delivery. Do not replace SMTP just because Brevo is connected. |
| Neon | The app uses the development branch. A daily local dump task is installed and two archives were verified on 1 December 2026. | Test restoration into an isolated database and arrange an encrypted copy outside this PC before launch. Do not restore into the active development branch. |

The daily Windows backup task is `VORNIX-Neon-Development-Backup` at 03:00 local time, for the signed-in Windows user. Its log is `.local-vornix/backups/neon-backup-status.log`. The backup files and portable PostgreSQL tools are ignored by Git. See `LOCAL_PC_OPERATIONS_GUIDE.md` for manual checks and limitations.

Other free services in the research list are alternatives or depend on a public URL or owned domain. Signing up for every alternative would add accounts without making the current local trading system operational. In particular, a tunnel to the current development server would expose customer and admin routes and must wait for a separate security review.
