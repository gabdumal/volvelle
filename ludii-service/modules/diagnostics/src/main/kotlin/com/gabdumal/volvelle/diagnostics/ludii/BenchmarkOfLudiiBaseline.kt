package com.gabdumal.volvelle.diagnostics.ludii

import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.simulations.ExecutorOfLudiiTrial
import com.gabdumal.volvelle.service.simulations.ObserverOfLudiiTrialExecution
import com.gabdumal.volvelle.service.simulations.PhaseOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.google.gson.GsonBuilder
import com.google.gson.JsonObject
import utils.AIRegistry
import java.io.File
import java.io.IOException
import java.lang.management.ManagementFactory
import java.lang.management.MemoryType
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.ceil

private const val RESULT_MARKER = "VOLVELLE_BASELINE_RESULT="
private const val MEMORY_SAMPLE_INTERVAL_MILLIS = 50L
private const val MEMORY_SAMPLER_START_TIMEOUT_SECONDS = 5L
private const val PROCESS_SHUTDOWN_TIMEOUT_SECONDS = 5L
private const val SEED_STRIDE = 10L
private const val HIGH_CONCURRENCY_WARNING_THRESHOLD = 4
private const val DEFAULT_WORKER_COUNT = 1
private const val DEFAULT_TRIALS_PER_WORKER = 10
private const val DEFAULT_WARMUP_TRIALS = 2
private const val VERSION_OF_BASELINE_REPORT = 6
private const val MAX_TURNS_TIC_TAC_TOE = 20L
private const val MAX_TURNS_GAVALATA = 30L
private const val MAX_TURNS_HEX = 30L
private const val MAX_TURNS_MINESWEEPER = 30L
private const val MAX_TURNS_UCT = 8L
private const val MAX_SECONDS_PER_MOVE_UCT = 0.05
private const val MAX_ITERATIONS_PER_MOVE_UCT = 200L
private const val MAX_SEARCH_DEPTH_PER_MOVE_UCT = 20L
private const val MEDIAN_PERCENTILE = 0.50
private const val P95_PERCENTILE = 0.95
private const val P99_PERCENTILE = 0.99
private const val SYSTEM_CPU_LOAD_SCALE = 1_000_000.0

private val gson = GsonBuilder().setPrettyPrinting().serializeNulls().create()
private val gsonCompact = GsonBuilder().serializeNulls().create()
private val javaOsBean =
    ManagementFactory.getOperatingSystemMXBean() as? com.sun.management.OperatingSystemMXBean

private data class WorkloadOfLudiiBaseline(
    val id: String,
    val gameFixture: String,
    val registeredAgentName: String,
    val maxTurnsPerPlayer: Long,
    val maxSecondsPerMove: Double? = null,
    val maxIterationsPerMove: Long? = null,
    val maxSearchDepthPerMove: Long? = null,
    val optionOverrides: Map<String, String> = emptyMap(),
) {
    companion object {
        val all =
            listOf(
                WorkloadOfLudiiBaseline(
                    id = "tic-tac-toe-random",
                    gameFixture = "Tic-Tac-Toe.lud",
                    registeredAgentName = "Random",
                    maxTurnsPerPlayer = MAX_TURNS_TIC_TAC_TOE,
                ),
                WorkloadOfLudiiBaseline(
                    id = "gavalata-random",
                    gameFixture = "Gavalata.lud",
                    registeredAgentName = "Random",
                    maxTurnsPerPlayer = MAX_TURNS_GAVALATA,
                ),
                WorkloadOfLudiiBaseline(
                    id = "hex-random",
                    gameFixture = "Hex.lud",
                    registeredAgentName = "Random",
                    maxTurnsPerPlayer = MAX_TURNS_HEX,
                ),
                WorkloadOfLudiiBaseline(
                    id = "hex-uct",
                    gameFixture = "Hex.lud",
                    registeredAgentName = "UCT",
                    maxTurnsPerPlayer = MAX_TURNS_UCT,
                    maxSecondsPerMove = MAX_SECONDS_PER_MOVE_UCT,
                    maxIterationsPerMove = MAX_ITERATIONS_PER_MOVE_UCT,
                    maxSearchDepthPerMove = MAX_SEARCH_DEPTH_PER_MOVE_UCT,
                ),
                WorkloadOfLudiiBaseline(
                    id = "minesweeper-random",
                    gameFixture = "Minesweeper.lud",
                    registeredAgentName = "Random",
                    maxTurnsPerPlayer = MAX_TURNS_MINESWEEPER,
                ),
                WorkloadOfLudiiBaseline(
                    id = "tic-tac-toe-uct",
                    gameFixture = "Tic-Tac-Toe.lud",
                    registeredAgentName = "UCT",
                    maxTurnsPerPlayer = MAX_TURNS_UCT,
                    maxSecondsPerMove = MAX_SECONDS_PER_MOVE_UCT,
                    maxIterationsPerMove = MAX_ITERATIONS_PER_MOVE_UCT,
                    maxSearchDepthPerMove = MAX_SEARCH_DEPTH_PER_MOVE_UCT,
                ),
                WorkloadOfLudiiBaseline(
                    id = "rock-paper-scissors-simultaneous",
                    gameFixture = "Rock-Paper-Scissors.lud",
                    registeredAgentName = "Random",
                    maxTurnsPerPlayer = 1L,
                ),
                WorkloadOfLudiiBaseline(
                    id = "bajr-default",
                    gameFixture = "Bajr.lud",
                    registeredAgentName = "Random",
                    maxTurnsPerPlayer = 40L,
                ),
                WorkloadOfLudiiBaseline(
                    id = "fox-and-geese-default",
                    gameFixture = "Fox and Geese.lud",
                    registeredAgentName = "Random",
                    maxTurnsPerPlayer = 40L,
                ),
            )

        fun get(id: String): WorkloadOfLudiiBaseline =
            all.firstOrNull { it.id == id }
                ?: throw IllegalArgumentException(
                    "Unknown workload '$id'. Available workloads: ${all.joinToString { it.id }}.",
                )
    }
}

private data class BenchmarkArguments(
    val workers: Int,
    val trialsPerWorker: Int,
    val totalTrials: Int?,
    val warmupTrials: Int,
    val workload: WorkloadOfLudiiBaseline,
    val seed: Long,
    val outputDirectory: Path,
    val includeJfr: Boolean,
    val includeThreadAllocation: Boolean,
    val allowHighConcurrency: Boolean,
    val workerIndex: Int? = null,
    val readyFile: Path? = null,
    val preparedFile: Path? = null,
    val startFile: Path? = null,
) {
    companion object {
        fun parse(values: Array<String>): BenchmarkArguments {
            val options = parseOptions(values)
            val workload = WorkloadOfLudiiBaseline.get(options["--workload"] ?: "tic-tac-toe-random")
            val workers = options["--workers"]?.toInt() ?: DEFAULT_WORKER_COUNT
            val hasTrialsPerWorker = options.containsKey("--trials-per-worker")
            val trials = options["--trials-per-worker"]?.toInt() ?: DEFAULT_TRIALS_PER_WORKER
            val totalTrials = options["--total-trials"]?.toInt()
            val warmups = options["--warmup-trials"]?.toInt() ?: DEFAULT_WARMUP_TRIALS
            require(workers > 0) { "--workers must be a positive integer." }
            require(trials > 0) { "--trials-per-worker must be a positive integer." }
            require(totalTrials == null || totalTrials > 0) { "--total-trials must be a positive integer." }
            require(totalTrials == null || !hasTrialsPerWorker) {
                "Use either --total-trials (fixed-work distribution) or --trials-per-worker (saturation distribution), not both."
            }
            require(totalTrials == null || totalTrials >= workers) {
                "--total-trials must be at least --workers so every worker receives at least one Trial."
            }
            require(warmups >= 0) { "--warmup-trials cannot be negative." }
            return BenchmarkArguments(
                workers = workers,
                trialsPerWorker = trials,
                totalTrials = totalTrials,
                warmupTrials = warmups,
                workload = workload,
                seed = options["--seed"]?.toLong() ?: DEFAULT_SEED,
                outputDirectory = Path.of(options["--output-dir"] ?: DEFAULT_OUTPUT_DIRECTORY),
                includeJfr = options.containsKey("--jfr"),
                includeThreadAllocation = options.containsKey("--thread-allocation"),
                allowHighConcurrency = options.containsKey("--allow-high-concurrency"),
                workerIndex = options["--worker-index"]?.toInt(),
                readyFile = options["--ready-file"]?.let { Path.of(it) },
                preparedFile = options["--prepared-file"]?.let { Path.of(it) },
                startFile = options["--start-file"]?.let { Path.of(it) },
            )
        }

        private fun parseOptions(values: Array<String>): Map<String, String> =
            buildMap {
                val arguments = values.iterator()
                while (arguments.hasNext()) {
                    val key = arguments.next()
                    require(key.startsWith("--")) { "Unexpected argument '$key'." }
                    if (key in BOOLEAN_OPTIONS) {
                        put(key, "true")
                    } else {
                        require(arguments.hasNext()) { "Missing value for $key." }
                        put(key, arguments.next())
                    }
                }
            }

        private const val DEFAULT_SEED = 20_261_213L
        private const val DEFAULT_OUTPUT_DIRECTORY = "build/reports/ludii-baseline"
        private val BOOLEAN_OPTIONS = setOf("--jfr", "--thread-allocation", "--allow-high-concurrency", "--worker")
    }
}

private data class TrialMeasurement(
    val workerIndex: Int,
    val trialNumber: Int,
    val globalTrialIndex: Int,
    val seedOfGame: Long,
    val seedOfPlayout: Long,
    val seedsOfAgents: List<Long>,
    val wallDurationNanoseconds: Long,
    val wallDurationMilliseconds: Double,
    val benchmarkThreadCpuDurationNanoseconds: Long?,
    val threadAllocatedBytesDelta: Long?,
    val processCpuDurationNanoseconds: Long?,
    val heapUsedBeforeBytes: Long,
    val heapUsedAfterBytes: Long,
    val peakHeapUsedBytesDuringTrial: Long,
    val garbageCollectionCountDelta: Long,
    val garbageCollectionTimeMillisecondsDelta: Long,
    val totalLoadedClassCountDelta: Long,
    val unloadedClassCountDelta: Long,
    val totalStartedThreadCountDelta: Long,
    val liveThreadCountBefore: Int,
    val liveThreadCountAfter: Int,
    val processResidentSetBytesBefore: Long?,
    val processResidentSetBytesAfter: Long?,
    val phaseDurationsNanoseconds: Map<String, Long>,
    val ludiiPlaybackDurationMilliseconds: Long,
    val countOfSetupMoves: Long,
    val countOfPlayoutMoves: Long,
    val termination: String,
)

private data class SnapshotOfJvm(
    val heapUsedBytes: Long,
    val heapCommittedBytes: Long,
    val heapPeakUsedBytes: Long,
    val nonHeapUsedBytes: Long,
    val memoryPoolUsedBytes: Map<String, Long>,
    val memoryPoolCommittedBytes: Map<String, Long>,
    val memoryPoolMaximumBytes: Map<String, Long>,
    val memoryPoolPeakUsedBytes: Map<String, Long>,
    val processResidentSetBytes: Long?,
    val processCpuTimeNanoseconds: Long?,
    val loadedClassCount: Int,
    val totalLoadedClassCount: Long,
    val unloadedClassCount: Long,
    val liveThreadCount: Int,
    val peakThreadCount: Int,
    val totalStartedThreadCount: Long,
    val garbageCollectionCount: Long,
    val garbageCollectionTimeMilliseconds: Long,
)

private data class MetricsOfJvm(
    val heapUsedBytesAfterRun: Long,
    val heapCommittedBytesAfterRun: Long,
    val heapMaximumBytes: Long,
    val peakHeapUsedBytes: Long,
    val garbageCollectionCount: Long,
    val garbageCollectionTimeMilliseconds: Long,
    val peakThreadCount: Int,
    val processResidentSetBytes: Long?,
    val processResidentSetHighWaterBytes: Long?,
    val processCpuTimeNanosecondsDuringMeasurement: Long?,
    val averageCpuCoresUsedDuringMeasurement: Double?,
)

private data class SummaryOfBaselineWorker(
    val workerIndex: Int,
    val processId: Long,
    val workload: String,
    val gameName: String,
    val registeredAgentName: String,
    val ludiiVersion: String,
    val javaVersion: String,
    val javaVendor: String,
    val kotlinVersion: String,
    val sourceSha256: String,
    val benchmarkConfigurationSha256: String,
    val selectedOptions: List<String>,
    val ludiiJarSha256: String,
    val jvmMemoryAndProfilingArguments: List<String>,
    val threadAllocationMeasurementEnabled: Boolean,
    val snapshotAfterJvmBootstrap: SnapshotOfJvm,
    val snapshotAfterPreflight: SnapshotOfJvm,
    val snapshotAfterWarmup: SnapshotOfJvm,
    val snapshotAfterMeasurement: SnapshotOfJvm,
    val playerCount: Int,
    val warmupTrialCount: Int,
    val measuredTrialCount: Int,
    val startupAndPreflightMilliseconds: Long,
    val configuredGamePreparationMilliseconds: Long,
    val warmupDurationMilliseconds: Long,
    val measuredStartedAtEpochMilliseconds: Long,
    val measuredFinishedAtEpochMilliseconds: Long,
    val measuredWallDurationMilliseconds: Long,
    val processCpuTimeNanosecondsDuringMeasurement: Long?,
    val averageCpuCoresUsedDuringMeasurement: Double?,
    val averageTrialWallDurationMilliseconds: Double,
    val medianTrialWallDurationMilliseconds: Double,
    val p95TrialWallDurationMilliseconds: Double,
    val averageLudiiPlaybackDurationMilliseconds: Double,
    val metrics: MetricsOfJvm,
    val trials: List<TrialMeasurement>,
)

private data class SummaryOfWorkerProcess(
    val workerIndex: Int,
    val processId: Long,
    val processStartupToReadyMilliseconds: Long?,
    val summary: SummaryOfBaselineWorker,
)

private data class ReportOfLudiiBaseline(
    val schemaVersion: Int,
    val createdAt: String,
    val workload: String,
    val gameFixture: String,
    val registeredAgentName: String,
    val topology: String,
    val jvmShardCount: Int,
    val executionSlotsPerJvm: Int,
    val globalExecutionSlots: Int,
    val repetitionNumber: Int?,
    val seedDerivationVersion: String,
    val gameSourceSha256: String,
    val benchmarkConfigurationSha256: String,
    val selectedOptions: List<String>,
    val maxTurnsPerPlayer: Long,
    val maxSecondsPerMove: Double?,
    val maxIterationsPerMove: Long?,
    val maxSearchDepthPerMove: Long?,
    val jvmMemoryAndProfilingArguments: List<String>,
    val threadAllocationMeasurementEnabled: Boolean,
    val workerCount: Int,
    val trialDistribution: String,
    val trialsPerWorker: Int?,
    val requestedTotalTrialCount: Int?,
    val warmupTrialsPerWorker: Int,
    val seedBase: Long,
    val javaVersion: String,
    val javaVendor: String,
    val javaVmName: String,
    val kotlinVersion: String,
    val ludiiVersion: String,
    val ludiiJarSha256: String,
    val operatingSystem: String,
    val operatingSystemVersion: String,
    val architecture: String,
    val hostName: String?,
    val cpuModel: String?,
    val cpuGovernor: String?,
    val runLabel: String?,
    val powerProfile: String?,
    val hostNotes: String?,
    val powerSource: String?,
    val availableProcessors: Int,
    val cgroupMemoryLimitBytes: Long?,
    val cgroupCpuQuotaCores: Double?,
    val systemTotalMemoryBytes: Long?,
    val systemFreeMemoryBytesAtStart: Long?,
    val systemFreeMemoryBytesAtEnd: Long?,
    val systemCpuLoadAtStart: Double?,
    val systemCpuLoadAtEnd: Double?,
    val averageSystemCpuLoadDuringRun: Double?,
    val peakSystemCpuLoadDuringRun: Double?,
    val minimumSystemFreeMemoryBytesDuringRun: Long?,
    val gitCommit: String?,
    val gitWorkingTreeDirty: Boolean?,
    val wallDurationMilliseconds: Long,
    val measuredExecutionWallDurationMilliseconds: Long,
    val executedTrialCount: Int,
    val throughputTrialsPerSecond: Double,
    val endToEndThroughputTrialsPerSecond: Double,
    val p50TrialWallDurationMilliseconds: Double,
    val p95TrialWallDurationMilliseconds: Double,
    val p99TrialWallDurationMilliseconds: Double,
    val phaseDurationsNanoseconds: Map<String, Long>,
    val averageCpuCoresUsedDuringMeasurement: Double?,
    val cpuMeasurementAvailableWorkerCount: Int,
    val peakAggregateResidentSetBytesSampled: Long?,
    val sumOfWorkerResidentSetHighWaterBytes: Long?,
    val resourceSamplesCsvFile: String,
    val workerProcesses: List<SummaryOfWorkerProcess>,
    val notes: List<String>,
)

private data class RunningBenchmarkWorker(
    val workerIndex: Int,
    val process: Process,
    val startedAtEpochMilliseconds: Long,
    val readyFile: Path,
    val preparedFile: Path,
    val standardOutputFile: Path,
    val standardErrorFile: Path,
)

private data class ProcessResourceSample(
    val workerIndex: Int,
    val processId: Long,
    val residentSetBytes: Long?,
)

private data class ResourceSample(
    val sampleIndex: Int,
    val elapsedNanoseconds: Long,
    val sampledAtEpochMilliseconds: Long,
    val aggregateResidentSetBytes: Long?,
    val liveProcessCount: Int,
    val rssAvailableProcessCount: Int,
    val systemFreeMemoryBytes: Long?,
    val systemCpuLoad: Double?,
    val processes: List<ProcessResourceSample>,
)

private data class MemorySampler(
    val thread: Thread,
    val isSampling: AtomicBoolean,
    val ready: CountDownLatch,
    val peakResidentSetBytes: AtomicLong,
    val systemCpuLoadSampleCount: AtomicLong,
    val systemCpuLoadSumScaled: AtomicLong,
    val peakSystemCpuLoadScaled: AtomicLong,
    val minimumSystemFreeMemoryBytes: AtomicLong,
    val samples: MutableList<ResourceSample>,
    val startedAtNanoseconds: Long,
)

private data class BenchmarkWorkerRun(
    val workers: List<RunningBenchmarkWorker>,
    val systemTotalMemoryBytes: Long?,
    val systemFreeMemoryBytesAtStart: Long?,
    val systemFreeMemoryBytesAtEnd: Long?,
    val systemCpuLoadAtStart: Double?,
    val systemCpuLoadAtEnd: Double?,
    val averageSystemCpuLoadDuringRun: Double?,
    val peakSystemCpuLoadDuringRun: Double?,
    val minimumSystemFreeMemoryBytesDuringRun: Long?,
    val peakAggregateResidentSetBytesSampled: Long?,
    val resourceSamples: List<ResourceSample>,
    val wallDurationMilliseconds: Long,
)

fun main(args: Array<String>) {
    if ("--help" in args) {
        printUsage()
        return
    }

    val arguments = BenchmarkArguments.parse(args)
    if ("--worker" in args) {
        runBenchmarkWorker(arguments)
    } else {
        runBenchmarkCoordinator(arguments)
    }
}

private fun runBenchmarkCoordinator(arguments: BenchmarkArguments) {
    validateCoordinatorArguments(arguments)

    val outputDirectory = arguments.outputDirectory.toAbsolutePath().normalize()
    Files.createDirectories(outputDirectory)
    val timestamp = timestampForBenchmark()
    val startFile = outputDirectory.resolve("benchmark-start-$timestamp.signal")
    val workerRun = runBenchmarkWorkers(arguments, outputDirectory, timestamp, startFile)
    val summaries = workerRun.workers.map(::readWorkerSummary)

    workerRun.workers.forEach { worker ->
        Files.deleteIfExists(worker.readyFile)
        Files.deleteIfExists(worker.preparedFile)
    }
    Files.deleteIfExists(startFile)

    writeBenchmarkReport(
        arguments = arguments,
        outputDirectory = outputDirectory,
        timestamp = timestamp,
        workerRun = workerRun,
        summaries = summaries,
    )
}

private fun validateCoordinatorArguments(arguments: BenchmarkArguments) {
    require(
        arguments.workerIndex == null &&
            arguments.readyFile == null &&
            arguments.preparedFile == null &&
            arguments.startFile == null,
    ) {
        "Worker coordination arguments are internal and cannot be used by the coordinator."
    }
    require(arguments.workers <= HIGH_CONCURRENCY_WARNING_THRESHOLD || arguments.allowHighConcurrency) {
        "Running more than $HIGH_CONCURRENCY_WARNING_THRESHOLD JVM workers can exhaust memory. " +
            "Run lower worker counts first; pass --allow-high-concurrency only after checking available RAM."
    }
}

private fun timestampForBenchmark(): String =
    DateTimeFormatter
        .ofPattern("yyyyMMdd-HHmmss-SSSSSSSSS")
        .withZone(ZoneOffset.UTC)
        .format(Instant.now())

private fun runBenchmarkWorkers(
    arguments: BenchmarkArguments,
    outputDirectory: Path,
    timestamp: String,
    startFile: Path,
): BenchmarkWorkerRun {
    val workers = CopyOnWriteArrayList<RunningBenchmarkWorker>()
    val memorySampler = createMemorySampler(workers)
    val coordinatorStartedAt = System.nanoTime()
    val systemTotalMemoryBytes = javaOsBean?.totalMemorySize
    val systemFreeMemoryBytesAtStart = javaOsBean?.freeMemorySize
    val systemCpuLoadAtStart = javaOsBean?.cpuLoad?.takeIf { it >= 0.0 }
    var didComplete = false
    var wasInterrupted = false

    try {
        memorySampler.thread.start()
        check(
            memorySampler.ready.await(
                MEMORY_SAMPLER_START_TIMEOUT_SECONDS,
                TimeUnit.SECONDS,
            ),
        ) {
            "The aggregate memory sampler did not start within " +
                "$MEMORY_SAMPLER_START_TIMEOUT_SECONDS seconds."
        }
        startWorkers(arguments, outputDirectory, timestamp, startFile, workers)
        awaitWorkersPrepared(workers)
        Files.writeString(startFile, System.currentTimeMillis().toString())
        while (workers.any { worker -> worker.process.isAlive }) {
            Thread.sleep(MEMORY_SAMPLE_INTERVAL_MILLIS)
        }
        didComplete = true
    } catch (failure: InterruptedException) {
        wasInterrupted = true
        throw failure
    } finally {
        try {
            if (!didComplete) stopRunningWorkers(workers)
        } finally {
            memorySampler.isSampling.set(false)
            memorySampler.thread.interrupt()
            while (memorySampler.thread.isAlive) {
                try {
                    memorySampler.thread.join()
                } catch (_: InterruptedException) {
                    wasInterrupted = true
                }
            }
            if (wasInterrupted) Thread.currentThread().interrupt()
        }
    }

    return BenchmarkWorkerRun(
        workers = workers,
        systemTotalMemoryBytes = systemTotalMemoryBytes,
        systemFreeMemoryBytesAtStart = systemFreeMemoryBytesAtStart,
        systemFreeMemoryBytesAtEnd = javaOsBean?.freeMemorySize,
        systemCpuLoadAtStart = systemCpuLoadAtStart,
        systemCpuLoadAtEnd = javaOsBean?.cpuLoad?.takeIf { it >= 0.0 },
        averageSystemCpuLoadDuringRun =
            memorySampler.systemCpuLoadSampleCount.get().takeIf { it > 0L }?.let { count ->
                memorySampler.systemCpuLoadSumScaled.get().toDouble() /
                    count.toDouble() / SYSTEM_CPU_LOAD_SCALE
            },
        peakSystemCpuLoadDuringRun =
            memorySampler.peakSystemCpuLoadScaled
                .get()
                .takeIf { it > 0L }
                ?.toDouble()
                ?.div(SYSTEM_CPU_LOAD_SCALE),
        minimumSystemFreeMemoryBytesDuringRun =
            memorySampler.minimumSystemFreeMemoryBytes.get().takeIf { it != Long.MAX_VALUE },
        peakAggregateResidentSetBytesSampled = memorySampler.peakResidentSetBytes.get().takeIf { it > 0L },
        resourceSamples = memorySampler.samples.toList(),
        wallDurationMilliseconds = elapsedMilliseconds(coordinatorStartedAt),
    )
}

private fun createMemorySampler(workers: List<RunningBenchmarkWorker>): MemorySampler {
    val isSampling = AtomicBoolean(true)
    val peakResidentSetBytes = AtomicLong(0L)
    val systemCpuLoadSampleCount = AtomicLong(0L)
    val systemCpuLoadSumScaled = AtomicLong(0L)
    val peakSystemCpuLoadScaled = AtomicLong(0L)
    val minimumSystemFreeMemoryBytes = AtomicLong(Long.MAX_VALUE)
    // The sampler thread is the sole writer; the coordinator reads after join().
    val samples = mutableListOf<ResourceSample>()
    val startedAtNanoseconds = System.nanoTime()
    val ready = CountDownLatch(1)
    val thread =
        Thread(
            {
                var hasCompletedInitialSample = false
                while (isSampling.get()) {
                    val processSamples =
                        workers
                            .filter { worker -> worker.process.isAlive }
                            .map { worker ->
                                ProcessResourceSample(
                                    workerIndex = worker.workerIndex,
                                    processId = worker.process.pid(),
                                    residentSetBytes = readResidentSetBytes(worker.process.pid()),
                                )
                            }
                    val availableProcessRss = processSamples.mapNotNull(ProcessResourceSample::residentSetBytes)
                    val aggregateResidentSetBytes =
                        availableProcessRss
                            .takeIf { values -> processSamples.isNotEmpty() && values.size == processSamples.size }
                            ?.sum()
                    aggregateResidentSetBytes?.let { aggregateRss ->
                        peakResidentSetBytes.updateAndGet { previous -> maxOf(previous, aggregateRss) }
                    }
                    val systemCpuLoad = javaOsBean?.cpuLoad?.takeIf { load -> load >= 0.0 }
                    systemCpuLoad?.let { load ->
                        val scaledLoad = (load * SYSTEM_CPU_LOAD_SCALE).toLong()
                        systemCpuLoadSampleCount.incrementAndGet()
                        systemCpuLoadSumScaled.addAndGet(scaledLoad)
                        peakSystemCpuLoadScaled.updateAndGet { previous -> maxOf(previous, scaledLoad) }
                    }
                    val systemFreeMemoryBytes = javaOsBean?.freeMemorySize
                    systemFreeMemoryBytes?.let { availableMemory ->
                        minimumSystemFreeMemoryBytes.updateAndGet { previous -> minOf(previous, availableMemory) }
                    }
                    samples +=
                        ResourceSample(
                            sampleIndex = samples.size,
                            elapsedNanoseconds = System.nanoTime() - startedAtNanoseconds,
                            sampledAtEpochMilliseconds = System.currentTimeMillis(),
                            aggregateResidentSetBytes = aggregateResidentSetBytes,
                            liveProcessCount = processSamples.size,
                            rssAvailableProcessCount = availableProcessRss.size,
                            systemFreeMemoryBytes = systemFreeMemoryBytes,
                            systemCpuLoad = systemCpuLoad,
                            processes = processSamples,
                        )
                    if (!hasCompletedInitialSample) {
                        ready.countDown()
                        hasCompletedInitialSample = true
                    }
                    try {
                        Thread.sleep(MEMORY_SAMPLE_INTERVAL_MILLIS)
                    } catch (_: InterruptedException) {
                        break
                    }
                }
            },
            "ludii-baseline-memory-sampler",
        ).apply {
            isDaemon = true
        }

    return MemorySampler(
        thread = thread,
        isSampling = isSampling,
        ready = ready,
        peakResidentSetBytes = peakResidentSetBytes,
        systemCpuLoadSampleCount = systemCpuLoadSampleCount,
        systemCpuLoadSumScaled = systemCpuLoadSumScaled,
        peakSystemCpuLoadScaled = peakSystemCpuLoadScaled,
        minimumSystemFreeMemoryBytes = minimumSystemFreeMemoryBytes,
        samples = samples,
        startedAtNanoseconds = startedAtNanoseconds,
    )
}

private fun writeBenchmarkReport(
    arguments: BenchmarkArguments,
    outputDirectory: Path,
    timestamp: String,
    workerRun: BenchmarkWorkerRun,
    summaries: List<SummaryOfWorkerProcess>,
) {
    val measuredTrials = summaries.flatMap { it.summary.trials }
    val totalTrials = measuredTrials.size
    val expectedTrialIndexes = (0 until totalTrials).toList()
    check(measuredTrials.map { it.globalTrialIndex }.sorted() == expectedTrialIndexes) {
        "Measured Trial indexes must be contiguous, unique, and independent of worker assignment."
    }
    check(measuredTrials.map { it.seedOfGame }.distinct().size == totalTrials) {
        "Every measured Trial must receive a distinct game seed."
    }
    check(summaries.map { it.summary.sourceSha256 }.distinct().size == 1) {
        "Benchmark workers used different game source fixtures."
    }
    check(summaries.map { it.summary.benchmarkConfigurationSha256 }.distinct().size == 1) {
        "Benchmark workers used different workload configurations."
    }
    check(summaries.map { it.summary.ludiiJarSha256 }.distinct().size == 1) {
        "Benchmark workers loaded different Ludii artifacts."
    }
    val totalResidentSetHighWaterBytes =
        summaries
            .mapNotNull { it.summary.metrics.processResidentSetHighWaterBytes }
            .takeIf { values -> values.isNotEmpty() }
            ?.sum()
    val measuredExecutionStartedAt = summaries.minOf { it.summary.measuredStartedAtEpochMilliseconds }
    val measuredExecutionFinishedAt = summaries.maxOf { it.summary.measuredFinishedAtEpochMilliseconds }
    val measuredExecutionWallDurationMilliseconds =
        (measuredExecutionFinishedAt - measuredExecutionStartedAt).coerceAtLeast(0L)
    val measuredExecutionSeconds =
        measuredExecutionWallDurationMilliseconds.toDouble() / MILLISECONDS_PER_SECOND
    val endToEndSeconds = workerRun.wallDurationMilliseconds.toDouble() / MILLISECONDS_PER_SECOND
    val cpuTimesNanoseconds =
        summaries.mapNotNull { it.summary.metrics.processCpuTimeNanosecondsDuringMeasurement }
    val averageCpuCoresUsed =
        cpuTimesNanoseconds
            .takeIf { it.size == summaries.size && measuredExecutionSeconds > 0.0 }
            ?.sum()
            ?.toDouble()
            ?.div(measuredExecutionSeconds * NANOS_PER_SECOND)
    val distributionSuffix = if (arguments.totalTrials == null) "saturation" else "fixed-$totalTrials"
    val resourceSamplesFileName =
        "resources-${arguments.workload.id}-${arguments.workers}workers-$distributionSuffix-$timestamp.csv"
    val report =
        ReportOfLudiiBaseline(
            schemaVersion = VERSION_OF_BASELINE_REPORT,
            createdAt = Instant.now().toString(),
            workload = arguments.workload.id,
            gameFixture = arguments.workload.gameFixture,
            registeredAgentName = arguments.workload.registeredAgentName,
            topology = "process-per-worker",
            jvmShardCount = arguments.workers,
            executionSlotsPerJvm = 1,
            globalExecutionSlots = arguments.workers,
            repetitionNumber = System.getenv("VOLVELLE_BENCHMARK_REPETITION")?.toIntOrNull(),
            seedDerivationVersion = "global-trial-index-v1",
            gameSourceSha256 = summaries.first().summary.sourceSha256,
            benchmarkConfigurationSha256 = summaries.first().summary.benchmarkConfigurationSha256,
            selectedOptions = summaries.first().summary.selectedOptions,
            maxTurnsPerPlayer = arguments.workload.maxTurnsPerPlayer,
            maxSecondsPerMove = arguments.workload.maxSecondsPerMove,
            maxIterationsPerMove = arguments.workload.maxIterationsPerMove,
            maxSearchDepthPerMove = arguments.workload.maxSearchDepthPerMove,
            jvmMemoryAndProfilingArguments =
                summaries
                    .flatMap { it.summary.jvmMemoryAndProfilingArguments }
                    .distinct()
                    .sorted(),
            threadAllocationMeasurementEnabled = summaries.all { it.summary.threadAllocationMeasurementEnabled },
            workerCount = arguments.workers,
            trialDistribution = if (arguments.totalTrials == null) "saturation" else "fixed-work",
            trialsPerWorker = arguments.trialsPerWorker.takeIf { arguments.totalTrials == null },
            requestedTotalTrialCount = arguments.totalTrials,
            warmupTrialsPerWorker = arguments.warmupTrials,
            seedBase = arguments.seed,
            javaVersion = System.getProperty("java.version"),
            javaVendor = System.getProperty("java.vendor"),
            javaVmName = System.getProperty("java.vm.name"),
            kotlinVersion = KotlinVersion.CURRENT.toString(),
            ludiiVersion = main.Constants.LUDEME_VERSION,
            ludiiJarSha256 = sha256(Path.of("modules/service/libs/Ludii-1.3.14.jar")),
            operatingSystem = System.getProperty("os.name"),
            operatingSystemVersion = System.getProperty("os.version"),
            architecture = System.getProperty("os.arch"),
            hostName = readHostName(),
            cpuModel = readCpuModel(),
            cpuGovernor = readCpuGovernor(),
            runLabel = System.getenv("VOLVELLE_BENCHMARK_RUN_LABEL"),
            powerProfile = System.getenv("VOLVELLE_BENCHMARK_POWER_PROFILE"),
            hostNotes = System.getenv("VOLVELLE_BENCHMARK_HOST_NOTES"),
            powerSource = System.getenv("VOLVELLE_BENCHMARK_POWER_SOURCE"),
            availableProcessors = Runtime.getRuntime().availableProcessors(),
            cgroupMemoryLimitBytes = readCgroupMemoryLimitBytes(),
            cgroupCpuQuotaCores = readCgroupCpuQuotaCores(),
            systemTotalMemoryBytes = workerRun.systemTotalMemoryBytes,
            systemFreeMemoryBytesAtStart = workerRun.systemFreeMemoryBytesAtStart,
            systemFreeMemoryBytesAtEnd = workerRun.systemFreeMemoryBytesAtEnd,
            systemCpuLoadAtStart = workerRun.systemCpuLoadAtStart,
            systemCpuLoadAtEnd = workerRun.systemCpuLoadAtEnd,
            averageSystemCpuLoadDuringRun = workerRun.averageSystemCpuLoadDuringRun,
            peakSystemCpuLoadDuringRun = workerRun.peakSystemCpuLoadDuringRun,
            minimumSystemFreeMemoryBytesDuringRun = workerRun.minimumSystemFreeMemoryBytesDuringRun,
            gitCommit = System.getenv("VOLVELLE_GIT_COMMIT"),
            gitWorkingTreeDirty = System.getenv("VOLVELLE_GIT_DIRTY")?.toBooleanStrictOrNull(),
            wallDurationMilliseconds = workerRun.wallDurationMilliseconds,
            measuredExecutionWallDurationMilliseconds = measuredExecutionWallDurationMilliseconds,
            executedTrialCount = totalTrials,
            throughputTrialsPerSecond =
                if (measuredExecutionSeconds > 0.0) totalTrials / measuredExecutionSeconds else 0.0,
            endToEndThroughputTrialsPerSecond =
                if (endToEndSeconds > 0.0) totalTrials / endToEndSeconds else 0.0,
            p50TrialWallDurationMilliseconds =
                percentile(
                    summaries.flatMap { it.summary.trials }.map { it.wallDurationMilliseconds.toDouble() },
                    MEDIAN_PERCENTILE,
                ),
            p95TrialWallDurationMilliseconds =
                percentile(
                    summaries.flatMap { it.summary.trials }.map { it.wallDurationMilliseconds.toDouble() },
                    P95_PERCENTILE,
                ),
            p99TrialWallDurationMilliseconds =
                percentile(
                    summaries.flatMap { it.summary.trials }.map { it.wallDurationMilliseconds },
                    P99_PERCENTILE,
                ),
            phaseDurationsNanoseconds =
                summaries
                    .flatMap { it.summary.trials }
                    .flatMap { it.phaseDurationsNanoseconds.entries }
                    .groupBy { it.key }
                    .mapValues { (_, values) -> values.sumOf { it.value } },
            averageCpuCoresUsedDuringMeasurement = averageCpuCoresUsed,
            cpuMeasurementAvailableWorkerCount = cpuTimesNanoseconds.size,
            peakAggregateResidentSetBytesSampled = workerRun.peakAggregateResidentSetBytesSampled,
            sumOfWorkerResidentSetHighWaterBytes = totalResidentSetHighWaterBytes,
            resourceSamplesCsvFile = resourceSamplesFileName,
            workerProcesses = summaries,
            notes = benchmarkNotes(),
        )

    val reportFile =
        outputDirectory.resolve(
            "baseline-${arguments.workload.id}-${arguments.workers}workers-$distributionSuffix-$timestamp.json",
        )
    val trialsFile =
        outputDirectory.resolve(
            "trials-${arguments.workload.id}-${arguments.workers}workers-$distributionSuffix-$timestamp.csv",
        )
    val resourceSamplesFile = outputDirectory.resolve(resourceSamplesFileName)
    Files.writeString(trialsFile, createTrialsCsv(summaries))
    Files.writeString(resourceSamplesFile, createResourceSamplesCsv(workerRun.resourceSamples))
    Files.writeString(reportFile, gson.toJson(report))
    printBenchmarkSummary(report, reportFile, trialsFile)
    println("Resource samples: $resourceSamplesFile")
}

private fun benchmarkNotes(): List<String> =
    listOf(
        "The current topology is process-per-worker: each separate JVM runs one Trial at a time. " +
            "All workers complete warm-up before the coordinator releases a shared measured-phase start signal.",
        "trialDistribution=saturation keeps measured Trials per JVM constant as worker count changes; " +
            "trialDistribution=fixed-work keeps the total Trial set constant and distributes stable global Trial indices round-robin.",
        "Trials call the production ExecutorOfLudiiTrial directly. " +
            "Rust scheduling, JSON-RPC transport, SQLite persistence, and Tauri UI overhead are excluded.",
        "Each measured Trial receives a distinct game seed applied to the Context RNG. " +
            "The current executor does not consume the request's playout or per-agent seed fields, " +
            "so built-in AI randomness is not controlled by this harness.",
        "Configured game preparation is measured separately. " +
            "Each measured ExecutorOfLudiiTrial call also materializes its own source " +
            "and loads its configured game.",
        "Aggregate RSS is sampled from /proc every ${MEMORY_SAMPLE_INTERVAL_MILLIS} ms on Linux. " +
            "Worker VmHWM is read from /proc/self/status; these fields are null when /proc is unavailable.",
        "The sum of per-worker RSS high-water marks is not a simultaneous aggregate peak. " +
            "Prefer peakAggregateResidentSetBytesSampled when available.",
        "No explicit -Xmx is passed by the benchmark, so JVM heap sizing follows launcher defaults " +
            "unless JAVA_TOOL_OPTIONS overrides them. Compare the recorded JVM arguments.",
        "Per-Trial process CPU time includes all JVM threads (including nested AI threads and GC); " +
            "benchmarkThreadCpuDurationNanoseconds measures only the worker's calling thread. " +
            "Per-Trial process CPU deltas are valid for the current one-active-Trial-per-JVM topology; " +
            "future shared-JVM topology comparisons use process CPU only at the whole-measurement scope.",
        "Thread allocated bytes are an optional diagnostic measurement for the executing worker thread only. " +
            "They exclude allocations made by nested AI/GC threads and are not enabled in unprofiled default runs.",
        "Aggregate CPU core consumption is estimated from process CPU-time deltas divided by the common measured wall-clock interval.",
        "Host CPU model/governor and cgroup v2 CPU/memory limits are best-effort metadata; null means unavailable.",
        "Optional run context comes from VOLVELLE_BENCHMARK_RUN_LABEL, VOLVELLE_BENCHMARK_POWER_PROFILE, " +
            "VOLVELLE_BENCHMARK_POWER_SOURCE, and VOLVELLE_BENCHMARK_HOST_NOTES.",
    )

private fun printBenchmarkSummary(
    report: ReportOfLudiiBaseline,
    reportFile: Path,
    trialsFile: Path,
) {
    println("Ludii baseline report: $reportFile")
    println("Trial measurements: $trialsFile")
    println(
        "Executed ${report.executedTrialCount} Trials in ${report.measuredExecutionWallDurationMilliseconds}ms " +
            "measured time (${"%.2f".format(report.throughputTrialsPerSecond)} Trials/s); " +
            "end-to-end throughput: ${"%.2f".format(report.endToEndThroughputTrialsPerSecond)} Trials/s.",
    )
    report.peakAggregateResidentSetBytesSampled?.let { peak ->
        println("Peak sampled aggregate worker RSS: ${formatBytes(peak)}")
    } ?: println("Aggregate worker RSS sampling is unavailable on this operating system.")
    report.averageCpuCoresUsedDuringMeasurement?.let { cores ->
        println("Average worker process CPU consumption: ${"%.2f".format(cores)} logical cores")
    } ?: println("Worker process CPU-time sampling was unavailable for every worker.")
}

private fun startWorkers(
    arguments: BenchmarkArguments,
    outputDirectory: Path,
    timestamp: String,
    startFile: Path,
    workers: MutableList<RunningBenchmarkWorker>,
) {
    val javaExecutable = File(System.getProperty("java.home"), "bin/${if (isWindows()) "java.exe" else "java"}")
    require(javaExecutable.isFile) { "Java executable was not found at ${javaExecutable.absolutePath}." }
    val classpath =
        System
            .getProperty("java.class.path")
            ?.takeIf { it.isNotBlank() }
            ?: error("The benchmark JVM classpath is unavailable.")

    var didStartAllWorkers = false
    try {
        repeat(arguments.workers) { workerIndex ->
            val readyFile = outputDirectory.resolve("worker-$workerIndex-$timestamp.ready")
            val preparedFile = outputDirectory.resolve("worker-$workerIndex-$timestamp.prepared")
            val standardOutputFile = outputDirectory.resolve("worker-$workerIndex-$timestamp.stdout.log")
            val standardErrorFile = outputDirectory.resolve("worker-$workerIndex-$timestamp.stderr.log")
            val command =
                buildList {
                    add(javaExecutable.absolutePath)
                    if (arguments.includeJfr) {
                        val jfrFile = outputDirectory.resolve("worker-$workerIndex-$timestamp.jfr")
                        add("-XX:StartFlightRecording=filename=$jfrFile,settings=profile,dumponexit=true")
                    }
                    addAll(
                        listOf(
                            "-cp",
                            classpath,
                            "com.gabdumal.volvelle.diagnostics.ludii.BenchmarkOfLudiiBaselineKt",
                            "--worker",
                            "--worker-index",
                            workerIndex.toString(),
                            "--workers",
                            arguments.workers.toString(),
                            "--workload",
                            arguments.workload.id,
                            "--warmup-trials",
                            arguments.warmupTrials.toString(),
                            "--seed",
                            arguments.seed.toString(),
                            "--ready-file",
                            readyFile.toString(),
                            "--prepared-file",
                            preparedFile.toString(),
                            "--start-file",
                            startFile.toString(),
                        ),
                    )
                    if (arguments.includeThreadAllocation) add("--thread-allocation")
                    if (arguments.totalTrials != null) {
                        add("--total-trials")
                        add(arguments.totalTrials.toString())
                    } else {
                        add("--trials-per-worker")
                        add(arguments.trialsPerWorker.toString())
                    }
                }
            val startedAtEpochMilliseconds = System.currentTimeMillis()
            val process =
                ProcessBuilder(command)
                    .directory(File(System.getProperty("user.dir")))
                    .redirectOutput(standardOutputFile.toFile())
                    .redirectError(standardErrorFile.toFile())
                    .start()
            workers +=
                RunningBenchmarkWorker(
                    workerIndex = workerIndex,
                    process = process,
                    startedAtEpochMilliseconds = startedAtEpochMilliseconds,
                    readyFile = readyFile,
                    preparedFile = preparedFile,
                    standardOutputFile = standardOutputFile,
                    standardErrorFile = standardErrorFile,
                )
        }
        didStartAllWorkers = true
    } finally {
        if (!didStartAllWorkers) stopRunningWorkers(workers)
    }
}

private fun awaitWorkersPrepared(workers: List<RunningBenchmarkWorker>) {
    while (workers.any { worker -> !Files.isRegularFile(worker.preparedFile) }) {
        val failedWorker =
            workers.firstOrNull { worker -> !worker.process.isAlive && !Files.isRegularFile(worker.preparedFile) }
        if (failedWorker != null) {
            val standardError =
                failedWorker.standardErrorFile
                    .toFile()
                    .takeIf(File::isFile)
                    ?.readText()
                    .orEmpty()
            error(
                "Worker ${failedWorker.process.pid()} exited before completing its warm-up. " +
                    "stderr: $standardError",
            )
        }
        Thread.sleep(MEMORY_SAMPLE_INTERVAL_MILLIS)
    }
}

private fun stopRunningWorkers(workers: List<RunningBenchmarkWorker>) {
    var wasInterrupted = Thread.interrupted()
    try {
        workers.filter { it.process.isAlive }.forEach { it.process.destroy() }
        workers.filter { it.process.isAlive }.forEach { worker ->
            if (!waitForProcessExit(worker.process) { wasInterrupted = true }) {
                worker.process.destroyForcibly()
                waitForProcessExit(worker.process) { wasInterrupted = true }
            }
        }
    } finally {
        if (wasInterrupted) Thread.currentThread().interrupt()
    }
}

private fun waitForProcessExit(
    process: Process,
    onInterrupted: () -> Unit,
): Boolean {
    val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(PROCESS_SHUTDOWN_TIMEOUT_SECONDS)
    while (true) {
        val remainingNanos = deadline - System.nanoTime()
        if (remainingNanos <= 0L) return !process.isAlive

        try {
            return process.waitFor(remainingNanos, TimeUnit.NANOSECONDS)
        } catch (_: InterruptedException) {
            onInterrupted()
        }
    }
}

private fun readWorkerSummary(worker: RunningBenchmarkWorker): SummaryOfWorkerProcess {
    val exitCode = worker.process.exitValue()
    val standardErrorFile = worker.standardErrorFile.toFile()
    val standardError = standardErrorFile.takeIf(File::isFile)?.readText().orEmpty()
    check(exitCode == 0) {
        "Worker ${worker.process.pid()} exited with code $exitCode. stderr: $standardError"
    }
    val resultLine =
        worker.standardOutputFile
            .toFile()
            .readLines()
            .lastOrNull { it.startsWith(RESULT_MARKER) }
            ?: error("Worker ${worker.process.pid()} did not write a benchmark result. stderr: $standardError")
    val summary = gson.fromJson(resultLine.removePrefix(RESULT_MARKER), SummaryOfBaselineWorker::class.java)
    val startupDuration =
        worker.readyFile
            .toFile()
            .takeIf(File::isFile)
            ?.readText()
            ?.toLongOrNull()
            ?.minus(worker.startedAtEpochMilliseconds)
    return SummaryOfWorkerProcess(
        workerIndex = summary.workerIndex,
        processId = summary.processId,
        processStartupToReadyMilliseconds = startupDuration,
        summary = summary,
    )
}

private fun runBenchmarkWorker(arguments: BenchmarkArguments) {
    val workerIndex = requireNotNull(arguments.workerIndex) { "--worker-index is required for a child worker." }
    val readyFile = requireNotNull(arguments.readyFile) { "--ready-file is required for a child worker." }
    val preparedFile = requireNotNull(arguments.preparedFile) { "--prepared-file is required for a child worker." }
    val startFile = requireNotNull(arguments.startFile) { "--start-file is required for a child worker." }
    val sourceFile = Path.of("modules/service/src/test/resources/games", arguments.workload.gameFixture)
    require(Files.isRegularFile(sourceFile)) { "Benchmark game fixture was not found: $sourceFile." }
    val source = Files.readString(sourceFile)
    val loader = LoaderOfLudiiGame()
    val executor = ExecutorOfLudiiTrial(loader)
    val snapshotAfterJvmBootstrap = readSnapshotOfJvm()
    val metadataStartedAt = System.nanoTime()
    val metadata = inspectWorkload(loader, source, arguments.workload)
    val preparationStartedAt = System.nanoTime()
    loader.withMaterializedSource(source) { file ->
        loader.loadConfigured(file, metadata.selections)
    }
    val configuredGamePreparationMilliseconds = elapsedMilliseconds(preparationStartedAt)
    val startupAndPreflightMilliseconds = elapsedMilliseconds(metadataStartedAt)
    val snapshotAfterPreflight = readSnapshotOfJvm()
    val sourceSha256 = sha256(source.toByteArray())
    val ludiiJarSha256 = sha256(Path.of("modules/service/libs/Ludii-1.3.14.jar"))
    Files.createDirectories(readyFile.toAbsolutePath().parent)
    Files.writeString(readyFile, System.currentTimeMillis().toString())

    val warmupCount = arguments.warmupTrials
    val warmupStartedAt = System.nanoTime()
    repeat(warmupCount) { index ->
        val request =
            createRequest(
                arguments = arguments,
                metadata = metadata,
                source = source,
                workerIndex = workerIndex,
                trialNumber = index + 1,
                globalTrialIndex = null,
                warmupIndex = index,
            )
        verifySuccessfulExecution(executor.execute(request), "warm-up Trial ${index + 1}")
    }
    val warmupDurationMilliseconds = elapsedMilliseconds(warmupStartedAt)
    val snapshotAfterWarmup = readSnapshotOfJvm()
    val threadAllocationMeasurementEnabled = enableThreadAllocationMeasurement(arguments.includeThreadAllocation)
    Files.writeString(preparedFile, System.currentTimeMillis().toString())
    while (!Files.isRegularFile(startFile)) {
        Thread.sleep(MEMORY_SAMPLE_INTERVAL_MILLIS)
    }

    ManagementFactory
        .getMemoryPoolMXBeans()
        .filter { pool -> pool.type == MemoryType.HEAP }
        .forEach { pool -> pool.resetPeakUsage() }
    val gcBeansBefore = readGarbageCollectionMetrics()
    val processCpuTimeBefore = readProcessCpuTimeNanoseconds()
    ManagementFactory.getThreadMXBean().resetPeakThreadCount()
    val measurements = mutableListOf<TrialMeasurement>()
    var peakHeapUsedBytesDuringMeasurement = 0L
    val measuredStartedAtEpochMilliseconds = System.currentTimeMillis()
    val measuredStartedAt = System.nanoTime()
    repeat(trialCountForWorker(arguments, workerIndex)) { index ->
        ManagementFactory
            .getMemoryPoolMXBeans()
            .filter { pool -> pool.type == MemoryType.HEAP }
            .forEach { pool -> pool.resetPeakUsage() }
        val globalTrialIndex = globalTrialIndexForWorker(arguments, workerIndex, index)
        val request =
            createRequest(
                arguments = arguments,
                metadata = metadata,
                source = source,
                workerIndex = workerIndex,
                trialNumber = globalTrialIndex + 1,
                globalTrialIndex = globalTrialIndex,
                warmupIndex = null,
            )
        val snapshotBeforeTrial = readSnapshotOfJvm()
        val benchmarkThreadCpuTimeBefore = currentThreadCpuTimeNanoseconds()
        val threadAllocatedBytesBefore = currentThreadAllocatedBytes()
        val phaseDurations = mutableMapOf<PhaseOfLudiiTrialExecution, Long>()
        val startedAt = System.nanoTime()
        val outcome =
            verifySuccessfulExecution(
                executor.execute(
                    request,
                    ObserverOfLudiiTrialExecution { phase, durationNanoseconds ->
                        phaseDurations[phase] =
                            Math.addExact(phaseDurations.getOrDefault(phase, 0L), durationNanoseconds)
                    },
                ),
                "measured Trial ${index + 1}",
            )
        val wallDurationNanoseconds = System.nanoTime() - startedAt
        val wallDurationMilliseconds = wallDurationNanoseconds.toDouble() / NANOS_PER_MILLISECOND
        val benchmarkThreadCpuTimeAfter = currentThreadCpuTimeNanoseconds()
        val threadAllocatedBytesAfter = currentThreadAllocatedBytes()
        val processCpuTimeAfter = readProcessCpuTimeNanoseconds()
        val benchmarkThreadCpuDurationNanoseconds =
            elapsedCpuNanoseconds(benchmarkThreadCpuTimeBefore, benchmarkThreadCpuTimeAfter)
        val processCpuDurationNanoseconds =
            elapsedCpuNanoseconds(snapshotBeforeTrial.processCpuTimeNanoseconds, processCpuTimeAfter)
        val snapshotAfterTrial = readSnapshotOfJvm()
        peakHeapUsedBytesDuringMeasurement =
            maxOf(peakHeapUsedBytesDuringMeasurement, snapshotAfterTrial.heapPeakUsedBytes)
        val result = outcome.result
        measurements +=
            TrialMeasurement(
                workerIndex = workerIndex,
                trialNumber = globalTrialIndex + 1,
                globalTrialIndex = globalTrialIndex,
                seedOfGame = request.seedOfGame,
                seedOfPlayout = request.seedOfPlayout,
                seedsOfAgents = request.assignments.map { assignment -> assignment.seed },
                wallDurationNanoseconds = wallDurationNanoseconds,
                wallDurationMilliseconds = wallDurationMilliseconds,
                benchmarkThreadCpuDurationNanoseconds = benchmarkThreadCpuDurationNanoseconds,
                threadAllocatedBytesDelta =
                    elapsedCpuNanoseconds(
                        threadAllocatedBytesBefore,
                        threadAllocatedBytesAfter,
                    ),
                processCpuDurationNanoseconds = processCpuDurationNanoseconds,
                heapUsedBeforeBytes = snapshotBeforeTrial.heapUsedBytes,
                heapUsedAfterBytes = snapshotAfterTrial.heapUsedBytes,
                peakHeapUsedBytesDuringTrial = snapshotAfterTrial.heapPeakUsedBytes,
                garbageCollectionCountDelta =
                    (snapshotAfterTrial.garbageCollectionCount - snapshotBeforeTrial.garbageCollectionCount)
                        .coerceAtLeast(
                            0L,
                        ),
                garbageCollectionTimeMillisecondsDelta =
                    (
                        snapshotAfterTrial.garbageCollectionTimeMilliseconds -
                            snapshotBeforeTrial.garbageCollectionTimeMilliseconds
                    ).coerceAtLeast(0L),
                totalLoadedClassCountDelta =
                    (snapshotAfterTrial.totalLoadedClassCount - snapshotBeforeTrial.totalLoadedClassCount)
                        .coerceAtLeast(
                            0L,
                        ),
                unloadedClassCountDelta =
                    (snapshotAfterTrial.unloadedClassCount - snapshotBeforeTrial.unloadedClassCount).coerceAtLeast(0L),
                totalStartedThreadCountDelta =
                    (snapshotAfterTrial.totalStartedThreadCount - snapshotBeforeTrial.totalStartedThreadCount)
                        .coerceAtLeast(
                            0L,
                        ),
                liveThreadCountBefore = snapshotBeforeTrial.liveThreadCount,
                liveThreadCountAfter = snapshotAfterTrial.liveThreadCount,
                processResidentSetBytesBefore = snapshotBeforeTrial.processResidentSetBytes,
                processResidentSetBytesAfter = snapshotAfterTrial.processResidentSetBytes,
                phaseDurationsNanoseconds =
                    phaseDurations
                        .mapKeys { (phase, _) -> phase.name }
                        .toMutableMap()
                        .apply {
                            put(
                                "UNATTRIBUTED_OVERHEAD",
                                (wallDurationNanoseconds - values.sum()).coerceAtLeast(0L),
                            )
                        },
                ludiiPlaybackDurationMilliseconds = result.durationInMilliseconds,
                countOfSetupMoves = result.countOfSetupMoves,
                countOfPlayoutMoves = result.countOfPlayoutMoves,
                termination = outcome.termination,
            )
    }
    val measuredWallDurationNanoseconds = System.nanoTime() - measuredStartedAt
    val measuredWallDurationMilliseconds = TimeUnit.NANOSECONDS.toMillis(measuredWallDurationNanoseconds)
    val measuredFinishedAtEpochMilliseconds = System.currentTimeMillis()
    val metrics =
        readJvmMetrics(
            gcBeansBefore,
            processCpuTimeBefore,
            measuredWallDurationNanoseconds,
            peakHeapUsedBytesDuringMeasurement,
        )
    val snapshotAfterMeasurement = readSnapshotOfJvm()
    val durations = measurements.map { it.wallDurationMilliseconds }
    val playbackDurations = measurements.map { it.ludiiPlaybackDurationMilliseconds.toDouble() }
    val summary =
        SummaryOfBaselineWorker(
            workerIndex = workerIndex,
            processId = ProcessHandle.current().pid(),
            workload = arguments.workload.id,
            gameName = metadata.gameName,
            registeredAgentName = arguments.workload.registeredAgentName,
            ludiiVersion = main.Constants.LUDEME_VERSION,
            javaVersion = System.getProperty("java.version"),
            javaVendor = System.getProperty("java.vendor"),
            kotlinVersion = KotlinVersion.CURRENT.toString(),
            sourceSha256 = sourceSha256,
            benchmarkConfigurationSha256 = benchmarkConfigurationSha256(sourceSha256, metadata, arguments.workload),
            selectedOptions =
                metadata.selections.map { selection ->
                    "${selection.nameOfOption}=${selection.nameOfItem}"
                },
            ludiiJarSha256 = ludiiJarSha256,
            jvmMemoryAndProfilingArguments =
                ManagementFactory.getRuntimeMXBean().inputArguments.filter(::isRelevantJvmArgument),
            threadAllocationMeasurementEnabled = threadAllocationMeasurementEnabled,
            snapshotAfterJvmBootstrap = snapshotAfterJvmBootstrap,
            snapshotAfterPreflight = snapshotAfterPreflight,
            snapshotAfterWarmup = snapshotAfterWarmup,
            snapshotAfterMeasurement = snapshotAfterMeasurement,
            playerCount = metadata.playerCount,
            warmupTrialCount = warmupCount,
            measuredTrialCount = measurements.size,
            startupAndPreflightMilliseconds = startupAndPreflightMilliseconds,
            configuredGamePreparationMilliseconds = configuredGamePreparationMilliseconds,
            warmupDurationMilliseconds = warmupDurationMilliseconds,
            measuredStartedAtEpochMilliseconds = measuredStartedAtEpochMilliseconds,
            measuredFinishedAtEpochMilliseconds = measuredFinishedAtEpochMilliseconds,
            measuredWallDurationMilliseconds = measuredWallDurationMilliseconds,
            processCpuTimeNanosecondsDuringMeasurement = metrics.processCpuTimeNanosecondsDuringMeasurement,
            averageCpuCoresUsedDuringMeasurement = metrics.averageCpuCoresUsedDuringMeasurement,
            averageTrialWallDurationMilliseconds = durations.average(),
            medianTrialWallDurationMilliseconds = percentile(durations, MEDIAN_PERCENTILE),
            p95TrialWallDurationMilliseconds = percentile(durations, P95_PERCENTILE),
            averageLudiiPlaybackDurationMilliseconds = playbackDurations.average(),
            metrics = metrics,
            trials = measurements,
        )
    println(RESULT_MARKER + gsonCompact.toJson(summary))
}

private data class MetadataOfBenchmarkGame(
    val gameName: String,
    val playerCount: Int,
    val selections: List<SelectionOfOption>,
)

private fun inspectWorkload(
    loader: LoaderOfLudiiGame,
    source: String,
    workload: WorkloadOfLudiiBaseline,
): MetadataOfBenchmarkGame =
    loader.withMaterializedSource(source) { file ->
        val game = loader.loadDefault(file)
        val inspection = InspectorOfLudiiGame().inspect(game)
        val defaultOrigin =
            inspection.originDefinitions.single { it.kind == KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME }
        val validAgents = AIRegistry.generateValidAgentNames(game)
        require(workload.registeredAgentName in validAgents) {
            "Agent '${workload.registeredAgentName}' is not registered for '${game.name()}'. " +
                "Available agents: ${validAgents.joinToString()}"
        }
        val namesOfAvailableOptions = defaultOrigin.options.map { it.nameOfOption }.toSet()
        val unknownOverrides = workload.optionOverrides.keys - namesOfAvailableOptions
        require(unknownOverrides.isEmpty()) {
            "Workload '${workload.id}' overrides unknown Options: ${unknownOverrides.joinToString()}."
        }
        val selections =
            defaultOrigin.options.map { option ->
                val selectedItem = workload.optionOverrides[option.nameOfOption] ?: option.nameOfBaseItem
                require(selectedItem in option.namesOfAllowedItems) {
                    "Workload '${workload.id}' selects '$selectedItem' for Option '${option.nameOfOption}', " +
                        "but allowed Items are ${option.namesOfAllowedItems.joinToString()}."
                }
                SelectionOfOption(option.nameOfOption, selectedItem)
            }
        MetadataOfBenchmarkGame(
            gameName = game.name(),
            playerCount = game.players().count(),
            selections = selections,
        )
    }

internal fun seedOfTrialInBaseline(
    seedBase: Long,
    globalTrialIndex: Long?,
    workerIndex: Int,
    warmupIndex: Int?,
    warmupTrials: Int,
): Long {
    require(workerIndex >= 0) { "workerIndex cannot be negative." }
    require(warmupTrials >= 0) { "warmupTrials cannot be negative." }
    val globalOrdinal =
        if (globalTrialIndex != null) {
            require(globalTrialIndex >= 0L) { "globalTrialIndex cannot be negative." }
            require(warmupIndex == null) { "A measured Trial cannot also be a warm-up Trial." }
            globalTrialIndex
        } else {
            val index =
                requireNotNull(warmupIndex) { "A warm-up index is required when no global Trial index is supplied." }
            require(index in 0 until warmupTrials) { "warmupIndex is outside this worker's warm-up range." }
            -Math.addExact(Math.multiplyExact(workerIndex.toLong(), warmupTrials.toLong()), index + 1L)
        }
    return Math.addExact(seedBase, Math.multiplyExact(globalOrdinal, SEED_STRIDE))
}

private fun trialCountForWorker(
    arguments: BenchmarkArguments,
    workerIndex: Int,
): Int =
    arguments.totalTrials?.let { totalTrials ->
        trialCountForFixedWork(totalTrials, arguments.workers, workerIndex)
    } ?: arguments.trialsPerWorker

private fun globalTrialIndexForWorker(
    arguments: BenchmarkArguments,
    workerIndex: Int,
    localTrialIndex: Int,
): Int =
    arguments.totalTrials?.let {
        globalTrialIndexForFixedWork(workerIndex, localTrialIndex, arguments.workers)
    } ?: workerIndex * arguments.trialsPerWorker + localTrialIndex

internal fun trialCountForFixedWork(
    totalTrials: Int,
    workerCount: Int,
    workerIndex: Int,
): Int {
    require(totalTrials > 0) { "totalTrials must be positive." }
    require(workerCount > 0) { "workerCount must be positive." }
    require(totalTrials >= workerCount) { "totalTrials must be at least workerCount." }
    require(workerIndex in 0 until workerCount) { "workerIndex is outside the worker range." }
    return if (workerIndex >= totalTrials) 0 else (totalTrials - 1 - workerIndex) / workerCount + 1
}

internal fun globalTrialIndexForFixedWork(
    workerIndex: Int,
    localTrialIndex: Int,
    workerCount: Int,
): Int {
    require(workerIndex >= 0) { "workerIndex cannot be negative." }
    require(localTrialIndex >= 0) { "localTrialIndex cannot be negative." }
    require(workerCount > 0) { "workerCount must be positive." }
    require(workerIndex < workerCount) { "workerIndex is outside the worker range." }
    return Math.addExact(workerIndex, Math.multiplyExact(localTrialIndex, workerCount))
}

private fun createRequest(
    arguments: BenchmarkArguments,
    metadata: MetadataOfBenchmarkGame,
    source: String,
    workerIndex: Int,
    trialNumber: Int,
    globalTrialIndex: Int?,
    warmupIndex: Int?,
): RequestToExecuteLudiiTrial {
    val seedOfGame =
        seedOfTrialInBaseline(
            seedBase = arguments.seed,
            globalTrialIndex = globalTrialIndex?.toLong(),
            workerIndex = workerIndex,
            warmupIndex = warmupIndex,
            warmupTrials = arguments.warmupTrials,
        )
    val mapping =
        (1..metadata.playerCount).map { player ->
            MappingOfPlayerToAgent(player.toLong(), player.toLong())
        }
    val configuration =
        ConfigurationOfAgentForTrial(
            maxSecondsPerMove = arguments.workload.maxSecondsPerMove,
            maxIterationsPerMove = arguments.workload.maxIterationsPerMove,
            maxSearchDepthPerMove = arguments.workload.maxSearchDepthPerMove,
            leniency = null,
            parameters = JsonObject(),
        )
    return RequestToExecuteLudiiTrial(
        idOfSimulation = "baseline-${arguments.workload.id}-${arguments.workers}-workers",
        idOfTrial =
            if (globalTrialIndex ==
                null
            ) {
                "warmup-worker-$workerIndex-$trialNumber"
            } else {
                "baseline-trial-$globalTrialIndex"
            },
        numberOfTrial = trialNumber.toLong(),
        expectedLudiiVersion = main.Constants.LUDEME_VERSION,
        expectedJavaVersion = System.getProperty("java.version"),
        contentOfSource = source,
        selections = metadata.selections,
        seedOfGame = seedOfGame,
        seedOfPlayout = Math.addExact(seedOfGame, 1L),
        maxTurnsPerPlayer = arguments.workload.maxTurnsPerPlayer,
        mappingsOfPlayersToAgentsAtInitialization = mapping,
        assignments =
            mapping.map { entry ->
                AgentForTrial(
                    numberOfPlayer = entry.numberOfPlayer,
                    slotOfAgent = entry.slotOfAgent,
                    registeredAgentName = arguments.workload.registeredAgentName,
                    configuration = configuration,
                    seed = Math.addExact(seedOfGame, entry.slotOfAgent + 1L),
                )
            },
    )
}

private data class SuccessfulOutcome(
    val result: com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial,
    val termination: String,
)

private fun verifySuccessfulExecution(
    response: com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution,
    description: String,
): SuccessfulOutcome =
    when (val outcome = response.outcome) {
        is OutcomeOfLudiiTrialExecution.Completed -> SuccessfulOutcome(outcome.result, "completed")
        is OutcomeOfLudiiTrialExecution.Truncated -> SuccessfulOutcome(outcome.result, "truncated")
        is OutcomeOfLudiiTrialExecution.Failed -> error("$description failed: ${outcome.messageOfFailure}")
    }

private data class GarbageCollectionMetrics(
    val count: Long,
    val timeMilliseconds: Long,
)

private fun readGarbageCollectionMetrics(): GarbageCollectionMetrics =
    ManagementFactory.getGarbageCollectorMXBeans().fold(GarbageCollectionMetrics(0L, 0L)) { totals, bean ->
        GarbageCollectionMetrics(
            count = totals.count + bean.collectionCount.coerceAtLeast(0L),
            timeMilliseconds = totals.timeMilliseconds + bean.collectionTime.coerceAtLeast(0L),
        )
    }

private fun isRelevantJvmArgument(argument: String): Boolean =
    argument.startsWith("-Xms") ||
        argument.startsWith("-Xmx") ||
        argument.startsWith("-XX:MaxRAM") ||
        argument.startsWith("-XX:InitialRAMPercentage") ||
        argument.startsWith("-XX:MinRAMPercentage") ||
        argument.startsWith("-XX:MaxMetaspaceSize") ||
        argument.startsWith("-XX:CompressedClassSpaceSize") ||
        argument.startsWith("-XX:MaxDirectMemorySize") ||
        argument.startsWith("-Xss") ||
        argument.startsWith("-XX:NativeMemoryTracking") ||
        argument.startsWith("-XX:StartFlightRecording") ||
        argument.startsWith("-XX:+Use") ||
        argument.startsWith("-XX:-Use")

private fun enableThreadAllocationMeasurement(requested: Boolean): Boolean {
    if (!requested) return false
    val threadBean = ManagementFactory.getThreadMXBean() as? com.sun.management.ThreadMXBean ?: return false
    if (!threadBean.isThreadAllocatedMemorySupported) return false
    if (!threadBean.isThreadAllocatedMemoryEnabled) {
        try {
            threadBean.setThreadAllocatedMemoryEnabled(true)
        } catch (_: SecurityException) {
            return false
        }
    }
    return threadBean.isThreadAllocatedMemoryEnabled
}

private fun currentThreadAllocatedBytes(): Long? {
    val threadBean = ManagementFactory.getThreadMXBean() as? com.sun.management.ThreadMXBean ?: return null
    if (!threadBean.isThreadAllocatedMemorySupported || !threadBean.isThreadAllocatedMemoryEnabled) return null
    return threadBean.getThreadAllocatedBytes(Thread.currentThread().id).takeIf { allocatedBytes ->
        allocatedBytes >= 0L
    }
}

private fun elapsedCpuNanoseconds(
    before: Long?,
    after: Long?,
): Long? =
    if (before != null && after != null) {
        (after - before).coerceAtLeast(0L)
    } else {
        null
    }

private fun readJvmMetrics(
    before: GarbageCollectionMetrics,
    processCpuTimeBefore: Long?,
    measuredWallDurationNanoseconds: Long,
    peakHeapUsedBytesDuringMeasurement: Long,
): MetricsOfJvm {
    val memoryBean = ManagementFactory.getMemoryMXBean()
    val after = readGarbageCollectionMetrics()
    val processCpuTimeAfter = readProcessCpuTimeNanoseconds()
    val processCpuTimeDelta =
        if (processCpuTimeBefore != null && processCpuTimeAfter != null) {
            (processCpuTimeAfter - processCpuTimeBefore).coerceAtLeast(0L)
        } else {
            null
        }
    return MetricsOfJvm(
        heapUsedBytesAfterRun = memoryBean.heapMemoryUsage.used,
        heapCommittedBytesAfterRun = memoryBean.heapMemoryUsage.committed,
        heapMaximumBytes = memoryBean.heapMemoryUsage.max,
        peakHeapUsedBytes = peakHeapUsedBytesDuringMeasurement,
        garbageCollectionCount = (after.count - before.count).coerceAtLeast(0L),
        garbageCollectionTimeMilliseconds = (after.timeMilliseconds - before.timeMilliseconds).coerceAtLeast(0L),
        peakThreadCount = ManagementFactory.getThreadMXBean().peakThreadCount,
        processResidentSetBytes = readProcMemoryValue("VmRSS"),
        processResidentSetHighWaterBytes = readProcMemoryValue("VmHWM"),
        processCpuTimeNanosecondsDuringMeasurement = processCpuTimeDelta,
        averageCpuCoresUsedDuringMeasurement =
            processCpuTimeDelta?.takeIf { measuredWallDurationNanoseconds > 0L }?.let { cpuNanos ->
                cpuNanos.toDouble() / measuredWallDurationNanoseconds.toDouble()
            },
    )
}

private fun readSnapshotOfJvm(): SnapshotOfJvm {
    val memoryBean = ManagementFactory.getMemoryMXBean()
    val memory = memoryBean.heapMemoryUsage
    val threadBean = ManagementFactory.getThreadMXBean()
    val garbageCollection = readGarbageCollectionMetrics()
    return SnapshotOfJvm(
        heapUsedBytes = memory.used,
        heapCommittedBytes = memory.committed,
        heapPeakUsedBytes =
            ManagementFactory
                .getMemoryPoolMXBeans()
                .filter { pool -> pool.type == MemoryType.HEAP }
                .mapNotNull { pool -> pool.peakUsage?.used?.takeIf { used -> used >= 0L } }
                .sum(),
        nonHeapUsedBytes = memoryBean.nonHeapMemoryUsage.used,
        memoryPoolUsedBytes =
            ManagementFactory.getMemoryPoolMXBeans().associate { pool ->
                pool.name to (pool.usage?.used ?: 0L)
            },
        memoryPoolCommittedBytes =
            ManagementFactory.getMemoryPoolMXBeans().associate { pool ->
                pool.name to (pool.usage?.committed ?: 0L)
            },
        memoryPoolMaximumBytes =
            ManagementFactory.getMemoryPoolMXBeans().associate { pool ->
                pool.name to (pool.usage?.max ?: 0L)
            },
        memoryPoolPeakUsedBytes =
            ManagementFactory.getMemoryPoolMXBeans().associate { pool ->
                pool.name to (pool.peakUsage?.used ?: 0L)
            },
        processResidentSetBytes = readProcMemoryValue("VmRSS"),
        processCpuTimeNanoseconds = readProcessCpuTimeNanoseconds(),
        loadedClassCount = ManagementFactory.getClassLoadingMXBean().loadedClassCount,
        totalLoadedClassCount = ManagementFactory.getClassLoadingMXBean().totalLoadedClassCount,
        unloadedClassCount = ManagementFactory.getClassLoadingMXBean().unloadedClassCount,
        liveThreadCount = threadBean.threadCount,
        peakThreadCount = threadBean.peakThreadCount,
        totalStartedThreadCount = threadBean.totalStartedThreadCount,
        garbageCollectionCount = garbageCollection.count,
        garbageCollectionTimeMilliseconds = garbageCollection.timeMilliseconds,
    )
}

private fun currentThreadCpuTimeNanoseconds(): Long? {
    val threadBean = ManagementFactory.getThreadMXBean()
    if (!threadBean.isCurrentThreadCpuTimeSupported) return null
    if (!threadBean.isThreadCpuTimeEnabled) {
        try {
            threadBean.isThreadCpuTimeEnabled = true
        } catch (_: SecurityException) {
            return null
        }
    }
    return threadBean.currentThreadCpuTime.takeIf { value -> value >= 0L }
}

private fun benchmarkConfigurationSha256(
    sourceSha256: String,
    metadata: MetadataOfBenchmarkGame,
    workload: WorkloadOfLudiiBaseline,
): String {
    val canonicalConfiguration =
        buildString {
            appendLine("workload=${workload.id}")
            appendLine("source=$sourceSha256")
            appendLine("agent=${workload.registeredAgentName}")
            appendLine("maxTurnsPerPlayer=${workload.maxTurnsPerPlayer}")
            appendLine("maxSecondsPerMove=${workload.maxSecondsPerMove}")
            appendLine("maxIterationsPerMove=${workload.maxIterationsPerMove}")
            appendLine("maxSearchDepthPerMove=${workload.maxSearchDepthPerMove}")
            appendLine("playerCount=${metadata.playerCount}")
            metadata.selections.sortedBy { it.nameOfOption }.forEach { selection ->
                append(selection.nameOfOption.length)
                append(':')
                append(selection.nameOfOption)
                append(selection.nameOfItem.length)
                append(':')
                appendLine(selection.nameOfItem)
            }
        }
    return sha256(canonicalConfiguration.toByteArray())
}

private fun readProcessCpuTimeNanoseconds(): Long? = javaOsBean?.processCpuTime?.takeIf { value -> value >= 0L }

private fun sha256(path: Path): String =
    Files.newInputStream(path).buffered().use { input ->
        val digest = java.security.MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            digest.update(buffer, 0, read)
        }
        digest.digest().joinToString("") { byte -> "%02x".format(byte) }
    }

private fun sha256(content: ByteArray): String =
    java.security.MessageDigest
        .getInstance("SHA-256")
        .digest(content)
        .joinToString("") { byte -> "%02x".format(byte) }

private fun readHostName(): String? =
    try {
        java.net.InetAddress
            .getLocalHost()
            .hostName
    } catch (_: java.net.UnknownHostException) {
        null
    }

private fun readCpuGovernor(): String? =
    Path
        .of("/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor")
        .takeIf(Files::isRegularFile)
        ?.let { file -> Files.readString(file) }
        ?.trim()

private fun readCpuModel(): String? =
    Path
        .of("/proc/cpuinfo")
        .takeIf(Files::isRegularFile)
        ?.let { file -> Files.readAllLines(file) }
        ?.firstOrNull { line -> line.startsWith("model name") || line.startsWith("Hardware") }
        ?.substringAfter(':')
        ?.trim()

private fun readCgroupMemoryLimitBytes(): Long? = readCgroupValue("/sys/fs/cgroup/memory.max")?.toLongOrNull()

private fun readCgroupCpuQuotaCores(): Double? {
    val values = readCgroupValue("/sys/fs/cgroup/cpu.max")?.split(Regex("\\s+")) ?: return null
    val quota = values.getOrNull(0)?.toLongOrNull() ?: return null
    val period = values.getOrNull(1)?.toLongOrNull()?.takeIf { it > 0L } ?: return null
    return if (quota < 0L) null else quota.toDouble() / period.toDouble()
}

private fun readCgroupValue(path: String): String? {
    val file = Path.of(path)
    return file.takeIf(Files::isRegularFile)?.let { file -> Files.readString(file) }?.trim()
}

private fun readProcMemoryValue(label: String): Long? {
    val statusFile = Path.of("/proc/self/status")
    if (!Files.isRegularFile(statusFile)) return null
    val value =
        Files
            .readAllLines(statusFile)
            .firstOrNull { it.startsWith("$label:") }
            ?.substringAfter(':')
            ?.trim()
            ?.substringBefore(' ')
            ?.toLongOrNull()
    return value?.times(BYTES_PER_KIBIBYTE)
}

private fun readResidentSetBytes(processId: Long): Long? {
    val statusFile = Path.of("/proc", processId.toString(), "status")
    if (!Files.isRegularFile(statusFile)) return null
    val value =
        try {
            Files
                .readAllLines(statusFile)
                .firstOrNull { it.startsWith("VmRSS:") }
                ?.substringAfter(':')
                ?.trim()
                ?.substringBefore(' ')
                ?.toLongOrNull()
        } catch (_: IOException) {
            // A worker can exit between the existence check and reading /proc/<pid>/status.
            null
        }
    return value?.times(BYTES_PER_KIBIBYTE)
}

private fun createResourceSamplesCsv(samples: List<ResourceSample>): String =
    buildString {
        appendLine(
            "sampleIndex,elapsedNanoseconds,sampledAtEpochMilliseconds,aggregateResidentSetBytes," +
                "liveProcessCount,rssAvailableProcessCount,systemFreeMemoryBytes,systemCpuLoad," +
                "workerIndex,processId,processResidentSetBytes",
        )
        samples.forEach { sample ->
            val processSamples = sample.processes.ifEmpty { listOf(null) }
            processSamples.forEach { process ->
                appendLine(
                    listOf(
                        sample.sampleIndex,
                        sample.elapsedNanoseconds,
                        sample.sampledAtEpochMilliseconds,
                        sample.aggregateResidentSetBytes ?: "",
                        sample.liveProcessCount,
                        sample.rssAvailableProcessCount,
                        sample.systemFreeMemoryBytes ?: "",
                        sample.systemCpuLoad ?: "",
                        process?.workerIndex ?: "",
                        process?.processId ?: "",
                        process?.residentSetBytes ?: "",
                    ).joinToString(","),
                )
            }
        }
    }

private const val TRIALS_CSV_HEADER =
    "workerIndex,trialNumber,globalTrialIndex,seedOfGame,seedOfPlayout,seedsOfAgents," +
        "wallDurationNanoseconds,wallDurationMilliseconds,benchmarkThreadCpuDurationNanoseconds," +
        "threadAllocatedBytesDelta,processCpuDurationNanoseconds," +
        "heapUsedBeforeBytes,heapUsedAfterBytes,peakHeapUsedBytesDuringTrial," +
        "garbageCollectionCountDelta,garbageCollectionTimeMillisecondsDelta," +
        "totalLoadedClassCountDelta,unloadedClassCountDelta," +
        "totalStartedThreadCountDelta,liveThreadCountBefore,liveThreadCountAfter," +
        "processResidentSetBytesBefore,processResidentSetBytesAfter," +
        "sourceMaterializationNanoseconds,gamePreparationNanoseconds,requestValidationNanoseconds," +
        "trialInitializationNanoseconds,agentInitializationNanoseconds,playbackNanoseconds," +
        "resultMappingNanoseconds,agentCleanupNanoseconds,ludiiPlaybackDurationMilliseconds," +
        "countOfSetupMoves,countOfPlayoutMoves,termination"

private fun createTrialsCsv(summaries: List<SummaryOfWorkerProcess>): String =
    buildString {
        appendLine(TRIALS_CSV_HEADER)
        for (worker in summaries) {
            for (trial in worker.summary.trials) {
                appendLine(createTrialCsvRow(trial))
            }
        }
    }

private fun createTrialCsvRow(trial: TrialMeasurement): String =
    buildList<Any?> {
        addAll(
            listOf(
                trial.workerIndex,
                trial.trialNumber,
                trial.globalTrialIndex,
                trial.seedOfGame,
                trial.seedOfPlayout,
                trial.seedsOfAgents.joinToString(";"),
                trial.wallDurationNanoseconds,
                trial.wallDurationMilliseconds,
                trial.benchmarkThreadCpuDurationNanoseconds,
                trial.threadAllocatedBytesDelta,
                trial.processCpuDurationNanoseconds,
                trial.heapUsedBeforeBytes,
                trial.heapUsedAfterBytes,
                trial.peakHeapUsedBytesDuringTrial,
                trial.garbageCollectionCountDelta,
                trial.garbageCollectionTimeMillisecondsDelta,
                trial.totalLoadedClassCountDelta,
                trial.unloadedClassCountDelta,
                trial.totalStartedThreadCountDelta,
                trial.liveThreadCountBefore,
                trial.liveThreadCountAfter,
                trial.processResidentSetBytesBefore,
                trial.processResidentSetBytesAfter,
            ),
        )
        addAll(createTrialPhaseDurationCells(trial))
        addAll(
            listOf(
                trial.ludiiPlaybackDurationMilliseconds,
                trial.countOfSetupMoves,
                trial.countOfPlayoutMoves,
                trial.termination,
            ),
        )
    }.joinToString(",") { value -> value?.toString().orEmpty() }

private fun createTrialPhaseDurationCells(trial: TrialMeasurement): List<Long> =
    listOf(
        PhaseOfLudiiTrialExecution.SOURCE_MATERIALIZATION,
        PhaseOfLudiiTrialExecution.SOURCE_METADATA_PREPARATION,
        PhaseOfLudiiTrialExecution.OPTION_CONFIGURATION,
        PhaseOfLudiiTrialExecution.GAME_COMPILATION,
        PhaseOfLudiiTrialExecution.REQUEST_VALIDATION,
        PhaseOfLudiiTrialExecution.TRIAL_INITIALIZATION,
        PhaseOfLudiiTrialExecution.AGENT_INITIALIZATION,
        PhaseOfLudiiTrialExecution.PLAYBACK,
        PhaseOfLudiiTrialExecution.RESULT_MAPPING,
        PhaseOfLudiiTrialExecution.AGENT_CLEANUP,
    ).map { phase -> trial.phaseDurationsNanoseconds.getOrDefault(phase.name, 0L) }

private fun percentile(
    values: List<Double>,
    percentile: Double,
): Double {
    if (values.isEmpty()) return 0.0
    val sorted = values.sorted()
    val index = (ceil(percentile * sorted.size).toInt() - 1).coerceIn(sorted.indices)
    return sorted[index]
}

private fun elapsedMilliseconds(startedAtNanos: Long): Long =
    TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAtNanos)

private fun formatBytes(bytes: Long): String = "%.2f GiB".format(bytes.toDouble() / BYTES_PER_GIBIBYTE)

private fun isWindows(): Boolean = System.getProperty("os.name").startsWith("Windows", ignoreCase = true)

private fun printUsage() {
    println(
        """
        Volvelle Ludii baseline benchmark

        Run the current process-per-worker execution model:
          ./gradlew :diagnostics:run --args="--workers 2 --trials-per-worker 20 --warmup-trials 2"

        Options:
          --workers <count>              Separate JVM worker processes (default: 1; >4 requires explicit opt-in)
          --trials-per-worker <count>    Saturation mode: measured Trials per process (default: 10)
          --total-trials <count>         Fixed-work mode: total measured Trials distributed round-robin
          --warmup-trials <count>        Unreported warm-up Trials per process (default: 2)
          --workload <name>              One of the documented workload IDs
          --seed <long>                  Base seed for distinct Trial seeds
          --output-dir <path>            Report directory (default: build/reports/ludii-baseline)
          --jfr                          Record one Java Flight Recorder profile per worker
          --thread-allocation             Enable per-executing-thread allocated-byte measurement
          --allow-high-concurrency       Explicitly allow more than four worker JVMs
        """.trimIndent(),
    )
}

private const val BYTES_PER_KIBIBYTE = 1024L
private const val BYTES_PER_GIBIBYTE = 1_073_741_824L
private const val MILLISECONDS_PER_SECOND = 1_000.0
private const val NANOS_PER_SECOND = 1_000_000_000.0
private const val NANOS_PER_MILLISECOND = 1_000_000L
