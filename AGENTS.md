# AGENTS.md — TwitterSubManage

## Project Overview
- **Product**: Chrome Extension (Manifest V3) injecting into `https://x.com/*` and `https://twitter.com/*` for PocketTube-style subscription folders and personal creator notes.
- **Stack**: WXT + React 19 + TypeScript + Shadow DOM + Vitest + Playwright (local offline harness).
- **Authoritative Docs**:
  - Product proposal & accepted D1–D5 decisions: `docs/product/proposal.html`
  - v1 build plan: `docs/plan/v1-plan.md`
  - Design system contract: `design/README.md`, `design/tokens.css`, `design/kit.css`

## Hard Constraints (Locked 2026-12-12)
1. **Primary Key = X numeric `rest_id`**: Never key groups or notes by `@handle` permanently. Temporary DOM-only records use `handle:<lowercase>` and auto-upgrade into numeric `restId` on first observation.
2. **Passive Capture Only**: Zero automated scrolling, zero synthetic network requests, zero write calls to X.
3. **Single X DOM Selector File**: All X page DOM selectors live exclusively in `src/adapters/x-dom.ts` and are covered by offline fixture tests (`tests/fixtures/*`).
4. **Local Storage Only**: Use `chrome.storage.local` + JSON export/import. Never use `chrome.storage.sync`.
5. **Feed URL Strategy**: Prefer bound X Private List URL when configured; otherwise chunk `from:` search queries at `<= 15` handles per URL.
6. **File Size Limit**: Keep every TS/TSX/JS source file `<= 300` lines.

## Skill Routing
- Any UI, token, or styling work: follow `ui-design` (`design/tokens.css` holds all raw values; `design/kit.css` uses tokens only).
- Any test or verification work: follow `test-harness` (`pnpm gate` runs `typecheck`, `test`, `build`, and `e2e`).
- Pre-release review: follow `independent-review`.
