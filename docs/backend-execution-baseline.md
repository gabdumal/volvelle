# Backend execution baseline — historical process-per-worker reference

This document preserves the schema-6 benchmark protocol and measured results for the legacy process-per-worker architecture. The nine-workload saturation and fixed-work campaigns are complete and recorded below. Treat both campaign bundles as immutable historical evidence; do not delete them or rerun the legacy matrix. They are not acceptance gates for the target architecture and must not be used to select final same-JVM/sharded production defaults.

The current `scripts/benchmark_ludii.py` runner remains available for interpreting and re-analyzing existing process-per-worker reports, but it is frozen for new architecture work. Do not launch new campaigns with it or extend it with partial target-topology support. The comprehensive testing, benchmark, diagnostics, stress, and packaged-acceptance system for the final architecture is specified in [Post-Architecture Testing, Benchmark, and Diagnostics Redesign](backend-testing-redesign.md). Implement and run that system only after Phases 2–5 have completed and the architecture is frozen. Focused correctness tests for code being changed remain part of normal development.

## 1. Purpose and boundaries

The historical harness launches one independent JVM per benchmark worker. Each JVM reuses its Ludii runtime but executes one Trial at a time. It invokes the Kotlin `ExecutorOfLudiiTrial` directly and measures source materialization/loading, Context/Trial initialization, agent construction, playback, result mapping, and cleanup. The completed campaigns characterize this legacy topology on one recorded host; they do not establish same-JVM multi-slot safety or final application-level performance.

It does not include Rust scheduling, worker RPC transport, SQLite persistence, Tauri events, or frontend rendering. Use it to isolate the Kotlin/Ludii execution layer. A later end-to-end benchmark must add Rust/RPC/persistence timing rather than attributing those costs to Ludii.

Ludii 1.3.14 is loaded as an unmodified dependency. No Ludii source or bytecode is changed.

## 2. Requirements

- JDK 25 or newer.
- Repository-managed Gradle wrapper and dependencies.
- Unmodified `Ludii-1.3.14.jar` at `ludii-service/modules/service/libs/Ludii-1.3.14.jar`.
- Linux for `/proc` RSS, CPU model, and cgroup v2 metrics. JVM metrics remain available elsewhere; use an OS-native process monitor if RSS is required on other platforms.

## 3. Built-in workloads

| Workload ID | Fixture | Agent | Limit | Purpose |
| --- | --- | --- | --- | --- |
| `tic-tac-toe-random` | Tic-Tac-Toe | Random | 20 turns/player | Short, low-cost reference workload |
| `gavalata-random` | Gavalata | Random | 30 turns/player | Stochastic game execution |
| `hex-random` | Hex | Random | 30 turns/player | Larger optioned board-game compilation and execution |
| `hex-uct` | Hex | UCT | 8 turns/player, 0.05 seconds/move, 200 iterations, depth 20 | Bounded search on Hex |
| `minesweeper-random` | Minesweeper | Random | 30 turns/player | Single-player game with randomized starting state |
| `tic-tac-toe-uct` | Tic-Tac-Toe | UCT | 8 turns/player, 0.05 seconds/move, 200 iterations, depth 20 | Bounded search-agent workload |
| `rock-paper-scissors-simultaneous` | Rock-Paper-Scissors | Random | 1 turn/player | Simultaneous decisions and multi-agent step handling |
| `bajr-default` | Bajr | Random | 40 turns/player; Default game configuration (6x6, two players) | Additional race/fill-game state workload |
| `fox-and-geese-default` | Fox and Geese | Random | 40 turns/player; Default game configuration (13 Geese) | Longer hunt-game state workload |

The benchmark verifies agent compatibility and Option–Item validity before measured execution; it fails rather than silently substituting an agent or option value. Each report contains the exact selected options and a canonical configuration hash. These workloads are fixtures in this repository, and every run validates them against the supplied unmodified Ludii runtime before measurement.

The workload loader currently validates selections against the Default game Origin. It does not select a named Ludii ruleset, so workloads requiring ruleset-specific variations (such as Bajr 10x10/four-player or Fox and Geese 17 Geese) must not be added as direct Default-origin overrides. Those variants are deferred until the benchmark has explicit named-ruleset selection and validation. The current nine workloads therefore use only valid Default game configurations. Keep an additional nested-parallel agent workload as an optional extension only after verifying its behavior against the unmodified Ludii registry; never infer nested parallelism from an agent name.

## 4. Two trial-distribution modes

The benchmark now has two distinct experiment types. They answer different questions and must not be mixed when interpreting speedup.

### Saturation mode

Each worker executes the same number of measured Trials. Total work grows with worker count. Use it to measure sustained throughput and peak resource pressure at each concurrency point.

```sh
cd ludii-service
./gradlew :diagnostics:run --args="--workload hex-uct --workers 4 --trials-per-worker 50 --warmup-trials 5 --seed 20261213"
```

### Fixed-work mode

The total measured Trial count remains constant and is distributed round-robin across workers. Every measured Trial has a stable global index, ID, and seed regardless of process count. Use this mode to compare completion time and parallel speedup for the same work.

```sh
cd ludii-service
./gradlew :diagnostics:run --args="--workload hex-uct --workers 4 --total-trials 120 --warmup-trials 5 --seed 20261213"
```

Do not pass `--trials-per-worker` and `--total-trials` together. `--total-trials` must be at least the worker count. Warm-up seeds occupy a separate negative ordinal range and are excluded from measured results.

For both modes, the benchmark uses global Trial identity for measured seed derivation. It never incorporates worker count, worker index, process ID, scheduling order, or completion order into a measured Trial seed.

## 5. Run and resume the matrix

There is one benchmark entry point. From the repository root, run:

```sh
python3 scripts/benchmark_ludii.py
```

The Python program orchestrates Gradle, executes each Kotlin diagnostics benchmark point, checkpoints completed work, resumes interrupted runs, and writes a summary. The Kotlin diagnostics application still performs the actual Ludii Trials; Python owns the matrix, persistence, retry/resume behavior, and analysis. No Bash launcher or separate analyzer script is required.

The defaults are:

- all nine built-in workloads;
- JVM worker counts 1, 2, and 4;
- saturation distribution;
- 50 measured Trials per worker;
- five warm-up Trials per worker;
- five repetitions;
- seed base `20261213`.

### Checkpointing and resume

The default output directory is `ludii-service/build/reports/ludii-baseline/`. Each successful matrix point writes the existing JSON summary, per-Trial CSV, and resource-timeline CSV there. The runner also maintains a campaign manifest under `.benchmark-runs/<configuration-fingerprint>/manifest.json`, with one status entry per workload/distribution/worker-count/repetition point. It atomically updates the manifest before and after each Gradle invocation. Per-attempt Gradle output is retained under the same campaign directory's `logs/` folder.

Resume is enabled by default:

1. A valid completed point in the manifest is skipped.
2. Existing reports produced by the former Bash runner are discovered and adopted when their workload, distribution, worker count, repetition, seed, warm-up/trial counts, runtime/JAR identity, profiling mode, and recorded environment labels match the requested configuration and all referenced CSVs validate. This lets the Python runner reuse data already present in the default output directory.
3. Failed, interrupted, missing, or invalid points are retried on the next invocation. Completed points are not repeated.
4. A workload-level Option/agent preflight failure blocks only the remaining points for that workload; other workloads continue.
5. A campaign `summary.csv` is regenerated from the completed reports recorded in that manifest.

The earlier Bash runner's successful JSON/CSV outputs are not deleted. The Python runner scans the standard output directory and adopts legacy reports when their recorded workload, distribution, worker count, repetition, seed, warm-up/trial counts, JDK, Ludii JAR, profiling mode, Git metadata, and host labels match. Reports without all required CSV artifacts or with invalid Trial/resource data are not adopted. In the log supplied during development, the `bajr-four-player-large-board` point failed preflight because `10x10` is not allowed by the Default game Origin. That point produced no completed report; preceding successful points did. The current matrix uses `bajr-default` and `fox-and-geese-default` rather than selecting named-ruleset values as Default-game overrides. Named-ruleset benchmark cases remain deferred until the harness can explicitly select a Ludii ruleset.

A worker can exit between the `/proc/<pid>/status` existence check and the RSS read. The sampler treats that race as an unavailable sample rather than terminating the benchmark; an aggregate RSS value is only reported when the required worker samples are complete.

Therefore, after an interruption or failure, simply run the same command again. It resumes the same configuration and skips completed experiments. Use `--no-resume` only when you deliberately want a fresh repetition of every matrix point. Use `--stop-on-error` when debugging a failure.

### Change the matrix

For fixed-work mode with 120 identical measured Trials at each worker count:

```sh
python3 scripts/benchmark_ludii.py --distribution fixed-work --total-trials 120
```

For a larger saturation workload:

```sh
python3 scripts/benchmark_ludii.py --distribution saturation --trials-per-worker 100 --warmup-trials 10 --repetitions 5
```

For a focused workload subset:

```sh
python3 scripts/benchmark_ludii.py --workloads hex-random hex-uct tic-tac-toe-uct --worker-counts 1 2 4
```

High process counts are opt-in:

```sh
python3 scripts/benchmark_ludii.py --worker-counts 1 2 4 8 12 --allow-high-concurrency
```

Do not run 8/12 workers until available RAM and cgroup/process limits have been checked. Stop if the host becomes memory pressured. Use the same machine, power profile, JDK, Ludii JAR, JVM arguments, and seed base for comparisons. Worker order rotates deterministically between repetitions to reduce systematic thermal and background-load ordering bias.

Optional environment labels are `VOLVELLE_BENCHMARK_RUN_LABEL`, `VOLVELLE_BENCHMARK_POWER_PROFILE`, `VOLVELLE_BENCHMARK_POWER_SOURCE`, and `VOLVELLE_BENCHMARK_HOST_NOTES`. For example:

```sh
VOLVELLE_BENCHMARK_RUN_LABEL="desktop-phase0-before-coroutines" \
VOLVELLE_BENCHMARK_POWER_PROFILE="balanced" \
VOLVELLE_BENCHMARK_POWER_SOURCE="AC" \
VOLVELLE_BENCHMARK_HOST_NOTES="Idle desktop; no other heavy workload" \
  python3 scripts/benchmark_ludii.py
```

Use `--jfr` to add per-process JFR recordings; do not mix those profiled runs into unprofiled throughput statistics. Use `--thread-allocation` for a separate diagnostic run measuring allocations on the Trial-executing thread. That excludes nested AI threads and has measurement overhead.

### Analyze saved reports without rerunning benchmarks

The runner automatically writes `summary.csv` for the completed reports in the current campaign. To regenerate an analysis from existing report files without launching Gradle:

```sh
python3 scripts/benchmark_ludii.py analyze --require-repetitions 5 \
  --require-trials 50 \
  --output ludii-service/build/reports/ludii-baseline/summary.csv \
  'ludii-service/build/reports/ludii-baseline/baseline-*.json'
```

The analyzer supports schema versions 2 through 6. Schema 6 adds the resource-sample CSV reference and validates that the referenced timeline exists and is internally consistent. It derives per-run sampled RSS/CPU/free-memory summaries from that timeline. The analyzer also validates contiguous, unique global Trial indexes, unique game seeds, the declared Trial count, and complete fixed-work Trial-index/seed equivalence across worker counts within each repetition; it rejects seed drift instead of silently comparing different work. Unit tests run with `python3 -m unittest discover -s scripts/tests -v`. It groups compatible reports by workload, distribution, topology, process/slot topology, source/configuration hash, Java/Kotlin/Ludii versions, machine/container identity, relevant JVM arguments, and whether thread-allocation measurement was enabled. It reports repetition count, median/minimum/maximum, sample standard deviation, median absolute deviation, throughput coefficient of variation, per-Trial median/p95/max metrics, Trials/s/GiB, speedup versus one global slot, and parallel efficiency. Use `--require-repetitions 5 --require-trials 50` to reject under-sampled saturation groups (for fixed-work runs use a threshold appropriate to the chosen total Trial count). Do not average together different JDK/Ludii/JVM-flag/configuration groups.

## 6. What the benchmark records

### Environment and artifact identity

- Java version/vendor/VM and relevant JVM memory/GC/JFR/NMT flags.
- Exact repetition number and topology descriptor (currently `process-per-worker`, one execution slot per JVM).
- Kotlin runtime version and Ludii version.
- Ludii JAR SHA-256 and source fixture SHA-256.
- Operating system/version/architecture, CPU model, available logical processors.
- System RAM and free RAM at benchmark start/end.
- Linux cgroup v2 memory limit and CPU quota where available.
- Optional host labels (run label, power profile, AC/battery source, and notes).
- Optional Git revision and dirty marker.

### JVM phase snapshots

Each worker captures a snapshot:

1. after JVM/worker bootstrap;
2. after Ludii inspection and configured-game preparation;
3. after warm-up;
4. after measured execution.

Each snapshot includes heap used/committed, non-heap used, per-memory-pool usage (including Metaspace/CodeHeap pools where exposed), process RSS where available, process CPU time, loaded class count, live thread count, peak thread count, and total started thread count. These phases help distinguish the baseline JVM footprint from game preparation and warm-up effects.

The coordinator starts its sampler before launching worker JVMs. Every 50 ms it samples aggregate worker RSS, each live worker's RSS/PID, system CPU load, and free system memory throughout bootstrap, preflight, warm-up, measured execution, and shutdown. The resource timeline CSV includes `liveProcessCount` and `rssAvailableProcessCount` for every sample. `aggregateResidentSetBytes` is populated only when RSS is available for every live worker in that sample; partial sums are left blank rather than reported as a misleading aggregate peak. The report includes sampled peak aggregate RSS, summed per-process RSS high-water marks (not a simultaneous peak), average/peak sampled system CPU load, and minimum sampled system free memory. Cgroup limits and CPU quotas are recorded where available. RSS and the 50 ms timeline remain sampled measurements and can miss brief peaks; use per-process `VmHWM` and dedicated NMT/JFR runs as complementary evidence.

### Measured execution

- per-Trial stable global index, game seed, playout seed, and requested agent seeds;
- wall duration at nanosecond precision, plus millisecond convenience field;
- current execution-thread CPU time per Trial, where the JVM permits it; process CPU time captures nested agent threads too;
- optional allocated bytes on the executing thread (opt-in diagnostic only; nested AI-thread allocations are excluded);
- per-Trial phase timings: source materialization, game preparation/compilation, request validation, Context/Trial initialization, agent initialization, playback, result mapping, agent cleanup, and unattributed overhead (including source cleanup and measurement gaps);
- Trial wall duration and Ludii playback duration;
- setup/playout move counts and termination (`completed` or `truncated`);
- worker p50/p95 and aggregate p50/p95/p99 Trial duration;
- phase-duration totals per report and per-Trial phase values in the CSV;
- measured and end-to-end Trials/s;
- process CPU time delta and estimated average CPU cores consumed;
- heap before/after each Trial, heap-pool high-water per Trial (current single-slot topology), heap after run, heap maximum, approximate peak heap usage, GC count/time, class-load/unload deltas, and thread counts;
- current and high-water per-process RSS;
- peak sampled aggregate worker RSS.

Aggregate process CPU time divided by the common measured wall-clock interval estimates how many CPU cores the worker processes consumed on average. It is not the same as system-wide CPU utilization. Host CPU load at the beginning/end is only contextual metadata.

RSS sampling uses `/proc` at the configured interval. Samples can miss short peaks. The sum of independent worker `VmHWM` values is not a simultaneous aggregate peak. The sampled aggregate RSS is the preferred comparable metric when available.

## 7. Output files and schema

Each run writes:

- `baseline-<workload>-<workers>workers-<distribution>-<timestamp>.json` — schema version 6 report, workload/configuration hashes, topology, environment, JVM phase snapshots, phase totals, throughput, resource accounting, optional thread-allocation measurement status, and worker summaries.
- `trials-<workload>-<workers>workers-<distribution>-<timestamp>.csv` — one row per measured Trial, including worker, global Trial identity, all requested seeds, nanosecond wall/thread-CPU time, phase durations, moves, and termination.
- `resources-<workload>-<workers>workers-<distribution>-<timestamp>.csv` — 50 ms resource timeline from before worker startup through shutdown, including aggregate and per-process RSS, live-process/RSS sample counts, system free memory, and system CPU load.
- per-worker stdout/stderr logs;
- per-worker JFR files when `--jfr` is enabled;
- a resumable campaign manifest at `.benchmark-runs/<configuration-fingerprint>/manifest.json`;
- a per-attempt Gradle log for every matrix point;
- `summary.csv` containing the aggregate for completed points in the campaign.

The analyzer is a subcommand of the same Python entry point. To aggregate saved reports without running any benchmark:

```sh
python3 scripts/benchmark_ludii.py analyze --require-repetitions 5 \
  ludii-service/build/reports/ludii-baseline/baseline-*.json
```

Optionally write the summary to a CSV file:

```sh
python3 scripts/benchmark_ludii.py analyze --output baseline-summary.csv \
  ludii-service/build/reports/ludii-baseline/baseline-*.json
```

The analyzer supports schema versions 2 through 6. Schema 6 adds the resource-sample CSV reference and validates that the referenced timeline exists and is internally consistent. It derives per-run sampled RSS/CPU/free-memory summaries from that timeline. The analyzer also validates contiguous, unique global Trial indexes, unique game seeds, the declared Trial count, and complete fixed-work Trial-index/seed equivalence across worker counts within each repetition; it rejects seed drift instead of silently comparing different work. Unit tests run with `python3 -m unittest discover -s scripts/tests -v`. It groups compatible reports by workload, distribution, topology, process/slot topology, source/configuration hash, Java/Kotlin/Ludii versions, machine/container identity, relevant JVM arguments, and whether thread-allocation measurement was enabled. It reports repetition count, median/minimum/maximum, sample standard deviation, median absolute deviation, throughput coefficient of variation, per-Trial median/p95/max metrics, Trials/s/GiB, speedup versus one global slot, and parallel efficiency. Use `--require-repetitions 5 --require-trials 50` to reject under-sampled saturation groups (for fixed-work runs use a threshold appropriate to the chosen total Trial count). Do not average together different JDK/Ludii/JVM-flag/configuration groups.

## 8. Profiling

For targeted allocation, GC, thread, and hotspot profiling, add `--jfr` to a benchmark point. Each JVM writes its own recording. JFR changes overhead; do not mix profiled runs with unprofiled performance repetitions.

Native Memory Tracking is not enabled by default. For a dedicated run:

```sh
JAVA_TOOL_OPTIONS="-XX:NativeMemoryTracking=summary" \
  python3 scripts/benchmark_ludii.py --workloads hex-uct --worker-counts 1 --repetitions 1
```

Capture `jcmd <pid> VM.native_memory summary` while the process is alive. NMT has overhead and does not account for every native allocation. Use it for targeted diagnostics, not the primary throughput matrix.

## 9. Completed saturation campaign (2026-12-13)


The campaign `4bc9ef6d2288e127` completed all **135 benchmark points**: nine workloads × three worker counts (1/2/4) × five repetitions. Every point completed on its first attempt; the 27 workload/worker groups each contain five repetitions. At 50 measured Trials per worker, this represents **15,750 measured Trials** across the campaign. The saved reports were revalidated with `--require-repetitions 5 --require-trials 50`; the analyzer produced 27 comparable groups. No rerun is needed to reproduce the aggregate from the saved JSON reports.

**Experiment boundaries.** This was a `saturation` distribution only. Each worker executed 50 Trials, so total measured work per repetition increased from 50 to 100 to 200 Trials as worker count increased. The topology was `process-per-worker` (`jvmShardCount = workerCount`, `executionSlotsPerJvm = 1`). This is a repeated throughput/resource-pressure baseline, **not** a fixed-work speedup comparison and **not** a test of concurrent Trials inside one JVM.

### 9.1 Environment and provenance

| Property | Recorded value |
| --- | --- |
| Campaign / timestamp | `4bc9ef6d2288e127`; 2026-12-13 18:31:12 UTC |
| JDK / Kotlin / Ludii | Java 25.0.5.1 / Kotlin 2.5.0 / unmodified Ludii 1.3.14 |
| Host | AMD Ryzen 5 5600G; 12 logical processors; Linux 7.3.8 fc45 x86_64 |
| Physical memory | 32,884,604,928 bytes (30.62 GiB) |
| cgroup limits | CPU quota and memory limit were both reported as unavailable/null |
| Benchmark configuration | saturation; 1/2/4 workers; 5 repetitions; 50 measured Trials/worker; 5 warm-ups/worker |
| Workloads | Tic-Tac-Toe Random, Tic-Tac-Toe UCT, Gavalata Random, Hex Random, Hex UCT, Minesweeper Random, Rock-Paper-Scissors simultaneous, Bajr Default, Fox and Geese Default |
| JVM/profiling flags | No explicit JVM memory/profiling arguments; JFR disabled; thread-allocation recording disabled |
| Git provenance | Benchmark metadata records commit `3ae3d61a99c7d4f0b10cc7f5a880566fe2413d67` and `gitWorkingTreeDirty = true`; four key benchmark/execution source-file hashes match the supplied source archive |

In the Hex UCT four-worker runs, median minimum system-free memory was about 0.57 GiB, with one repetition reaching about 0.22 GiB. One representative run started with about 4.55 GiB free, reached about 0.22 GiB during measurement, and ended with about 5.70 GiB free. Host state and free-memory headroom should therefore be treated as part of the result, not as a clean, idle-machine guarantee.

### 9.2 Measured throughput and aggregate worker RSS

The table reports median measured-phase throughput in Trials/second and median peak sampled aggregate worker RSS across the five repetitions. RSS is process resident memory, not heap usage. The measured phase excludes JVM startup and warm-up.

| Workload | Throughput 1 / 2 / 4 workers (Trials/s) | Peak aggregate RSS 1 / 2 / 4 workers (GiB) |
| --- | ---: | ---: |
| Tic-Tac-Toe Random | 74.52 / 105.15 / 102.93 | 0.42 / 0.84 / 1.66 |
| Tic-Tac-Toe UCT | 55.37 / 74.52 / 62.44 | 0.47 / 0.93 / 2.16 |
| Gavalata Random | 19.37 / 28.38 / 30.35 | 0.62 / 1.21 / 2.94 |
| Hex Random | 6.89 / 12.26 / 16.57 | 0.90 / 1.83 / 3.98 |
| Hex UCT | 2.25 / 4.36 / 7.58 | 1.15 / 2.33 / 5.13 |
| Minesweeper Random | 10.71 / 18.23 / 24.88 | 0.66 / 1.62 / 3.89 |
| Rock-Paper-Scissors simultaneous | 53.02 / 63.86 / 63.96 | 0.46 / 0.96 / 1.88 |
| Bajr Default | 19.87 / 28.81 / 28.37 | 0.60 / 1.19 / 2.95 |
| Fox and Geese Default | 18.23 / 26.00 / 27.73 | 0.61 / 1.21 / 2.78 |

From two to four workers, throughput rose materially for Hex Random (+35.1%), Hex UCT (+73.8%), and Minesweeper Random (+36.5%). Gavalata (+6.9%) and Fox and Geese (+6.6%) improved modestly. Tic-Tac-Toe Random (-2.1%), Tic-Tac-Toe UCT (-16.2%), and Bajr (-1.5%) regressed; Rock-Paper-Scissors was effectively flat (+0.2%). Across all nine workloads, peak aggregate RSS grew by approximately 1.95×–2.49× from two to four workers.

Four workers increased p95 Trial duration in **every** workload:

| Workload | p95 at 2 workers | p95 at 4 workers |
| --- | ---: | ---: |
| Tic-Tac-Toe Random | 26.2 ms | 58.9 ms |
| Tic-Tac-Toe UCT | 36.5 ms | 93.9 ms |
| Gavalata Random | 106.1 ms | 226.3 ms |
| Hex Random | 254.6 ms | 487.4 ms |
| Hex UCT | 487.1 ms | 653.7 ms |
| Minesweeper Random | 201.4 ms | 332.7 ms |
| Rock-Paper-Scissors simultaneous | 46.3 ms | 97.7 ms |
| Bajr Default | 107.6 ms | 218.3 ms |
| Fox and Geese Default | 108.0 ms | 235.6 ms |

Higher aggregate throughput therefore came with worse per-Trial tail latency and increased resource consumption.

Four-worker host free-memory minima, aggregated across the five repetitions:

| Workload | Median of per-run minimum free memory | Lowest minimum across repetitions |
| --- | ---: | ---: |
| Bajr Default | 2.89 GiB | 2.80 GiB |
| Fox and Geese Default | 3.04 GiB | 2.92 GiB |
| Gavalata Random | 2.21 GiB | 2.07 GiB |
| Hex Random | 0.94 GiB | 0.24 GiB |
| Hex UCT | 0.57 GiB | 0.22 GiB |
| Minesweeper Random | 1.89 GiB | 1.60 GiB |
| Rock-Paper-Scissors simultaneous | 4.02 GiB | 3.89 GiB |
| Tic-Tac-Toe Random | 3.53 GiB | 3.46 GiB |
| Tic-Tac-Toe UCT | 3.75 GiB | 3.62 GiB |

These are host-level free-memory observations under the recorded machine state, not per-process limits. They show that Hex UCT and Hex Random four-worker runs approached host-memory exhaustion on this run host.

The report's process CPU-time metric includes all JVM threads, not just the Trial-executing thread. One single-worker Tic-Tac-Toe Random result reported unexpectedly high process CPU consumption (about 4.26 cores); verify CPU accounting against OS-level process/thread measurements before using it to drive an adaptive scheduler. Some resource samples near process startup/exit are partial because a worker may disappear during `/proc` sampling. The analyzer preserves completeness information and does not treat a partial worker sample as a complete aggregate RSS sample; these edge samples are a small minority and do not invalidate the repeated campaign.

In a representative Hex UCT four-worker report, the summed `GAME_PREPARATION` phase was about 34.24 seconds and summed `PLAYBACK` was about 69.95 seconds across the 200 Trials. These are accumulated per-Trial phase durations across workers, not wall-clock phase times. Game preparation is therefore a candidate for optimization, but any cache/reuse proposal must preserve per-Trial mutable `Game`/`Context`/AI isolation.
`GAME_PREPARATION` is the historical phase name in these retained reports. Current execution instrumentation separates source-metadata preparation, Option configuration, and configured Game compilation; the historical measurements and report bundles are unchanged.

### 9.3 JVM heap ceiling: an immediate resource-policy gap

Every measured worker JVM reported `Runtime.maxMemory()` of **8,225,030,144 bytes (7.66 GiB)**. The reports contain no explicit heap arguments. This is consistent with HotSpot's documented default `-XX:MaxRAMPercentage=25`, which derives a maximum heap from the memory visible to each JVM ([JDK 25 launcher documentation](https://docs.oracle.com/en/java/javase/25/docs/specs/man/java.html#-XX:MaxRAMPercentage)). The benchmark establishes the observed maximum; it does not prove which ergonomic setting produced it.

On this 30.62 GiB host, a 7.66 GiB heap ceiling for every process means four independent JVMs have a **theoretical combined maximum heap capacity of about 30.62 GiB**; twelve would represent about 91.9 GiB of aggregate configured ceilings. These sums are not actual heap use, committed memory, RSS, or a prediction that the JVMs will allocate that much. They demonstrate that per-process JVM ergonomics do not constitute a machine-wide memory budget. At the time of this campaign, the production Rust launcher supplied no explicit per-worker heap limit. The current source now passes a configurable explicit heap ceiling; this historical report contains no capped-heap runs and does not validate the current default.

A representative Hex UCT worker's sampled RSS grew from about 61 MiB after JVM bootstrap to about 338 MiB after preflight, about 995 MiB after warm-up, and about 1.34 GiB after measurement. At that final snapshot, heap used was about 298 MiB while the heap maximum remained 7.66 GiB. This illustrates why `-Xmx`, heap used/committed, and RSS must remain separate metrics. The measured UCT fixture itself is bounded (8 turns/player, 0.05 seconds/move, 200 iterations, depth 20); do not extrapolate its memory profile to unrestricted search workloads.

### 9.4 Interpretation and decision

- **Do not use logical CPU count alone to choose worker count.** Four processes improve throughput only for selected workloads; some regress or flatten, and all nine show worse p95 Trial latency.
- **Do not infer safe production process/slot limits from this campaign.** It captured the pre-guardrail process-per-worker topology with no explicit heap cap or aggregate admission. Phase 0.5 adds source-level guardrails; validation of the final policy is deferred to the post-architecture campaign in `backend-testing-redesign.md`.
- **Do not infer shared-JVM savings from aggregate RSS alone.** Some runtime/class-loading cost may be shared by a JVM, but Trial-specific Game/Context/AI/search state remains. The current campaign measures only one Trial per JVM at a time.
- **Preserve two separate benchmark questions.** Saturation measures sustained throughput as work grows with concurrency. The completed fixed-work campaign in Section 9.5 compares the same stable Trial IDs and seeds across worker counts.
- **Keep tail latency visible.** Throughput by itself hides the observed p95 regressions.

The complete report bundle contains the per-run JSON, Trial CSVs, logs, resource timelines, manifest, and aggregated `summary.csv`, under campaign fingerprint `4bc9ef6d2288e127`. It was supplied separately from the source archive; the repository contains the harness and analysis procedure, not those generated report files. See [the redesign RFC](backend-execution-redesign.md) for how the findings change the implementation sequence.

## 9.5 Completed fixed-work campaign — 2026-12-13

The supplied `fixed-work-results.zip` contains a complete campaign for all nine workloads at 1, 2, and 4 process-per-worker JVMs, with five repetitions and 120 measured Trials per run (135 points; 16,200 measured Trials). Five warm-up Trials were requested per worker. All 135 points completed; one point required a retry and its final attempt completed. The campaign manifest records a clean source tree at commit `004dbb1c37abbcd85453f518a321c501842c2fc4`, seed base `20261213`, JDK `25.0.5.1`, Kotlin `2.5.0`, and unmodified Ludii `1.3.14`.

The recorded host was Linux `7.3.8-300.fc45.x86_64`, AMD Ryzen 5 5600G, 12 available processors, with the `performance` CPU governor. No cgroup memory/CPU limits, power profile, or power source were recorded. The campaign supplied no explicit JVM memory/profiling arguments: each worker reported an 8,225,030,144-byte (7.66 GiB) maximum heap. This campaign therefore does **not** validate the Phase 0.5 `-Xmx1536m` setting or memory-admission policy.

### Median full-run wall duration

The following values are the median `wallDurationMilliseconds` across five repetitions, in seconds. This interval includes process startup, preflight, warm-up, and measured execution; it is useful as a full-run completion measure but should be read separately from the steady measured-execution interval.

| Workload | 1 JVM | 2 JVMs | 4 JVMs |
| --- | ---: | ---: | ---: |
| Bajr Default | 6.837 | 6.139 | 8.137 |
| Fox and Geese Default | 7.390 | 6.798 | 8.925 |
| Gavalata Random | 6.837 | 6.240 | 8.749 |
| Hex Random | 18.514 | 12.607 | 13.610 |
| Hex UCT | 57.737 | 33.002 | 24.983 |
| Minesweeper Random | 12.852 | 9.447 | 10.803 |
| Rock-Paper-Scissors Simultaneous | 3.181 | 3.132 | 4.811 |
| Tic-Tac-Toe Random | 2.579 | 2.531 | 3.408 |
| Tic-Tac-Toe UCT | 3.381 | 3.235 | 4.510 |

Across the nine workloads, the geometric mean of per-workload speedup calculated from full-run wall duration was **1.045× for 2 JVMs** and **0.750× for 4 JVMs**, relative to 1 JVM. The corresponding geometric means using only the common measured-execution interval were **1.242×** and **0.970×**. These are different metrics: process startup/warm-up overhead affects the former, while the latter isolates the measured Trial batch. Preserve both when interpreting this historical campaign; do not collapse them into one speedup number.

The median across workload-level median resource values was approximately 0.73/1.24/2.40 GiB peak sampled aggregate worker RSS for 1/2/4 JVMs, respectively. The corresponding median workload p95 Trial durations were approximately 61/105/251 ms. The workload results are heterogeneous: Hex UCT benefits strongly from four processes, while several short workloads regress. There is no universal worker-count optimum in this campaign.

The summary report and manifest are the source of truth for full precision and all additional metrics. The report bundle is supplied separately from the repository; retain the original ZIP with the other campaign artifacts.

## 10. Frozen legacy runner — reference only

The commands and schema-6 procedures in Sections 4–9 describe how the historical process-per-worker reports were produced. They are retained for auditability and analysis of existing artifacts only. **Do not run another saturation, fixed-work, JFR, NMT, thread-allocation, or capped-heap campaign using this legacy topology merely to satisfy the old Phase 0/0.5 checklist.** No further benchmark data from an architecture that is being replaced is required.

The final architecture will receive a new testing and measurement system with a new schema, production Rust-to-Kotlin execution path, exact per-JVM concurrency traces, resource/admission validation, fault/lifecycle coverage, and separate fixed-work/saturation campaigns. The complete deferred specification and run order are in [backend-testing-redesign.md](backend-testing-redesign.md). It is a Phase 6 deliverable and may be implemented/run only after Phases 2–5 are complete and frozen.

Existing process-per-worker results remain useful for historical comparison and smoke-workload selection. They do not certify Ludii concurrent safety, same-JVM overlap, current heap settings, Rust RPC/persistence costs, or the final application topology.
