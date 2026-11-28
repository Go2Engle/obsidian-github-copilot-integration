# 0011. Hexagonal-light architecture: core, ports, adapters, UI

- Status: Accepted
- Date: 2026-11-29
- Capabilities: all

## Context

The plugin talks to several outside systems: the Copilot SDK and CLI (public preview, already changed package and major version once), the Obsidian API, Smart Connections (no documented API), and the file system. ADRs 0002 and 0005 require wrapping the SDK and Smart Connections, and `openspec/config.yaml` requires domain logic to be testable without them. The review (`docs/reviews/2026-11-28-codebase-review.md`) found most logic written as methods on Obsidian classes with SDK types throughout, which is why almost nothing is tested. M0 extracts the first modules (settings store, logger, runtime manager, turn runner); without a target structure, each change would draw its own boundaries.

## Decision

Use a light ports-and-adapters (hexagonal) structure:

- `src/core/` holds domain logic and defines the interfaces it needs (`src/core/ports/`). It imports nothing from `obsidian`, `@microsoft/copilot-sdk`, `@codemirror/*` or `node:*`, not even types.
- `src/adapters/<system>/` implements the ports for one outside system each (`sdk`, `obsidian`, `smart-connections`, `node`) and translates its types into core types.
- `src/ui/` holds Obsidian views, modals, the settings tab and CodeMirror helpers. It uses core services and Obsidian, never the SDK or Smart Connections directly.
- `src/main.ts` is the composition root: it creates adapters, wires them into core services and registers the UI. Nothing else creates adapters.
- Ports exist only where there is an outside system or a real test need. No use-case class per action, no DTO layers.
- The dependency rule is enforced with ESLint `no-restricted-imports` per folder, not by convention.

The target layout and the module per capability are in `docs/architecture.md` (Target architecture).

## Alternatives considered

- Simple layers (UI → services → infrastructure) — services would depend on SDK types, so every SDK change ripples through the domain, and tests need the SDK.
- Full hexagonal / clean architecture (use-case classes, DTOs, a port per dependency) — ceremony out of proportion for a plugin of a few thousand lines, much of it Obsidian UI.
- No target structure, decide per change — boundaries follow whatever the current code makes easy.

## Consequences

- Core logic is tested with fakes of the ports under `node:test`; adapters get thin tests or integration tests.
- SDK and Smart Connections updates are contained in their adapters.
- Existing code moves into the structure incrementally: each change moves the code it touches; no big-bang restructuring. New modules go straight into the target folders.
- Adding the ESLint rule is a small tooling change of its own (ESLint is not set up yet).
- Event and error types are defined in core, so the UI can show runtime, MCP and turn failures in one consistent way.
