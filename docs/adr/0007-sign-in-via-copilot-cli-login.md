# 0007. Sign in through the Copilot CLI's login

- Status: Accepted
- Date: 2026-11-28
- Capabilities: runtime-connection, chat-session

## Context

The SDK authenticates as the CLI's logged-in user by default (`github.useLoggedInUser`). It also accepts a token (`github.token`) or a token provider (`github.tokenProvider`). A sign-in inside the plugin would need an OAuth app and secure token storage.

## Decision

The plugin relies on the CLI's own login (`copilot login`) and stores no GitHub credentials. When the runtime reports that the user is not signed in, the plugin shows a message telling the user to run `copilot login`, with a retry action.

## Alternatives considered

- Device-flow sign-in in the plugin with a token in the OS keychain — better first-run experience, but needs a registered OAuth app and secret handling.
- A token setting — simple, but a long-lived secret in plugin settings.

## Consequences

- No secrets in the plugin; one login serves the CLI and the plugin.
- First-run setup needs a terminal step; documentation and the signed-out message must make it obvious.
- An in-plugin sign-in can be added later by superseding this ADR.
