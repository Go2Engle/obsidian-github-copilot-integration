# Architecture Decision Records

Decisions that span more than one capability or constrain future changes. Per-change decisions stay in the OpenSpec change's `design.md`; when one of them qualifies, it becomes an ADR here and `design.md` links to it.

- Copy `template.md` to `NNNN-short-title.md` with the next number.
- Status: Proposed → Accepted, later possibly Deprecated or Superseded by NNNN. Never delete or rewrite an accepted ADR; supersede it.

| ADR | Title | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-copilot-via-sdk-and-cli-only.md) | Reach Copilot only through the SDK and the Copilot CLI | Accepted |
| [0003](0003-build-on-go2engle-plugin.md) | Build on go2engle's GitHub Copilot Integration plugin | Accepted |
| [0004](0004-openspec-for-specs-and-changes.md) | Use OpenSpec for specs and changes | Accepted |
| [0005](0005-smart-connections-in-process-adapter.md) | Integrate Smart Connections in-process through one adapter | Accepted |
| [0006](0006-use-user-installed-copilot-cli.md) | Use the user-installed Copilot CLI | Accepted |
| [0007](0007-sign-in-via-copilot-cli-login.md) | Sign in through the Copilot CLI's login | Accepted |
| [0008](0008-log-location-rotation-and-cli-level.md) | Log outside the vault, rotate by size, CLI follows the plugin level | Accepted |
| [0009](0009-deny-tools-and-own-working-directory.md) | Deny all tool requests until approval exists, and run sessions in a plugin-owned directory | Accepted |
| [0010](0010-use-the-users-copilot-cli-configuration.md) | Use the user's Copilot CLI configuration, no isolation | Accepted |
| [0011](0011-hexagonal-light-architecture.md) | Hexagonal-light architecture: core, ports, adapters, UI | Accepted |
