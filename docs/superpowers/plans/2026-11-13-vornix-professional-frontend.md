# VORNIX professional frontend redesign plan

## Goal

Replace the flat, text-heavy first impression with a distinctive, professional dark interface while preserving product truth and all current application behavior.

## Execution status — 2026-11-13

- [x] **Foundation:** midnight/slate/teal palette, Barlow display, Inter body, IBM Plex Mono data, focus and reduced-motion styles.
- [x] **Visitor journey:** rules-first homepage, planning disclosures, responsive programme/size/stage comparison, public navigation and footer.
- [x] **Access surfaces:** registration and sign-in styling retained without changing OTP, routing, validation or security behavior.
- [x] **Workspaces:** customer/admin shells and overview screens share the visual system; database operations were not altered.
- [x] **Polish:** desktop and 390px mobile captures reviewed; Expert/$100,000 selector flow and proposed rules were checked in-browser. Finish review found and then cleared the canvas typography mismatch.
- [x] **Development DB check:** Neon status and public read endpoints responded successfully after a transient P1001; standard `pnpm.cmd dev` startup is now healthy; no migration or write was made.
- [x] **Report:** product, visual direction, DESIGN.md, QA report, implementation status and local review checkpoint recorded.
- [ ] **Business readiness:** repeat live OTP/admin checks after the Neon recovery, validate the MT5 terminal proof-of-concept, and complete owner-approved business/legal decisions before public operation.

Final captures: [home desktop](../../../.impeccable/review/desktop.png) · [home mobile](../../../.impeccable/review/mobile.png) · [Expert $100,000 catalogue](../../../.impeccable/review/catalogue-expert.png)

## Sequence

1. **Foundation:** align global colors, typography, selection/focus states and motion with the approved institutional dark/teal direction; keep existing Tailwind conventions.
2. **Visitor journey:** rebuild the public homepage around the evaluation instrument; improve programme comparison so size, stage target, daily/overall limits and minimum days are quickly scannable on desktop and mobile; retain all unapproved-proposal notices.
3. **Shared navigation and access:** refine public navigation/footer and registration/sign-in layout without changing OTP, routing, validation or security behavior.
4. **Workspaces:** carry the same visual system to customer/admin shells and their overview pages; preserve real database figures, stale-data labels, empty/error states, access control and operation links.
5. **Polish:** inspect public and workspace pages at desktop and mobile sizes, fix overflow/contrast/focus/reduced-motion issues, and run the relevant repository checks.
6. **Report:** update the QA/checkpoint documentation with actual verification and remaining business/MT5/database blockers.

## Verification gates

- TypeScript, lint, unit and E2E suites, production build, and Prisma schema validation.
- Browser review at desktop and mobile widths, including catalogue selector interaction, login/register form rendering, dashboard empty/data/error states where accessible.
- Confirm the redesign makes no database or migration changes and retains simulated-account disclosures.
- Dependency and bundle impact review for the 3D renderer.

## Explicit exclusions

No payment integration, public enrollment, new commercial terms, live-capital/payout claims, changes to risk logic, database migrations, production-branch work, or GitHub push.
