# 0004. Use OpenSpec for specs and changes

- Status: Accepted
- Date: 2026-11-28
- Capabilities: all

## Context

Work is done largely by AI agents. They need stable, reviewable requirements and a repeatable flow from idea to implementation.

## Decision

Use OpenSpec (spec-driven schema). The product splits into the capabilities listed in `docs/product-spec.md`; each capability has one spec in `openspec/specs/<capability>/`, and work happens in changes that are archived when done. Project context and artifact rules live in `openspec/config.yaml`. Skills are installed for GitHub Copilot and Claude Code.

## Alternatives considered

- The personal feature-analysis skill — per-feature specs, no living spec per capability.
- No spec tooling — requirements drift between chats and agents.

## Consequences

- New capabilities need a product-spec update first; capability names are fixed in `openspec/config.yaml`.
- The first change writes baseline specs for the inherited capabilities.
