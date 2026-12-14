# Backend execution baseline — historical process-per-worker reference

This document is an archival record of two completed benchmark campaigns from the earlier process-per-worker execution architecture. The executable benchmark runner, schema-version compatibility reader, report adoption code, and their tests have been removed. These measurements are preserved as historical evidence only; they are not acceptance gates and must not be used to choose the current process/slot topology or claim same-JVM safety.

The old reports were produced by a Kotlin benchmark application coordinated by a Python matrix runner. That implementation is intentionally no longer part of the repository. Do not recreate or extend it. The replacement validation and measurement system is specified in [Post-Architecture Testing, Benchmark, and Diagnostics Redesign](backend-testing-redesign.md) and belongs to Phase 6 after the architecture freeze.

## 1. Historical experiment boundaries

The historical harness launched one independent JVM per benchmark worker. Each JVM reused its Ludii runtime but executed one Trial at a time. It invoked the Kotlin Ludii executor directly and did not include Rust scheduling, production JSON-RPC multiplexing, SQLite persistence, Tauri events, or frontend rendering. Ludii 1.3.14 was used as an unmodified dependency.

The two campaign modes answered different questions:

- **Saturation:** each worker executed the same number of measured Trials, so total work grew with worker count. This measured throughput and resource pressure.
- **Fixed work:** every process-count point executed the same measured Trial count and stable Trial identities. This measured completion time for equivalent work.

The historical workload set comprised Tic-Tac-Toe Random, Tic-Tac-Toe UCT, Gavalata Random, Hex Random, Hex UCT, Minesweeper Random, Rock-Paper-Scissors simultaneous, Bajr Default, and Fox and Geese Default. The source archive did not include the separately supplied raw report bundle. The tables below preserve the reviewed aggregate results and recorded environment metadata.

The historical report format included fields that are not part of Volvelle's current execution contract, including unused playout/per-agent seed values and a report schema marker. Those fields describe the old harness and are not current reproducibility guarantees or application API requirements.

## 2. Completed saturation campaign (2026-12-13)


The campaign `4bc9ef6d2288e127` completed all **135 benchmark points**: nine workloads × three worker counts (1/2/4) × five repetitions. Every point completed on its first attempt; the 27 workload/worker groups each contain five repetitions. At 50 measured Trials per worker, this represents **15,750 measured Trials** across the campaign. The saved reports were revalidated with `--require-repetitions 5 --require-trials 50`; the analyzer produced 27 comparable groups. No rerun is needed to reproduce the aggregate from the saved JSON reports.

**Experiment boundaries.** This was a `saturation` distribution only. Each worker executed 50 Trials, so total measured work per repetition increased from 50 to 100 to 200 Trials as worker count increased. The topology was `process-per-worker` (`jvmShardCount = workerCount`, `executionSlotsPerJvm = 1`). This is a repeated throughput/resource-pressure baseline, **not** a fixed-work speedup comparison and **not** a test of concurrent Trials inside one JVM.

### 2.1 Environment and provenance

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

### 2.2 Measured throughput and aggregate worker RSS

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

### 2.3 JVM heap ceiling: an immediate resource-policy gap

Every measured worker JVM reported `Runtime.maxMemory()` of **8,225,030,144 bytes (7.66 GiB)**. The reports contain no explicit heap arguments. This is consistent with HotSpot's documented default `-XX:MaxRAMPercentage=25`, which derives a maximum heap from the memory visible to each JVM ([JDK 25 launcher documentation](https://docs.oracle.com/en/java/javase/25/docs/specs/man/java.html#-XX:MaxRAMPercentage)). The benchmark establishes the observed maximum; it does not prove which ergonomic setting produced it.

On this 30.62 GiB host, a 7.66 GiB heap ceiling for every process means four independent JVMs have a **theoretical combined maximum heap capacity of about 30.62 GiB**; twelve would represent about 91.9 GiB of aggregate configured ceilings. These sums are not actual heap use, committed memory, RSS, or a prediction that the JVMs will allocate that much. They demonstrate that per-process JVM ergonomics do not constitute a machine-wide memory budget. At the time of this campaign, the production Rust launcher supplied no explicit per-worker heap limit. The current source now passes a configurable explicit heap ceiling; this historical report contains no capped-heap runs and does not validate the current default.

A representative Hex UCT worker's sampled RSS grew from about 61 MiB after JVM bootstrap to about 338 MiB after preflight, about 995 MiB after warm-up, and about 1.34 GiB after measurement. At that final snapshot, heap used was about 298 MiB while the heap maximum remained 7.66 GiB. This illustrates why `-Xmx`, heap used/committed, and RSS must remain separate metrics. The measured UCT fixture itself is bounded (8 turns/player, 0.05 seconds/move, 200 iterations, depth 20); do not extrapolate its memory profile to unrestricted search workloads.

### 2.4 Interpretation and decision

- **Do not use logical CPU count alone to choose worker count.** Four processes improve throughput only for selected workloads; some regress or flatten, and all nine show worse p95 Trial latency.
- **Do not infer safe production process/slot limits from this campaign.** It captured the pre-guardrail process-per-worker topology with no explicit heap cap or aggregate admission. Phase 0.5 adds source-level guardrails; validation of the final policy is deferred to the post-architecture campaign in `backend-testing-redesign.md`.
- **Do not infer shared-JVM savings from aggregate RSS alone.** Some runtime/class-loading cost may be shared by a JVM, but Trial-specific Game/Context/AI/search state remains. The current campaign measures only one Trial per JVM at a time.
- **Preserve two separate benchmark questions.** Saturation measures sustained throughput as work grows with concurrency. The completed fixed-work campaign in Section 9.5 compares the same stable Trial IDs and seeds across worker counts.
- **Keep tail latency visible.** Throughput by itself hides the observed p95 regressions.

The complete report bundle contained the per-run JSON, Trial CSVs, logs, resource timelines, manifest, and aggregated `summary.csv`, under campaign fingerprint `4bc9ef6d2288e127`. It was supplied separately from the source archive; only the reviewed measurements and methodology are retained here. See [the redesign RFC](backend-execution-redesign.md) for the current implementation sequence.

## 3. Completed fixed-work campaign — 2026-12-13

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

The summary report and manifest were the source of truth for full precision and all additional metrics. The report bundle was supplied separately from the repository; retain the original ZIP with the other campaign artifacts.

## 4. Interpretation for current work

The historical evidence supports two durable conclusions: process count and logical execution concurrency are different resource dimensions, and higher throughput can come with materially worse Trial tail latency and memory pressure. It does not certify current resource admission, preparation reuse, same-JVM concurrency, or the production Rust/Kotlin lifecycle.

Use the current architecture and [Phase 6 validation specification](backend-testing-redesign.md) for all new correctness, concurrency, resource, and performance claims. The legacy runner is deleted; no command in this document is intended to be executable.
