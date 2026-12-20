# Playtest execution architecture

This document describes the implemented Agent/Player model and its execution boundary. It is not a migration plan or a compatibility target. The current desktop and worker are developed and shipped together against one strict, unversioned contract.

## Identity model

Volvelle distinguishes the following concepts:

- A **registered Agent** is a Ludii strategy available through `AIRegistry`.
- An **Agent participant** is an identifiable participant in a Simulation, assigned a stable Ludii Agent number and one registered strategy.
- An **Agent instance** is the mutable Ludii AI object created for that participant in one Trial.
- A **Player** is a role in the game, such as Blue or Red.
- The **Player-to-Agent relationship** is determined dynamically by the active Ludii model. It can change during a Trial.

A participant remains the same participant when Ludii changes the Player role it controls. Simulation configuration therefore stores participant number and registered strategy only; it does not store a Player assignment, a sampled initial mapping, or generic AI configuration overrides.

## Discovery and Simulation creation

Game discovery returns only the information needed by the creation form: Ludii and Java versions, game name, number of Players, and compatible registered Agent names. Discovery does not construct a Context, start a game, or sample an initial mover or role mapping.

The creation form creates one Agent participant per game Player and asks the user to select a registered strategy for each participant. The worker creates independent AI instances for those participants in every Trial. Selecting the same registered strategy more than once still creates separate mutable instances.

Volvelle does not expose generic per-Agent controls for maximum seconds, iterations, search depth, or leniency. Those settings belong to the selected Ludii AI. Each instance's native maximum-seconds-per-move value is supplied as its model time limit; iteration, depth, and leniency settings are not overridden by Volvelle.

## Ludii execution ownership

For each Trial, Kotlin constructs a fresh configured Game, Trial, and root Context, then calls `game.start(context)`. Ludii owns game initialization, legal moves, turn progression, active-player selection, game termination, and native Player/Agent dispatch.

The Trial worker invokes the standard blocking overload:

```kotlin
context.model().startNewStep(context, agents, timeLimits)
```

This overload allows the active Ludii model to choose its native execution strategy. Alternating models execute the single selected decision in the calling thread; simultaneous models may calculate active participants' decisions on separate threads. Volvelle does not impose a second alternating/simultaneous execution mode or reproduce Ludii GUI's UI-thread policy.

Rust controls concurrency between independent Trials through its execution-slot semaphore. This is distinct from the threading decisions made inside one Ludii Trial. A simultaneous game may therefore create additional agent threads within each admitted Trial; this is accepted to preserve Ludii's native semantics unless measured performance demonstrates a need for a separate resource policy.

## Decision attribution and results

The Kotlin adapter observes the actual model in the active game phase and follows its dispatch rule when recording a decision:

- For alternating play, the acting Player is the current mover and the selected Agent is `State.playerToAgent(mover)`.
- For simultaneous play, the native model selects the AI by Player index, so the invocation's Agent index corresponds to that Player index.

Each decision records a monotonically increasing decision index, the resulting Trial move index, the acting Player, and the Agent participant. The result also records the Player-to-Agent mappings observed at initialization and completion. There is no separate `initialMover` field: a raw mover value is not a meaningful universal description of who participates first, especially in simultaneous play. Decision history records actual decisions.

Ludii's Trial history is the source for move and turn observations. Volvelle enforces its optional maximum-turn policy using the active model's currently eligible Players, but it derives accumulated per-Player turn counts from moves appended to the Trial rather than predicting future active players or incrementing counters once per model step. The Player ranking remains authoritative; Agent outcomes are derived from the completion mapping.

## Responsibilities by layer

| Responsibility | Owner |
| --- | --- |
| Simulation lifecycle, FIFO queue, pause/resume/cancel, Trial admission | Rust coordinator |
| Concurrency between independent Trials | Rust coordinator and Tokio semaphore |
| Game initialization, legal moves, turn progression, move application, termination | Ludii |
| Alternating and simultaneous decision dispatch and internal threading | Ludii Model |
| Per-Trial AI construction and instrumentation | Kotlin adapter |
| Participant strategy selection and application-level execution policy | Volvelle UI and Rust domain |
| Decision attribution, result mapping, and serialization of Trial observations | Kotlin adapter |
| Validation, persistence, aggregation, and presentation | Rust domain/database and React |

## Persistence and contract policy

The single `0001_initial.sql` migration defines the current database from scratch. It includes participant outcomes, Player outcomes, and decision attribution without synthetic model-step bookkeeping. Existing databases are intentionally discarded when this development schema changes; there is no conversion path, transition migration, fallback reader, or dual-format parser.

The worker request contains Agent participant number and registered strategy, with no Player assignment or per-Agent configuration object. Discovery has no sampled initial-state data or model-type flags. Trial decisions have no synthetic `modelStepIndex`, and Trial results have no `initialMover`. Incoming and outgoing contracts remain strict and unversioned.

Specta bindings are generated from Rust command DTOs. Update their source definitions first and regenerate them from `client/` with:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --bin export_bindings
```

Do not hand-edit generated bindings or retain compatibility aliases for removed fields.
