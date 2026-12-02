# **Simulation Queue and Parallel Trial Execution — Implementation Roadmap**

## **1. Objective**

Replace the current per-simulation sequential execution model with a **persistent FIFO simulation queue backed by a reusable pool of isolated JVM workers**.

The target architecture has two scheduling levels:

1. **Simulation scheduling:** Only one simulation can be active at a time. Other simulations wait in a persistent FIFO queue.
2. **Trial scheduling:** The active simulation dispatches multiple trials concurrently to available JVM workers.

Each worker executes one trial at a time. Workers are reused across trials and simulations.

The Ludii JAR must not be modified. All integration behavior must be implemented around its public APIs.

## **2. Target architecture**

```
Simulation creation
       |
       v
Persistent FIFO simulation queue
       |
       v
Global simulation scheduler
       |
       v
Acquire exclusive execution lease
       |
       v
One active simulation
       |
       v
Parallel trial dispatcher
       |
       v
Reusable JVM worker pool
       |
       +----------+----------+
       |          |          |
       v          v          v
    Worker 1   Worker 2   Worker N
       |          |          |
       v          v          v
    Trial 1    Trial 2    Trial N
       |          |          |
       +----------+----------+
                  |
                  v
        Persist results and
        replenish free slots
                  |
                  v
        All trials resolved?
             /       \
           No         Yes
           |           |
           v           v
       Dispatch    Release lease
       next trial       |
                       v
                 Next simulation
```

### **Concurrency and parallelism**

These terms must remain distinct throughout implementation, documentation, logging and tests.

| Concept           | Definition                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| Concurrent trials | Multiple trial executions are in flight simultaneously, with overlapping execution lifetimes.                     |
| Parallel trials   | Multiple trials are physically executing simultaneously on separate worker processes and available CPU resources. |
| Worker capacity   | Maximum number of simultaneous trial executions.                                                                  |
| Simulation queue  | Serializes simulations: trials from different simulations must not overlap.                                       |

A concurrency test proves execution overlap. It does not, by itself, prove simultaneous CPU execution. Real multi-process integration tests and benchmarks are required to evaluate parallelism and throughput.

## **3. Architectural decisions**

| Concern                   | Decision                            |
| ------------------------- | ----------------------------------- |
| Active simulations        | Exactly one                         |
| Simulation queue          | Persistent FIFO                     |
| Trial scheduling          | Concurrent within active simulation |
| Trial execution           | Parallel across JVM workers         |
| Worker pool               | Bounded and reusable                |
| Initial worker count      | 2                                   |
| Configurable worker count | 1–8                                 |
| Trials per worker         | 1                                   |
| Worker startup            | Lazy                                |
| Transport                 | Content-Length JSON-RPC             |
| Database redesign         | Edit `003_simulations.sql` directly |
| Ludii JAR                 | Never modify                        |

### **Seeds**

Every intentionally created simulation receives a new master seed generated using the operating system's random generator.

Trial child seeds are derived deterministically from the master seed, trial identity and random-stream purpose.

Seed derivation must not depend on worker identity, scheduling order or completion time.

The GUI does not expose a seed or reproducibility option. Exact reproducibility is not guaranteed because some stock Ludii agents use uncontrolled random sources.

### **Player-to-agent assignments**

Each Ludii player position receives an explicit agent assignment.

The same algorithm may be assigned to multiple players, but each position must receive a separate agent instance.

Assignments remain fixed across trials. Ludii determines the initial player and turn progression. Volvelle must not override these rules.

### **Identical configurations**

Identical configurations represent independent experimental runs.

They must receive different simulation IDs and independently generated master seeds. Do not deduplicate simulations by configuration fingerprint or seed.

Request idempotency for network retries is separate from intentional repeated creation.

# **4. Implementation milestones**

## **Milestone 1 — Simulation domain and database redesign**

**Objective:** Represent independent experimental runs, multiple running trials, a persistent queue and one global execution lease.

### **Work**

- Remove user-supplied seed and reproducibility selection from simulation creation.
- Generate a new OS-random master seed for every intentional creation and persist it immutably.
- Preserve versioned, deterministic per-trial child-seed derivation, independent of worker identity and execution order.
- Remove starting-player rotation.
- Keep explicit player-to-agent assignments fixed across trials.
- Permit repeated algorithms in different player slots and create distinct AI instances.
- Edit `003_simulations.sql` directly:
  - Remove the one-running-trial-per-simulation index.
  - Remove guaranteed-configuration/seed deduplication index and trigger.
  - Add persistent queue ordering.
  - Add a singleton active-simulation lease.
  - Add trial worker ownership.
- Preserve immutable simulation snapshots and stable trial identities.

### **Acceptance criteria and tests**

- Identical visible configurations create different simulation IDs and independent master seeds.
- Database permits multiple running trials within one simulation.
- Database prevents more than one simulation from owning the lease.
- Queue order survives restart and supports pause, requeue and resume.
- Trial identity uniqueness and immutable configuration remain enforced.
- Migration tests cover fresh database creation and all constraints.

## **Milestone 2 — Persistent global simulation scheduler**

**Objective:** Replace independent simulation coordinators with one application-wide FIFO scheduler.

### **Work**

- Introduce a scheduler responsible for selecting and activating simulations.
- Automatically enqueue new simulations and wake the scheduler.
- Acquire the SQLite execution lease transactionally before dispatch.
- On completion, stop, cancellation or failure:
  - Resolve active work.
  - Release the lease.
  - Activate the next queued simulation.
- Persist queue order and recover abandoned lease ownership on application startup.
- Keep paused simulations paused after restart; do not automatically resume them.

### **Acceptance criteria and tests**

- Only one simulation owns the lease.
- Simulations are activated in FIFO order.
- Concurrent create/enqueue requests cannot corrupt queue order or grant two leases.
- Completion, failure and cancellation activate the next eligible simulation.
- Queue and lease recovery work after normal and abrupt application shutdown.

## **Milestone 3 — Reusable Kotlin/JVM worker pool**

**Objective:** Provide a bounded application-wide pool of isolated, reusable JVM processes.

### **Work**

- Implement pool acquisition and release, lazy startup, health checks, timeouts, retirement, replacement and shutdown in Rust.
- Reuse healthy worker processes across trials and simulations.
- Keep one active trial per worker and one JSON-RPC peer per process.
- Keep each trial's Ludii objects and agent instances fresh.
- Never share mutable game state between requests.
- Retain the single-thread executor in each Kotlin worker initially.
- Start with a pool-size default of two and configurable range of one to eight.
- Benchmark before adjusting defaults.

### **Acceptance criteria and tests**

- Workers start only when work is dispatched.
- A worker can execute multiple sequential trial requests without state leakage.
- Distinct workers can execute separate trials simultaneously.
- A worker crash or timeout retires only that process and does not corrupt another worker's trial.
- Pool shutdown leaves no orphan processes.

## **Milestone 4 — Parallel trial dispatcher**

**Objective:** Keep all worker slots supplied with pending trials from the one active simulation.

### **Work**

- Atomically claim a pending trial and assign its worker before sending the RPC request.
- Execute trial requests outside database transactions.
- Persist each completion independently.
- Immediately dispatch the next pending trial to the freed worker.
- Support out-of-order completion while preserving stable trial numbering and deterministic seed derivation.
- Aggregate results by trial identity, not completion order.

### **Acceptance criteria and tests**

- One simulation runs up to the configured worker capacity concurrently.
- Worker slots are replenished as soon as a trial completes.
- No trial can be claimed twice or assigned to two workers.
- Multiple trials can be `running` in SQLite for the same simulation.
- Changing worker count or scheduling does not change derived trial seeds.
- Concurrency tests prove overlapping execution.
- Separate multi-process tests prove parallel execution is possible.

## **Milestone 5 — Lifecycle, cancellation and recovery**

**Objective:** Preserve correct lifecycle semantics when many trials are active.

### **Work**

**Pause**

- Stop dispatching.
- Drain active trials.
- Release the execution lease.
- Allow the next simulation to run.

**Resume**

\- Append the paused simulation to the queue tail.

**Stop**

- Stop dispatching.
- Drain active trials.
- Skip pending trials.
- Release the execution lease.

**Cancel**

- Stop dispatching.
- Terminate only workers executing the active simulation's trials.
- Mark active trials cancelled and pending trials skipped.
- Retire and replace terminated workers.
- Release the execution lease.

**Fail-fast dispatch**

- After one trial fails, stop new dispatch.
- Allow other active trials to resolve.
- Preserve their results.
- Skip pending trials.
- Fail the simulation.

**Recovery**

- Recover interrupted trials and abandoned leases explicitly.
- Do not silently retry an interrupted trial in the initial implementation.

### **Acceptance criteria and tests**

- Pause and stop are correct with multiple active trials.
- Cancellation does not terminate unrelated processes.
- Every trial reaches one terminal state.
- A simulation cannot finalize while a trial remains unresolved.
- Worker and application crashes do not leave orphaned leases or running trial records.

## **Milestone 6 — Simulation API and frontend integration**

**Objective:** Expose the queue and parallel execution model in the product UI.

### **Work**

Build the creation form with:

- Name and notes.
- Trial count.
- Supported limits.
- One compatible agent assignment per Ludii player.

Additional requirements:

- Do not expose a seed or reproducibility option.
- Allow the same algorithm to be assigned to multiple player positions.
- Show the active simulation.
- Show FIFO queue positions.
- Show trial progress by state.
- Show worker utilization.
- Add simulation details and trial history.
- Present aggregate statistics.
- Implement polling and lifecycle controls.
- Remove manual-start semantics from normal creation. Creation enqueues and the scheduler starts automatically.

### **Acceptance criteria and tests**

- Creation automatically enters the queue.
- Player assignments match Ludii player positions.
- Queue position and progress update correctly under parallel completion.
- Pause, resume, stop and cancel controls reflect backend lifecycle states.
- The UI distinguishes completed, truncated, running, pending, failed, cancelled and skipped trials.

## **Milestone 7 — End-to-end acceptance, stress tests and benchmarks**

**Objective:** Validate the complete application under real Ludii execution, parallel load and failure conditions.

### **Work**

- Run an end-to-end scenario with multiple identical-configuration simulations queued independently.
- Execute a large trial set across a multi-process worker pool.
- Test pause, drain, release, requeue and resume.
- Test stop and cancellation.
- Test worker failure.
- Test application restart during execution.
- Benchmark pool sizes 1, 2, 4 and 8 using representative games and agents.

Measure:

- Trials per second.
- Per-trial execution duration.
- CPU utilization.
- Peak resident memory.
- JVM startup overhead.
- Worker replacement overhead.
- Scaling efficiency.

Keep concurrency assertions separate from measurements of actual parallel speedup.

### **Acceptance criteria**

- Only one simulation is active at a time.
- Multiple trials of that simulation run concurrently and on separate JVM processes when capacity is available.
- The next simulation starts automatically when the active simulation releases the lease.
- Queue order, seed derivation, player assignments, trial identities and historical results remain stable across restart.
- Performance results justify the chosen worker default and upper bound.

# **5. Deferred improvements**

These are not prerequisites for the core queue and parallel-trial architecture.

1. **Agent parameters:** Discover supported Ludii parameter metadata, expose typed choices and apply them to fresh AI instances.
2. **Companion&#x20;**`.lud`**&#x20;assets:** Retain asset manifests and bytes with prototypes, snapshot asset digests and materialize isolated trial workspaces.
3. **Richer mapping history:** Record per-move player-to-agent mapping changes and attribute outcomes from mapping intervals.
4. **Partial cancellation diagnostics:** Add cooperative cancellation/checkpoints where supported and preserve explicitly incomplete traces.
5. **Turn-cap semantics:** Define counting for alternating, simultaneous, compound and extra-turn moves, then add fixtures.
6. **Reproducibility diagnostics:** Improve classification of uncontrolled Ludii random sources without modifying the Ludii JAR or excluding otherwise compatible agents.
7. **Variant catalogue scaling:** Define candidate ceilings and progress/cancellation behavior.
8. **Overview metrics:** Replace the placeholder only after its metrics have stable domain semantics.

# **6. Implementation dependencies**

Milestones may be developed in parallel where their dependencies permit.

\#chatgpt-mermaid-\_r_3nu\_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(13, 13, 13);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-\_r_3nu\_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_3nu\_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_3nu\_ .error-icon{fill:rgb(243, 243, 243);}#chatgpt-mermaid-\_r_3nu\_ .error-text{fill:rgb(13, 13, 13);stroke:rgb(13, 13, 13);}#chatgpt-mermaid-\_r_3nu\_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-\_r_3nu\_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-\_r_3nu\_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-\_r_3nu\_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-\_r_3nu\_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-\_r_3nu\_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-\_r_3nu\_ .marker{fill:rgb(143, 143, 143);stroke:rgb(143, 143, 143);}#chatgpt-mermaid-\_r_3nu\_ .marker.cross{stroke:rgb(143, 143, 143);}#chatgpt-mermaid-\_r_3nu\_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-\_r_3nu\_ p{margin:0;}#chatgpt-mermaid-\_r_3nu\_ .label{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";color:rgb(13, 13, 13);}#chatgpt-mermaid-\_r_3nu\_ .cluster-label text{fill:rgb(13, 13, 13);}#chatgpt-mermaid-\_r_3nu\_ .cluster-label span{color:rgb(13, 13, 13);}#chatgpt-mermaid-\_r_3nu\_ .cluster-label span p{background-color:transparent;}#chatgpt-mermaid-\_r_3nu\_ .label text,#chatgpt-mermaid-\_r_3nu\_ span{fill:rgb(13, 13, 13);color:rgb(13, 13, 13);}#chatgpt-mermaid-\_r_3nu\_ .node rect,#chatgpt-mermaid-\_r_3nu\_ .node circle,#chatgpt-mermaid-\_r_3nu\_ .node ellipse,#chatgpt-mermaid-\_r_3nu\_ .node polygon,#chatgpt-mermaid-\_r_3nu\_ .node path{fill:rgb(222, 234, 251);stroke:rgb(83, 154, 248);stroke-width:1px;}#chatgpt-mermaid-\_r_3nu\_ .rough-node .label text,#chatgpt-mermaid-\_r_3nu\_ .node .label text,#chatgpt-mermaid-\_r_3nu\_ .image-shape .label,#chatgpt-mermaid-\_r_3nu\_ .icon-shape .label{text-anchor:middle;}#chatgpt-mermaid-\_r_3nu\_ .node .katex path{fill:#000;stroke:#000;stroke-width:1px;}#chatgpt-mermaid-\_r_3nu\_ .rough-node .label,#chatgpt-mermaid-\_r_3nu\_ .node .label,#chatgpt-mermaid-\_r_3nu\_ .image-shape .label,#chatgpt-mermaid-\_r_3nu\_ .icon-shape .label{text-align:center;}#chatgpt-mermaid-\_r_3nu\_ .node.clickable{cursor:pointer;}#chatgpt-mermaid-\_r_3nu\_ .root .anchor path{fill:rgb(143, 143, 143)!important;stroke-width:0;stroke:rgb(143, 143, 143);}#chatgpt-mermaid-\_r_3nu\_ .arrowheadPath{fill:rgb(143, 143, 143);}#chatgpt-mermaid-\_r_3nu\_ .edgePath .path{stroke:rgb(143, 143, 143);stroke-width:1px;}#chatgpt-mermaid-\_r_3nu\_ .flowchart-link{stroke:rgb(143, 143, 143);fill:none;}#chatgpt-mermaid-\_r_3nu\_ .edgeLabel{background-color:rgb(252, 252, 252);text-align:center;}#chatgpt-mermaid-\_r_3nu\_ .edgeLabel p{background-color:rgb(252, 252, 252);}#chatgpt-mermaid-\_r_3nu\_ .edgeLabel rect{opacity:0.5;background-color:rgb(252, 252, 252);fill:rgb(252, 252, 252);}#chatgpt-mermaid-\_r_3nu\_ .labelBkg{background-color:rgba(252, 252, 252, 0.5);}#chatgpt-mermaid-\_r_3nu\_ .cluster rect{fill:rgb(243, 243, 243);stroke:rgba(0, 0, 0, 0.1);stroke-width:1px;}#chatgpt-mermaid-\_r_3nu\_ .cluster text{fill:rgb(13, 13, 13);}#chatgpt-mermaid-\_r_3nu\_ .cluster span{color:rgb(13, 13, 13);}#chatgpt-mermaid-\_r_3nu\_ div.mermaidTooltip{position:absolute;text-align:center;max-width:200px;padding:2px;font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:12px;background:rgb(243, 243, 243);border:1px solid rgba(0, 0, 0, 0.1);border-radius:2px;pointer-events:none;z-index:100;}#chatgpt-mermaid-\_r_3nu\_ .flowchartTitleText{text-anchor:middle;font-size:18px;fill:rgb(13, 13, 13);}#chatgpt-mermaid-\_r_3nu\_ rect.text{fill:none;stroke-width:0;}#chatgpt-mermaid-\_r_3nu\_ .icon-shape,#chatgpt-mermaid-\_r_3nu\_ .image-shape{background-color:rgb(252, 252, 252);text-align:center;}#chatgpt-mermaid-\_r_3nu\_ .icon-shape p,#chatgpt-mermaid-\_r_3nu\_ .image-shape p{background-color:rgb(252, 252, 252);padding:2px;}#chatgpt-mermaid-\_r_3nu\_ .icon-shape .label rect,#chatgpt-mermaid-\_r_3nu\_ .image-shape .label rect{opacity:0.5;background-color:rgb(252, 252, 252);fill:rgb(252, 252, 252);}#chatgpt-mermaid-\_r_3nu\_ .label-icon{display:inline-block;height:1em;overflow:visible;vertical-align:-0.125em;}#chatgpt-mermaid-\_r_3nu\_ .node .label-icon path{fill:currentColor;stroke:revert;stroke-width:revert;}#chatgpt-mermaid-\_r_3nu\_ .node .neo-node{stroke:rgb(83, 154, 248);}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].node rect,#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].cluster rect,#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-\_r_3nu\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-\_r_3nu\_-gradient);stroke-width:1px;}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].node .neo-line path{stroke:rgb(83, 154, 248);filter:none;}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-\_r_3nu\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-\_r_3nu\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_3nu\_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-\_r_3nu\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_3nu\_ .node text{font-size:14px;font-weight:600;letter-spacing:normal;fill:rgb(0, 79, 153);}#chatgpt-mermaid-\_r_3nu\_ .edgeLabels text{font-size:13px;font-weight:600;letter-spacing:-0.08px;fill:rgb(0, 79, 153);}#chatgpt-mermaid-\_r_3nu\_ .node tspan[font-weight="normal"],#chatgpt-mermaid-\_r_3nu\_ .edgeLabels tspan[font-weight="normal"]{font-weight:600;}#chatgpt-mermaid-\_r_3nu\_ .edgeLabel .label rect{opacity:1;rx:13px;ry:13px;fill:rgb(245, 250, 255);stroke:rgb(206, 219, 229);stroke-width:1px;}#chatgpt-mermaid-\_r_3nu\_ .node rect,#chatgpt-mermaid-\_r_3nu\_ .node circle,#chatgpt-mermaid-\_r_3nu\_ .node ellipse,#chatgpt-mermaid-\_r_3nu\_ .node polygon,#chatgpt-mermaid-\_r_3nu\_ .node path{fill:rgb(229, 243, 255);stroke:rgba(0, 0, 0, 0.1);stroke-width:1px;}#chatgpt-mermaid-\_r_3nu\_ .node rect{rx:16px;ry:16px;}#chatgpt-mermaid-\_r_3nu\_ .mermaid-decision .label-container{fill:rgb(245, 250, 255);stroke:rgb(206, 219, 229);stroke-dasharray:2,2;}#chatgpt-mermaid-\_r_3nu\_ .edgePaths .flowchart-link{stroke:rgb(143, 143, 143);stroke-width:1px;stroke-linecap:round;stroke-linejoin:round;}#chatgpt-mermaid-\_r_3nu\_ .marker{fill:rgb(143, 143, 143);stroke:rgb(143, 143, 143);}#chatgpt-mermaid-\_r_3nu\_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}M1 — Domain and databaseredesignM2 — Persistent simulationschedulerM3 — Reusable JVM workerpoolM4 — Parallel trialdispatcherM5 — Lifecycle and recoveryM6 — API and frontendintegrationM7 — Acceptance andbenchmarks

The scheduler and worker pool can be developed independently after the domain and schema redesign. They converge in the parallel dispatcher.

The database invariants and fake-worker scheduler tests should be completed before introducing real multi-process execution.

# **7. Definition of done**

The complete redesign is accepted when the following scenario works:

1. Create three simulations with identical game and agent configurations but independent master seeds.
2. All three enter the persistent queue in creation order.
3. Simulation A automatically becomes active.
4. Its 1,000 trials are dispatched across four reusable JVM workers.
5. All four workers execute independently, with completed workers immediately receiving subsequent trials.
6. Simulation A is paused. Active trials finish, its execution lease is released, and Simulation B starts.
7. Simulation A is resumed and returns to the end of the queue.
8. Simulation B completes. The scheduler continues with Simulation C and subsequently Simulation A.
9. Volvelle is terminated and restarted during execution. Interrupted work is recovered without corrupting completed trials or queue order.

**Final acceptance conditions:**

- Only one simulation is active at a time.
- Multiple trials of that simulation run concurrently.
- Separate JVM workers provide actual parallel execution when resources permit.
- The next simulation starts automatically when the active simulation releases the lease.
- Queue order survives application restart.
- Seeds, player assignments, trial identities and historical results remain correctly associated with their simulations.

**The central architectural principle is that a simulation owns the execution lease, while a trial is the independently executable unit.**
