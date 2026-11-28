# 0001. Record architecture decisions

- Status: Accepted
- Date: 2026-11-28
- Capabilities: all

## Context

The project is planned and built with OpenSpec. Each change records its own decisions in `design.md`, but archived changes are hard to find later, and some decisions outlive a single change or constrain all later ones. Agents and humans need one place to look up why the plugin is built the way it is.

## Decision

Record decisions that affect more than one capability, or that constrain future changes, as Architecture Decision Records in `docs/adr/`, using `template.md` (a short MADR-style format). Decisions local to one change stay in that change's `design.md`. When a `design.md` decision qualifies, it becomes an ADR and `design.md` links to it.

## Alternatives considered

- Only OpenSpec `design.md` files — decisions get buried in the archive and are repeated or contradicted.
- Decisions inside `docs/architecture.md` — mixes current state with history; the reasoning gets overwritten.

## Consequences

- One more artifact to maintain; the `openspec/config.yaml` design rule reminds agents to promote decisions.
- Accepted ADRs are never rewritten, only superseded, so the history stays readable.
