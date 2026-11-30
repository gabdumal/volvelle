# Implementation status and recommended next steps

This is a repository-based status and engineering recommendation, not a committed release schedule. “Implemented” means present in the inspected source tree. “Not implemented” means no production application feature or application-domain RPC contract was found in the current code. Temporary Ludii Phase 0 diagnostic RPCs are listed separately and do not count as a production Simulation feature.

## Implemented

- Project CRUD, validation, persistence, and frontend pages.
- Prototype CRUD within a Project.
- `.lud` file selection and text import; exact source content is retained and immutable after creation.
- Kotlin/Ludii `ping`, `game.inspect`, and one-candidate `game.compile` RPC operations.
- Phase 0 Ludii 1.3.14 diagnostic RPCs for runtime capabilities, game-filtered built-in AI discovery, seeded execution probes, resource-limit forwarding, cooperative interruption, player swaps/mapping, move-history serialization, and timing.
- Option category/choice inspection, ruleset inspection, and ruleset variation expansion.
- Rust Cartesian/ruleset candidate generation, requested-configuration deduplication, effective-configuration fingerprinting, Variant deduplication, and provenance aggregation.
- Atomic persistence of a Prototype and its successfully compiled Variant catalogue, including diagnostics.
- Variant catalogue retrieval, annotation editing, and transactional batch activation updates.
- Included and Manage variants views, search/filters, staged activation changes, Variant detail/edit routes, and source download.
- Theme selection (Light, Dark, System).

## Not implemented

- Simulation execution, simulation job lifecycle, simulation results, or simulation history/persistence.
- Rust/UI agent-selection and Simulation settings integration (Kotlin discovery exists only as a diagnostic endpoint).
- Transfer of companion files such as images or other resources referenced by relative paths in `.lud` descriptions.
- Catalogue-generation progress reporting or cancellation.
- A practical upper bound on the number of candidate configurations.
- A functional Overview dashboard; the current page is placeholder content.

## Recommended order of work

### 1. Establish a reproducible end-to-end verification baseline

Restore the Ludii 1.3.14 JAR, use the declared Node/pnpm/Rust/Java toolchains, and run the frontend, Rust, and Kotlin checks listed in [Development](development.md). Add or maintain CI that verifies the process boundary, not only direct handler calls:

1. Tauri/Rust starts the Kotlin distribution.
2. `ping` succeeds over Content-Length JSON-RPC.
3. `game.inspect` and `game.compile` use the exact DTO/wire names.
4. Prototype creation generates and atomically persists a catalogue.
5. Reading the catalogue returns the same Variants, origins, and diagnostics.

The current source includes Rust-side DTO tests, Kotlin transport tests, Ludii fixture integration tests, and Rust catalogue/persistence tests. For Phase 0, the changed Kotlin sources were compiled directly against Ludii 1.3.14; executable runtime assertions passed for all five fixtures and for alternating/simultaneous limit-forwarding and cooperative-interruption probes. The new Kotest sources were syntax/type-checked separately. The actual Gradle/Kotest suite and ktlint/Detekt tasks were not run here because the available runtime is Java 21 (the project requires Java 25) and the Gradle distribution/dependencies could not be fetched. Run the full checks locally before merging.

### 2. Define and implement a managed companion-asset import contract

The current importer reads only the selected `.lud` text, and the Kotlin sidecar materializes it in a fresh temporary directory with no adjacent files. Before claiming general `.lud` compatibility, determine which relative assets Ludii game descriptions can require and define a controlled archive/directory transfer model. Validate relative paths and size/count limits, avoid accepting arbitrary absolute filesystem paths, and ensure temporary assets are cleaned up after use.

### 3. Bound and observe catalogue generation

Candidate generation is combinatorial. The implementation checks integer overflow, supported `u32` ranges, and allocation reservation errors, but it can still attempt a very large candidate space. Compilation is sequential, each candidate is a separate RPC request, the request timeout is 30 seconds, and there is no progress/cancel channel.

Recommended work:

- Calculate and display the candidate count before compilation where possible.
- Choose a practical maximum and define the user-facing behavior when it is exceeded.
- Add progress reporting and cancellation for long imports.
- Measure source transfer, temporary-file materialization, inspection, and per-candidate compile time.
- Consider a session or batch protocol that avoids resending and rematerializing identical source text for every candidate, while keeping Rust authoritative for candidate enumeration and Variant identity.
- Add tests for large candidate spaces and cancellation/failure behavior.

### 4. Implement Simulation domain and production execution

The Ludii 1.3.14 Phase 0 investigation is complete. The temporary diagnostic endpoints and verified API/RNG findings are described in the [Phase 0 capability report](../ludii-service/docs/phase-0-capability-probe.md). The next work is implementation, not more speculative API discovery:

- Implement Simulation domain/configuration, validation, lifecycle, persistence, Trial records, and aggregation in Rust/SQLite.
- Replace diagnostic playout probes with a production sequential Kotlin runner and asynchronous job contract.
- Use the game-filtered `AIRegistry`, persist its registry-name identifier, and surface conservative seedability classifications.
- Seed Context RNG, `Game.playout` fallback RNG, and deterministic per-Trial/per-agent streams independently. Built-in `RandomAI`, MCTS/Flat MC/search paths and other agents use or may use `ThreadLocalRandom`; strict reproducibility is not currently guaranteed for built-ins.
- Preserve per-Trial player-to-agent mappings; player swaps were verified to remap agents during a Trial.
- Use `Model.startNewStep` when per-agent time limits and iteration/depth limits are required. `Game.playout` forwards one time limit and passes `-1/-1` for iteration/depth.
- Implement cooperative Stop and Pause between Trials. `interruptAIs()` waits for agent cooperation and cannot forcibly stop an agent that ignores `wantsInterrupt`.
- Keep sequential execution until concurrency safety and deterministic per-Trial seeding are demonstrated.

### 5. Complete the designer-facing overview and import feedback

The Overview route is currently placeholder content. A useful next iteration could summarize Projects, Prototypes, active Variants, and recent design activity once those metrics and query semantics are defined. For Prototype import, consider surfacing the catalogue's candidate/success/failure counts and diagnostic details in a dedicated results view; the backend already persists this information.

## Static review notes

The following findings come from source inspection of the current import → catalogue → sidecar → persistence → Variant UI path. They are not claims that runtime failures were reproduced.

| Priority | Finding | Why it matters | Recommended response |
|---|---|---|---|
| High | No practical candidate ceiling | A large Cartesian product can consume significant memory and trigger a very large number of sequential compiles even though integer overflow and allocation errors are checked. | Define a product limit and preflight estimate; add progress/cancellation. |
| High | Per-candidate RPC timeout and sequential execution | Every candidate is compiled in its own blocking RPC call with a 30-second timeout; total import duration grows with the number of unique candidates. | Measure realistic games, expose progress, and revisit timeout/session or batch design based on measurements. |
| Medium | Source is resent and rematerialized per candidate | Each compile request carries full source text and Kotlin writes it to a new temp file. This repeats work for the same Prototype. | Consider a bounded source session or controlled multi-candidate operation. |
| Medium | Relative companion assets are not transferred | Source-only temporary files do not reproduce a source directory containing referenced images/resources. | Implement the managed asset contract before supporting such source files. |
| Medium | Prototype source content has no explicit byte-size cap | The frontend reads the selected file fully into memory and Rust accepts any nonblank source string. Large files can increase UI, RPC, and temp-file memory/disk use. | Define an import-size policy and validate at the frontend and Rust command boundary. |
| Low | Project/Prototype name preflight precedes expensive Ludii generation | The preflight improves common failures, while the database unique index remains the final concurrency authority. A concurrent duplicate can still cause a fully generated catalogue to be discarded at insert time. | Keep the unique constraint; consider a post-generation recheck or a reservation strategy only if concurrent creation becomes a real use case. |

The core domain separation is coherent: Rust owns identity, provenance, activation policy, and persistence; Kotlin returns Ludii inspection/compilation facts. The primary follow-up risks are catalogue scale, source packaging, and end-to-end operational verification.
