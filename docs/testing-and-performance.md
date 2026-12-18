# Testing

Tests should protect user-visible behavior, data integrity, and real process boundaries. Do not port old test suites wholesale or preserve tests whose only subject was a deleted implementation detail.

## Product tests

- **Domain:** valid Configurations and self-contained Simulation snapshots.
- **Persistence:** the independent workspace and execution SQLite migrations, no cross-database foreign keys, short transactions, frozen Simulation snapshots, compact paginated Trial reads, separate result payloads, SQL aggregates, and concurrent read/write behavior.
- **Application data safety:** cross-database cleanup through the application coordinator, cleanup failure preserving workspace records, consistent `VACUUM INTO` backups, manifest/hash validation, SQLite integrity/schema validation, staged restore, interrupted-restore retry, and restoration of machine settings.
- **Desktop smoke check:** launch Volvelle twice and verify that the second launch focuses the existing window without opening another database owner. The Tauri single-instance plugin supplies the process-level lock; this is not an automated in-process unit test.
- **Worker:** inspection, option configuration, agent discovery, Trial execution, cancellation, and error reporting against the pinned Ludii distribution.
- **Execution:** concurrency limits, durable per-Trial completion, pause, cancellation, worker failure, shutdown, and restart recovery.
- **Frontend:** important route interactions and user-visible workflows, including ascending Trial-history order, loaded-page filter messaging, unchanged progress heartbeats producing no query updates, and progress refreshing only the loaded pages that can change, all loaded pages after a terminal Simulation state, and inactive cached history becoming stale without background fetching.
- **End to end:** a small number of tests from a UI request through Ludii execution to a persisted result.

Test the external behavior of pause, cancellation, failure, and shutdown. Avoid tests for removed admission gates, duplicate schedulers, benchmark certification, old compatibility layers, or pass-through service/repository types.

## Performance work

Benchmarks and sustained-load campaigns are separate tooling, not part of the production application or ordinary test suite. Do not package benchmark catalogues, workload profiles, approval metadata, calibration resources, or benchmark-only diagnostics with the application. The runtime must not read performance campaign output or use game/agent identity, throughput, CPU utilization, or latency to decide whether a Trial may execute.

Do not derive or revise the Trial-concurrency ceiling from benchmark, sample, or workload measurements. Admission remains based only on process-available CPU parallelism and the explicit user preference; performance measurements do not influence execution permission. For progress-query performance, inspect `EXPLAIN QUERY PLAN` for the compact status-count query and verify that `ix_trials_by_simulation_status` can satisfy its Trial-side reads as a covering index. Do not add a counter table or in-memory aggregate cache unless representative production measurements demonstrate that the indexed SQL aggregation is still a bottleneck.

## Stabilization acceptance

Before considering a release candidate stable, run the full frontend, Rust, and Kotlin checks below with the documented toolchain and the pinned Ludii 1.3.14 JAR. Then perform a desktop smoke pass that creates a Prototype and Variant, creates and runs a Simulation with concurrent Trials, inspects a full Trial result, pauses/resumes/cancels execution, restarts with interrupted work, creates a backup, and restores it. Verify that the restored workspace and execution history match the backup and that a second application launch does not create a second database owner.

Do not treat a source-level review or isolated unit tests as a substitute for this packaged application pass. Record platform and toolchain versions with release validation.

## Local checks

From `client/`:

```sh
pnpm check
pnpm test
pnpm build
```

From `client/src-tauri/`:

```sh
cargo fmt --check
cargo check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
```

From `ludii-service/`:

```sh
./gradlew ktlintFormat ktlintCheck detekt
./gradlew test
```

Run checks with the versions in `docs/development.md`. Report checks that could not run because the required compiler, JDK, package manager, or local Ludii JAR was unavailable; do not mark them as passed.
