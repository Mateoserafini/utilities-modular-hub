# Agent Instructions — Utilities Modular Hub

This repository uses `CLAUDE.md` as the single source of truth for project architecture, rules, commands, testing policy, branching, and commit conventions.

@[CLAUDE.md](./CLAUDE.md)

## Multi-Tool Coexistence (Antigravity + Claude Code / Gentle Shell)

- **Shared rules**: Always follow `CLAUDE.md` above. Do not duplicate project rules here; update `CLAUDE.md` when project conventions change.
- **Skills mirror**: `.agents/skills/` (loaded by Antigravity and standard agent tooling) mirrors `.claude/skills/` (loaded by Claude Code / Gentle Shell). Both directories are git-ignored; keep them in sync when adding or updating local project skills, and keep `.atl/skill-registry.md` updated for Gentle Shell delegators.
- **Documentation & temporary work**:
  - Tracked specifications, decisions, and backlog live in `Documents/` (`intent.md`, `spec.md`, `decisiones.md`, `pendientes.md`, `PRODUCT.md`, `DESIGN.md`, `README.md`).
  - Temporary working notes, audits, and scratch plans live in `odd/` (git-ignored) and are cleaned up once closed.
