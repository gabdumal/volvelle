# Backend execution baseline and benchmark protocol

This document defines the repeatable benchmark used to characterize the existing process-per-worker architecture and compare future concurrency topologies. The benchmark is diagnostic: it does not change production execution behavior and does not prove that Ludii is safe for concurrent Trials in one JVM. The 2026-12-13 five-repetition saturation campaign is complete and recorded below. Fixed-work comparisons and separate JFR/Native Memory Tracking/thread-allocation diagnostics remain outstanding; these are required before selecting a production topology or enabling same-JVM multi-slot execution. A one-slot coroutine/lifecycle foundation may proceed without claiming that those later gates have passed.

## 1. Purpose and boundaries

The current harness launches one independent JVM per benchmark worker. Each JVM reuses its Ludii runtime but executes one Trial at a time. It invokes the production Kotlin `ExecutorOfLudiiTrial` directly and measures source materialization/loading, Context/Trial initialization, agent construction, playback, result mapping, and cleanup. The completed saturation campaign validates this baseline on one recorded host; it does not establish fixed-work speedup or multi-slot JVM safety.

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

### 9.3 JVM heap ceiling: an immediate resource-policy gap

Every measured worker JVM reported `Runtime.maxMemory()` of **8,225,030,144 bytes (7.66 GiB)**. The reports contain no explicit heap arguments. This is consistent with HotSpot's documented default `-XX:MaxRAMPercentage=25`, which derives a maximum heap from the memory visible to each JVM ([JDK 25 launcher documentation](https://docs.oracle.com/en/java/javase/25/docs/specs/man/java.html#-XX:MaxRAMPercentage)). The benchmark establishes the observed maximum; it does not prove which ergonomic setting produced it.

On this 30.62 GiB host, a 7.66 GiB heap ceiling for every process means four independent JVMs have a **theoretical combined maximum heap capacity of about 30.62 GiB**; twelve would represent about 91.9 GiB of aggregate configured ceilings. These sums are not actual heap use, committed memory, RSS, or a prediction that the JVMs will allocate that much. They demonstrate that per-process JVM ergonomics do not constitute a machine-wide memory budget. At the time of this campaign, the production Rust launcher supplied no explicit per-worker heap limit. The current source now passes a configurable explicit heap ceiling; this historical report contains no capped-heap runs and does not validate the current default.

A representative Hex UCT worker's sampled RSS grew from about 61 MiB after JVM bootstrap to about 338 MiB after preflight, about 995 MiB after warm-up, and about 1.34 GiB after measurement. At that final snapshot, heap used was about 298 MiB while the heap maximum remained 7.66 GiB. This illustrates why `-Xmx`, heap used/committed, and RSS must remain separate metrics. The measured UCT fixture itself is bounded (8 turns/player, 0.05 seconds/move, 200 iterations, depth 20); do not extrapolate its memory profile to unrestricted search workloads.

### 9.4 Interpretation and decision

- **Do not use logical CPU count alone to choose worker count.** Four processes improve throughput only for selected workloads; some regress or flatten, and all nine show worse p95 Trial latency.
- **Do not increase production process/slot limits without validating the global memory policy.** This campaign captured the pre-guardrail CPU-derived worker preference with no explicit heap cap or aggregate admission; Phase 0.5 now adds source-level guardrails, but their capped-heap benchmark and stress exit criteria remain open.
- **Do not infer shared-JVM savings from aggregate RSS alone.** Some runtime/class-loading cost may be shared by a JVM, but Trial-specific Game/Context/AI/search state remains. The current campaign measures only one Trial per JVM at a time.
- **Preserve two separate benchmark questions.** Saturation measures sustained throughput as work grows with concurrency. Fixed-work must measure completion time for the same stable Trial IDs and seeds at every worker count.
- **Keep tail latency visible.** Throughput by itself hides the observed p95 regressions.

The complete report bundle contains the per-run JSON, Trial CSVs, logs, resource timelines, manifest, and aggregated `summary.csv`, under campaign fingerprint `4bc9ef6d2288e127`. It was supplied separately from the source archive; the repository contains the harness and analysis procedure, not those generated report files. See [the redesign RFC](backend-execution-redesign.md) for how the findings change the implementation sequence.

## 10. Phase 0 exit gate and topology comparison protocol

The repeated nine-workload saturation matrix is complete for the recorded host and process-per-worker topology. The remaining evidence below is still required before a topology is selected or shared-JVM multi-slot execution is enabled. The one-slot coroutine/lifecycle foundation can proceed in parallel because it does not change the certified execution concurrency.

### Required baseline matrix

1. **Completed:** all nine built-in workloads on the current process-per-worker topology at 1, 2, and 4 JVMs, with five unprofiled repetitions, 50 measured Trials/worker, and five warm-ups. The retained campaign and its validation are documented in [Section 9](#9-completed-saturation-campaign-2026-12-13).
2. **Outstanding:** run the `fixed-work` distribution for all nine workloads at 1, 2, and 4 global execution slots/processes, with identical total Trial counts, global Trial indexes, source/configuration hashes, and seed base at every count. A default of 120 Trials is acceptable; raise it for noisy short-duration workloads.
3. **Outstanding:** retain and validate every fixed-work JSON, Trial CSV, stdout/stderr log, Git revision/dirty state, and environment label.
4. Analyze fixed-work reports with `--require-repetitions 5`; use `--require-trials` to enforce the chosen total-work minimum. The saturation bundle has already passed `--require-repetitions 5 --require-trials 50`.

### Diagnostic profiles

- **Outstanding:** run JFR separately for the two highest-memory and two most CPU-intensive workloads.
- **Outstanding:** run Native Memory Tracking separately (for example `-XX:NativeMemoryTracking=summary`) and collect `jcmd <pid> VM.native_memory summary` while each worker is alive.
- **Outstanding:** run one thread-allocation diagnostic matrix with `RECORD_THREAD_ALLOCATIONS=1`; keep it separate from unprofiled performance results.
- Record CPU governor, power mode, AC/battery state, competing workloads, and OS/cgroup constraints through the benchmark metadata variables and report fields. The campaign did record Linux host identity and 12 logical processors, but both cgroup limits were null and no power profile/source was recorded.
- Do not run 8/12 JVM stress points on an unconstrained desktop. Any high-concurrency stress run requires a known cgroup/process memory limit, an abort threshold, and available host headroom.

### Benchmark evidence required before choosing a topology

- **Work-completion comparison:** fixed-work completion time for identical stable Trial IDs/seeds, interpreted alongside the already-completed saturation-throughput results.
- **Scaling:** speedup and parallel efficiency versus one execution slot; median, p95/p99, and coefficient of variation across repetitions.
- **Memory:** per-JVM phase snapshots, heap used/committed/max, memory-pool peaks, sampled per-process and aggregate RSS timeline, per-process VmHWM, and native-memory profiles for selected workloads.
- **CPU:** process CPU-time delta, execution-thread CPU time, aggregate CPU cores, system CPU load, cgroup quota, and optional per-thread allocated bytes.
- **GC and runtime:** collection count/time, class loading/unloading, thread counts, and time-to-ready/preflight/warm-up.
- **Preparation:** source materialization, configuration/compilation, request validation, Context/Trial initialization, agent initialization, playback, result mapping, and cleanup timings.
- **Correctness:** no missing/duplicate Trial indexes, unique stable seeds, valid outcome associations, and consistent source/configuration/Ludii hashes.
- **Host state:** CPU model/governor, power source/profile, system RAM/free RAM, cgroup CPU/memory limits, and run notes.

### Statistical interpretation

- Treat each repetition—not each Trial—as the independent performance sample for throughput and peak process memory. Trials within one JVM run share runtime state and are not independent process-level memory samples.
- Report median, minimum, maximum, sample standard deviation, median absolute deviation, and coefficient of variation across repetitions. Keep per-Trial p50/p95/p99 distributions as secondary detail.
- Five repetitions are the minimum screening gate. For close topology decisions, noisy workloads, or short games, collect at least ten repetitions and increase measured Trial counts until the coefficient of variation is acceptably low (target below 5% for throughput where practical).
- Keep saturation and fixed-work results separate. Saturation answers how much throughput a topology sustains as work increases. Fixed-work answers how long the same seeded Trial set takes to finish.
- Never compare reports with different JDK, Ludii JAR hash, game/configuration hash, JVM flags, agent settings, power profile, or host/container limits as though they were the same experimental condition.

### Additional metrics required once coroutine concurrency exists

The current process-per-worker harness cannot supply these metrics. Add them to the shared-JVM/sharded-JVM benchmark driver before comparing those topologies. This is a required benchmark feature, not an optional observability enhancement. The first multi-slot benchmark report must use a new schema version (schema 7 or later) and retain a machine-readable event trace alongside the summary JSON and resource timeline.

#### Per-JVM concurrency event trace

Write one append-only JSONL or CSV event trace per JVM shard. Every event must include:

- monotonically increasing sequence number within the process;
- process ID, shard ID, and execution-slot ID;
- request ID, stable Trial ID, and global Trial index (the seed remains in the Trial result record and joins by Trial identity);
- event type and optional execution phase/outcome;
- a monotonic timestamp measured by `System.nanoTime()` relative to that JVM's trace origin;
- wall-clock timestamp for approximate cross-process correlation only (never use wall-clock time to derive precise intra-process durations).

Required events are `request_received`, `admission_accepted`, `admission_rejected`, `execution_started`, `phase_started`, `phase_finished`, `cancellation_requested`, `execution_completed`, `execution_failed`, `execution_cancelled`, `response_completed`, and `slot_released`. Events that do not apply to an outcome may be absent, but every accepted request must have exactly one terminal execution event and exactly one slot-release event. A rejected request must never emit `execution_started` or consume an execution slot.

The benchmark must derive, from `execution_started`/terminal-event pairs, the exact active-Trial concurrency histogram for each JVM: time spent at concurrency 0, 1, 2, …, maximum simultaneous Trials, and time-weighted mean concurrency. Report admission delay (`request_received` → `admission_accepted`), dispatcher/start delay (`admission_accepted` → `execution_started`), execution duration, and response-completion delay. Validate event sequence ordering, matching request/Trial identities, no duplicate starts/terminal events, no negative durations, and no slot release before terminal completion. The trace uses one monotonic clock per JVM, so same-JVM overlap is exact. Do not calculate exact global overlap by comparing `System.nanoTime()` values from different JVMs; use Rust's own monotonic scheduling/lease ledger for global slot occupancy and keep it explicitly distinct from measured execution overlap.

At each 50 ms JVM resource sample, also record the current active-Trial count and configured slot count. This connects heap/GC/RSS samples to concurrent load. The per-JVM trace is authoritative for short overlaps that periodic sampling can miss.

#### Additional runtime and coordinator metrics

- accepted, rejected, completed, failed, and cancelled request counts;
- maximum and time-weighted average active Trial count; concurrency-level histogram and slot utilization/idle time;
- admission delay, dispatcher queue delay, execution start delay, execution duration, and response completion delay;
- Rust coordinator schedule/send/response/persist timestamps and request-ID correlation; derive global scheduled-slot occupancy from Rust's own monotonic clock;
- per-process CPU time at whole-measurement scope (per-Trial process CPU deltas overlap and must not be summed when Trials execute concurrently);
- per-Trial executing-thread CPU and optional allocated bytes, with nested AI-thread work explicitly excluded from those per-thread measures;
- JVM-wide heap/GC/memory-pool high-water marks measured over the entire concurrent interval. Do not reset heap-pool high-water counters independently per Trial in a shared JVM because concurrent resets corrupt attribution;
- per-process and aggregate RSS, peak thread count, thread growth, class loading, and cache hit/miss/eviction/retained-size metrics;
- nested AI thread counts and configured search parallelism;
- RPC request-ID correlation, out-of-order response correctness, backpressure/rejection behavior, and scheduler-to-worker timing.

The concurrency driver must prove that the requested number of Trials actually overlapped in the same JVM. A multi-process run is not a substitute for shared-JVM concurrency. The event instrumentation—not periodic sampling alone—must demonstrate the requested overlap.

### Topologies to compare after implementation

- `process-per-worker`: N JVMs × one Trial slot (current reference).
- `single-jvm-dedicated-dispatcher`: one JVM × N coroutine execution slots on the owned fixed-size dispatcher.
- `single-jvm-default-limited`: one JVM × N slots using `Dispatchers.Default.limitedParallelism(N)` as a comparison only.
- `sharded-jvm-dedicated-dispatcher`: P JVM shards × S slots per shard, global concurrency P×S.

Run fixed-work and saturation tests for each implemented topology with equivalent seeds, fixture hashes, JDK/Ludii artifacts, JVM flags, and machine/resource budgets. Keep JFR/NMT/allocation-instrumented runs separate from primary performance results. Do not report a topology until the benchmark driver actually runs the requested concurrent Trial count.

## 11. Limitations

- The current harness does not exercise Rust scheduling, JSON-RPC multiplexing, SQLite persistence, or Tauri UI overhead.
- The current harness does not test same-JVM concurrent Trial execution. It cannot establish Ludii thread safety. The `topology` field is currently `process-per-worker`; other topology modes are added only after the coroutine runtime and Rust slot scheduler exist.
- Each Trial receives stable, distinct game/playout/agent seed values derived from its global Trial index. The executor currently applies the game seed to the Context RNG, but current registered AI randomness is not universally controlled by Volvelle's per-agent seed fields; recording a seed does not mean Ludii consumed it.
- Peak RSS is sampled and can miss short-lived peaks; heap and RSS are different measurements.
- Cgroup v2 metadata is best-effort; cgroup v1 and non-Linux hosts may return null.
- JFR and NMT runs have extra overhead; keep them separate from primary performance repetitions.
- A one-repetition run or 20-Trial profile is exploratory, not adequate for final topology selection. The superseded historical six-workload exploratory run is not used as the current baseline; the five-repetition 2026-12-13 saturation campaign is the current repeated reference, with fixed-work and diagnostic evidence still outstanding.
- Phase timings are adapter-observed timings; `UNATTRIBUTED_OVERHEAD` includes loader cleanup and any work not assigned to a named phase. The observer is disabled in normal production executor instances.
