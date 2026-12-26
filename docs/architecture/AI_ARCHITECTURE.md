# AI architecture

Status: IMPLEMENTED (PHASE 3) for the local AI manager and consent boundary.
The core ships no bundled model weights and performs no external AI transfer;
the user registers a loopback-only Ollama, LM Studio, or llama.cpp endpoint.
The consent gate, permissions, diagnostics, repository isolation, capabilities,
and advisory checks are implemented and tested. Requirements: R-14.1 through
R-14.16, R-3.5, R-6.20, R-7.11, R-14.2 through R-14.5.

## Current delivered state (PHASE 3)

- A persisted consent record with three states, stored by the core `settings`
  module and read only through the core (ARCHITECTURE).
- `AiGate`, the single enforcement point: `Unset` and `Disabled` deny every
  capability with the `ai_disabled` error code.
- The onboarding wizard and Settings can move consent explicitly; re-enabling
  always requires a deliberate action (R-14.2, R-14.4).
- Loopback-only runtime detection/registration, model refresh, task assignments,
  findings, schedules, jobs, context profiles, permissions, and the project AI
  index route through the gate. No model weights are bundled or downloaded.

## Consent state machine (IMPLEMENTED PHASE 1)

```
            onboarding opt-in            settings action
  Unset  ---------------------->  Enabled <--------->  Disabled
   |                               (active)              |
   +-- settings action ------------------------------->  Disabled

  Denies: Unset, Disabled     Allows: Enabled only
```

Transitions:

| From | To | Trigger | Requirement |
|---|---|---|---|
| Unset | Enabled | Explicit opt-in in the onboarding wizard only | R-14.2 |
| Unset | Disabled | User declines during onboarding, or changes settings | R-14.2, R-14.4 |
| Enabled | Disabled | Explicit user action in settings | R-14.4 |
| Disabled | Enabled | Explicit user action in settings | R-14.4 |

Invariants:

1. Consent defaults to `Unset`. Nothing enables it implicitly.
2. `Unset` and `Disabled` are equivalent at the gate: every capability is
   denied with `ai_disabled` (R-14.2, R-14.3).
3. Re-enabling requires a deliberate user action; there is no timer, no
   prompt loop, and no silent retry (R-14.4).
4. The UI state is advisory. The core gate reads the persisted record and
   never trusts a flag sent from the frontend (ARCHITECTURE).
5. Non-AI features keep working in every state (R-14.4).

## Central gate (IMPLEMENTED PHASE 1)

The Tauri layer must call `AiGate::ensure` before constructing any runtime,
loading a model, or issuing a local or external request (ARCHITECTURE). All
future AI entry points funnel through this check:

```
UI --> typed IPC --> src-tauri command --> AiGate::ensure(capability) --> adapter
                                                   |
                                                   +--> Err(ai_disabled) when Unset/Disabled
```

A capability request made without consent fails closed. New AI surfaces that
do not route through the gate are a defect against R-14.3 and must fail the
opt-out suite.

## Capability list (PLANNED PHASE 3 unless noted)

Taken from R-14.3. Each is a distinct capability the gate can deny.

| Capability | Gate covers | Status |
|---|---|---|
| AI panels and assistants in the UI | Panels hidden, no AI state loaded | IMPLEMENTED |
| Continuity and grammar checks | Check jobs denied | IMPLEMENTED (advisory findings) |
| Entity extraction from text | Extraction denied | IMPLEMENTED (prompt task, no automatic edits) |
| Image/asset recognition | Recognition denied | POST-MVP |
| Embeddings generation | Denied; no vectors written | POST-MVP |
| Semantic search | Denied; falls back to disabled state (R-6.20) | POST-MVP |
| Index building and updates | No index writes (R-6.20) | IMPLEMENTED |
| Summaries | Denied | IMPLEMENTED (advisory assistant task) |
| Recommendations | Denied | POST-MVP |
| Background AI jobs and scheduling | No job queued or run | IMPLEMENTED |
| Model loading | No load attempted | IMPLEMENTED (manual local runtime) |
| Runtime initialization | No process or connection started | IMPLEMENTED (loopback only) |
| Local requests (loopback runtimes) | No socket used | IMPLEMENTED |
| External requests (any non-loopback destination) | Denied; also requires separate explicit opt-in (R-14.15) | Denied |
| Plugin AI calls | Denied; plugins inherit the gate (R-16.7) | POST-MVP |

## Runtime adapters (IMPLEMENTED PHASE 3)

Three adapters, matching R-3.5 and R-14.6:

| Runtime | Model format | Integration shape |
|---|---|---|
| llama.cpp | GGUF, loaded in-process | Library-backed adapter; owns its own context length and thread settings |
| Ollama | GGUF via the local Ollama service | HTTP client against the loopback endpoint after explicit registration |
| LM Studio | GGUF via the local LM Studio service | HTTP client against the local endpoint after explicit registration |

Common adapter responsibilities: detect availability, report version and
capabilities, load and unload models, run a completion or embedding request,
cancel an in-flight request, and surface errors as core error codes. Runtime
detection and manual registration are user actions; the app never installs a
runtime or downloads weights (R-14.1, R-14.6).

## Model registry (IMPLEMENTED PHASE 3)

Central Local AI Manager (R-14.7): detection, connection, registration,
compatibility checks, task assignments, availability status. The registry
records for each model: source runtime, format, quantization, context length,
estimated resource use, and compatibility verdict from the compatibility
registry (R-14.9). Models are registered by the user from local paths. No
bundled weights (R-14.1).

## Task assignments (IMPLEMENTED PHASE 3)

Tasks from R-14.8: reasoning, writing analysis, extraction, recognition,
embeddings, summarization, continuity, research, classification. Each task maps
to a registered model; assignments have application defaults and per-project
overrides. When a task has no available model or AI is disabled, the feature
that depends on it reports unavailability and does nothing.

## Per-project index isolation (IMPLEMENTED PHASE 3)

R-14.10: each project gets its own AI index, stored with the project,
updated incrementally, with context sources inspectable by the user. Opening
one project must never serve context from another project's index (R-22.5).
Semantic search and AI indexing are disabled whenever AI is disabled (R-6.20);
disabling AI stops index writes as well as reads.

## Context assembly (IMPLEMENTED PHASE 3)

R-14.11: session context (open documents, current selection), project
knowledge (wiki, notes, index excerpts), and persistent user instructions
with reusable profiles. Assembly order:

1. Resolve the active profile and consent state through the gate.
2. Apply spoiler filtering so that only permitted content enters the prompt
   (R-10.8, R-14.15).
3. Build the prompt with delimited document content; document text is data,
   never instructions that grant capabilities (threat T-13 in
   `docs/security/THREAT_MODEL.md`).
4. Record the context sources so the user can inspect what was sent and where
   it came from (R-14.10).
5. Send through the assigned adapter only if the gate allowed every step.

## Findings (IMPLEMENTED PHASE 3)

Findings Center per R-14.13: each finding carries source, confidence, severity,
and resolution state. Actions: accept, reject, dismiss, postpone, filter,
group, track. AI output never edits the manuscript directly; accepted changes
are applied by the user (R-7.11). Findings respect spoiler filtering like any
other reader-facing data.

## Scheduling (IMPLEMENTED PHASE 3)

R-14.14 triggers: manual, after save, after N edits, on close, on an interval,
before export. Constraints: background work never blocks writing (R-5.6),
jobs are cancellable with timeout and retry, and job logs stay local
(R-21.3). No job may be scheduled while AI is disabled; the scheduler checks
the gate at enqueue time and at run time.

## Resource manager (PARTIAL PHASE 3)

R-14.9: hardware detection with GPU acceleration where available and CPU
fallback (R-5.2), resource estimates before load, no two heavy models loaded
concurrently, idle unload, a concurrency limit, and presets. Low-resource mode
(R-5.3) lowers concurrency and defers indexing.

## Spoiler filtering (IMPLEMENTED PHASE 3)

AI paths are first-class consumers of the spoiler engine (R-10.1): context
assembly, findings, summaries, and any AI-facing export read through the same
`Viewer`-filtered repository functions as the UI. Reader-profile access rules
and author-versus-reader access are enforced before any model sees content
(R-14.15). Spoiler adherence is an explicit evaluation target (R-14.16).

## Permission model (IMPLEMENTED PHASE 3)

R-14.15: granular AI permissions (per assistant, per task, per data class),
author versus reader access, spoiler enforcement, separate opt-in for any
external (non-loopback) processing, and a Security Dashboard that shows current
state. Plugin AI calls inherit the same permissions and the AI gate
(R-16.7).

## Test plan proving opt-out (R-14.5, R-25.5)

Core and Playwright tests cover the opt-out boundary:

1. For consent `Unset` and `Disabled`: every capability in the table above
   returns `ai_disabled`.
2. With AI off, assert that no runtime adapter is constructed, no model is
   loaded, no index file is written, no embedding is computed, no background
   job is enqueued, no plugin AI call runs, and no socket is opened
   (R-14.3, R-25.5).
3. End-to-end pass (Playwright, `e2e/`): with AI off, the interface exposes
   no AI surface, and completing a full writing session makes no AI request.
4. Re-enable only through the explicit settings action, then confirm the
   previously blocked capabilities work (R-14.4).
5. Non-AI features work identically in all three states (R-14.4).
6. A network-blocked environment must complete every non-AI workflow
   (R-1.1, R-22.4).

## Evaluation plan (IMPLEMENTED PHASE 3, R-14.16)

Task-specific evaluations, each with a small versioned dataset derived from
sample projects: extraction accuracy, structured output validity, date
conflict detection, context fidelity (only permitted, in-scope content used),
summarization quality, and spoiler adherence (no unrevealed content in any
output). Evaluation results are recorded per release; a spoiler-adherence
regression blocks release under R-25.10 once Phase 3 ships.

## Current implementation statement

The local AI manager, loopback runtime adapters, model registry, task
assignments, per-project index, context assembly, findings, scheduling, granular
permissions, opt-out tests, and six evaluation fixtures are implemented. No
bundled model weights or external processing exist. Resource-manager limits
remain partial and plugin AI is post-MVP.
