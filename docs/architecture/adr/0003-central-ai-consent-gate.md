# ADR 0003: Central AI consent gate

Status: Accepted, 2026-11-29.

## Context

The directive treats AI consent as a privacy boundary. Declining AI must disable
panels, checks, extraction, embeddings, indexing, summaries, background jobs,
model loading, and requests across the whole application, including plugins.
Hiding interface controls is not enough.

## Problem

Where is consent enforced so that no feature, plugin, or background task can
accidentally start an AI runtime after the author declined?

## Options considered

**Per-feature flags in the interface.** Easy to add, easy to forget. Rejected.

**A settings value read by each service.** Common in small apps, but every new
call site must remember to check it. Rejected as the only mechanism.

**A central gate in the core with a default-deny state.** Every capability
request passes through one function. Chosen.

## Decision

`AiGate` stores `Unset`, `Enabled`, or `Disabled`. `Unset` is the first-run state
and denies exactly like `Disabled`. `ensure(capability)` returns `ai_disabled`
unless consent is `Enabled`. Runtime initialisation must also call
`record_runtime_initialisation`, which increments a counter only after a
successful check, so tests can prove that nothing started.

The Tauri settings command rebuilds the gate whenever consent changes. Phase 1
ships no AI runtime, model adapter, or request path. The gate and tests exist
before the first adapter so later work has one entry point.

## Tradeoffs

The gate is a speed bump, not a sandbox: a future adapter must call it. A plugin
could theoretically ignore the host API, which is why plugin access is designed
around host calls and sandboxing rather than direct library access. The default
deny means AI features need explicit enablement in every new test fixture, which
is intentional friction.

## Consequences

AI-off tests can enumerate every capability and assert refusal. Consent is
persisted in `settings.json`. No telemetry or crash upload path exists. Disabling
AI does not break writing, search, or wiki work.

## Future implications

Reader AI and plugin AI must use the same gate with additional spoiler checks.
External providers need a second explicit permission and owner approval under
R-29.2.
