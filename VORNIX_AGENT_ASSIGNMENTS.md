# VORNIX AGENT ASSIGNMENTS

**Status:** Proposed — parallel execution not yet authorized
**Date:** 2026-11-01

---

## 1. Current Setup

All work is performed by the primary Claude session. No parallel agents are active.

## 2. Parallel Execution Assessment

The spec (Part 18) asks us to investigate agentic AI for parallel development. Assessment:

| Option | Verdict |
|---|---|
| Free API tiers from other providers | Not verified; requires research |
| Claude Code subagents (fork) | Available; inherit full context |
| Claude Code subagents (fresh) | Available; lower cost per task |
| Git worktrees for isolation | Available |

**Recommendation:** Start with the primary session. Introduce parallel subagents only for clearly independent modules (e.g., separate frontend sections) once the codebase exists and file ownership is defined. Do not spawn agents before the blueprint is approved.

## 3. Parallel Execution Rules (if used)

- Each agent gets a clearly defined module and file ownership.
- Avoid concurrent modifications to the same files.
- Use separate branches or worktrees where supported.
- Define dependencies.
- Require documented outputs.
- Review all changes.
- Run integration tests after merging.

**Never assume multiple agents automatically produce faster or better results.**

## 4. Skills Usage Plan

| Skill | When | Purpose |
|---|---|---|
| `superpowers:brainstorming` | Phase 0 | Understanding & blueprint (active now) |
| `superpowers:writing-plans` | After blueprint approval | Convert blueprint into implementation plan |
| `superpowers:systematic-debugging` | On failures | Root-cause diagnosis |
| `superpowers:verification-before-completion` | End of phases | Verify work before declaring done |
| `graphify` | As codebase grows | Map architecture and dependencies |
| `ui-ux-pro-max`, `impeccable`, `frontend-design` | Phase 1 | Visual design direction |
| `3d-frontend` | Only if product experience benefits | 3D effects (avoid by default) |
| `ponytail` | Active | Minimal complete changes |

## 5. Tools Usage Plan

| Tool | When | Purpose |
|---|---|---|
| Playwright MCP | Phases 3, 8 | Browser automation, visual inspection, E2E tests |
| Semgrep | Phase 8 | Static analysis |
| Gitleaks | Phase 8 | Secret scanning |
| ESLint / Prettier / Oxlint | Throughout | Code quality |
| Prisma | Phases 4, 9 | Migrations, schema |