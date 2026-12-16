package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import java.io.BufferedWriter
import java.io.IOException
import java.lang.management.ManagementFactory
import java.lang.management.MemoryUsage
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption.APPEND
import java.nio.file.StandardOpenOption.CREATE
import java.nio.file.StandardOpenOption.WRITE
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

/**
 * Optional append-only execution and JVM telemetry trace for benchmark campaigns.
 *
 * Tracing is disabled unless VOLVELLE_BACKEND_TRACE_DIRECTORY is set. Trace failures are
 * deliberately non-fatal: diagnostics must never change Trial execution semantics.
 */
internal class TracerOfLudiiRuntime(
    directory: Path?,
) {
    private val processId = ProcessHandle.current().pid()
    private val runtimeInstanceId =
        System.getenv(ENVIRONMENT_VARIABLE_OF_RUNTIME_INSTANCE_ID)?.takeIf(String::isNotBlank)
            ?: "pid-$processId"
    private val startedAtNanoseconds = System.nanoTime()
    private val nextSequence = AtomicLong(0)
    private val writer: BufferedWriter? = createWriter(directory, runtimeInstanceId)
    private val runtimeSampler: ScheduledExecutorService? =
        writer?.let {
            Executors
                .newSingleThreadScheduledExecutor { task ->
                    Thread(task, "volvelle-jvm-telemetry").apply { isDaemon = true }
                }.also { executor ->
                    executor.scheduleAtFixedRate(
                        ::recordRuntimeSample,
                        0,
                        RUNTIME_SAMPLE_INTERVAL_MILLISECONDS,
                        TimeUnit.MILLISECONDS,
                    )
                }
        }

    fun record(
        request: RequestToExecuteLudiiTrial,
        eventType: String,
        slotIndex: Int? = null,
        phase: String? = null,
        outcome: String? = null,
        durationNanoseconds: Long? = null,
    ) {
        appendLine(
            eventType = eventType,
            requestId = request.idOfTrial,
            trialId = request.idOfTrial,
            trialIndex = request.numberOfTrial,
            slotIndex = slotIndex,
            phase = phase,
            outcome = outcome,
            durationNanoseconds = durationNanoseconds,
        )
    }

    private fun recordRuntimeSample() {
        try {
            recordRuntimeSampleSafely()
        } catch (failure: SecurityException) {
            // A failed diagnostic sample must not terminate the scheduled sampler or alter
            // Trial execution. Subsequent samples may still succeed.
            System.err.println("Could not collect Ludii JVM runtime telemetry: ${failure.message}")
        }
    }

    private fun recordRuntimeSampleSafely() {
        val memory = ManagementFactory.getMemoryMXBean()
        val threads = ManagementFactory.getThreadMXBean()
        val classes = ManagementFactory.getClassLoadingMXBean()
        val heap = memory.heapMemoryUsage
        val nonHeap = memory.nonHeapMemoryUsage
        val garbageCollectors =
            ManagementFactory.getGarbageCollectorMXBeans().joinToString(prefix = "[", postfix = "]") { collector ->
                """
                {
                  "name":${quoteJson(collector.name)},
                  "collectionCount":${jsonMetric(collector.collectionCount)},
                  "collectionTimeMilliseconds":${jsonMetric(collector.collectionTime)}
                }
                """.trimIndent().replace('\n', ' ')
            }
        val memoryPools =
            ManagementFactory.getMemoryPoolMXBeans().joinToString(prefix = "[", postfix = "]") { pool ->
                """
                {
                  "name":${quoteJson(pool.name)},
                  "type":${quoteJson(pool.type.name)},
                  "usage":${memoryUsageJson(pool.usage)},
                  "peakUsage":${memoryUsageJson(pool.peakUsage)}
                }
                """.trimIndent().replace('\n', ' ')
            }
        val metrics =
            """
            {
              "heap":${memoryUsageJson(heap)},
              "nonHeap":${memoryUsageJson(nonHeap)},
              "memoryPools":$memoryPools,
              "garbageCollectors":$garbageCollectors,
              "liveThreadCount":${threads.threadCount},
              "peakThreadCount":${threads.peakThreadCount},
              "totalStartedThreadCount":${threads.totalStartedThreadCount},
              "loadedClassCount":${classes.loadedClassCount},
              "totalLoadedClassCount":${classes.totalLoadedClassCount},
              "unloadedClassCount":${classes.unloadedClassCount}
            }
            """.trimIndent().replace('\n', ' ')
        appendLine(
            eventType = "runtime_sample",
            requestId = null,
            trialId = null,
            trialIndex = null,
            slotIndex = null,
            phase = null,
            outcome = null,
            durationNanoseconds = null,
            runtimeMetrics = metrics,
        )
    }

    private fun appendLine(
        eventType: String,
        requestId: String?,
        trialId: String?,
        trialIndex: Long?,
        slotIndex: Int?,
        phase: String?,
        outcome: String?,
        durationNanoseconds: Long?,
        runtimeMetrics: String? = null,
    ) {
        val target = writer ?: return
        synchronized(target) {
            try {
                // Allocate sequence and timestamp while holding the same lock as the write so
                // concurrent Trial threads cannot append events out of sequence.
                val sequence = nextSequence.incrementAndGet()
                val fields =
                    mutableListOf(
                        "seq" to sequence.toString(),
                        "processId" to processId.toString(),
                        "runtimeInstanceId" to quoteJson(runtimeInstanceId),
                        "slotIndex" to (slotIndex?.toString() ?: "null"),
                        "requestId" to (requestId?.let(::quoteJson) ?: "null"),
                        "trialId" to (trialId?.let(::quoteJson) ?: "null"),
                        "trialIndex" to (trialIndex?.toString() ?: "null"),
                        "eventType" to quoteJson(eventType),
                        "phase" to (phase?.let(::quoteJson) ?: "null"),
                        "outcome" to (outcome?.let(::quoteJson) ?: "null"),
                        "durationNanoseconds" to (durationNanoseconds?.toString() ?: "null"),
                        "monotonicNanoseconds" to (System.nanoTime() - startedAtNanoseconds).toString(),
                        "wallClockUnixMilliseconds" to System.currentTimeMillis().toString(),
                    )
                if (runtimeMetrics != null) {
                    fields.add("runtimeMetrics" to runtimeMetrics)
                }
                val line =
                    fields.joinToString(prefix = "{", postfix = "}", separator = ",") { (key, value) ->
                        "${quoteJson(key)}:$value"
                    }
                target.append(line)
                target.newLine()
                target.flush()
            } catch (failure: IOException) {
                System.err.println("Could not write the Ludii execution trace: ${failure.message}")
            }
        }
    }

    fun close() {
        runtimeSampler?.shutdownNow()
        recordRuntimeSample()
        val target = writer ?: return
        synchronized(target) {
            try {
                target.close()
            } catch (failure: IOException) {
                System.err.println("Could not close the Ludii execution trace: ${failure.message}")
            }
        }
    }

    companion object {
        const val ENVIRONMENT_VARIABLE_OF_TRACE_DIRECTORY = "VOLVELLE_BACKEND_TRACE_DIRECTORY"
        const val ENVIRONMENT_VARIABLE_OF_RUNTIME_INSTANCE_ID = "VOLVELLE_RUNTIME_INSTANCE_ID"

        // Keep JVM telemetry materially denser than short fixed-work measurement windows.
        // Tracing is opt-in, so this cadence does not add overhead to normal runtime use.
        const val RUNTIME_SAMPLE_INTERVAL_MILLISECONDS = 100L

        val instance: TracerOfLudiiRuntime by lazy {
            val directory =
                System
                    .getenv(ENVIRONMENT_VARIABLE_OF_TRACE_DIRECTORY)
                    ?.takeIf(String::isNotBlank)
                    ?.let(Path::of)
            TracerOfLudiiRuntime(directory)
        }

        fun shared(): TracerOfLudiiRuntime = instance

        fun createWriter(
            directory: Path?,
            runtimeInstanceId: String,
        ): BufferedWriter? =
            try {
                directory?.let {
                    Files.createDirectories(it)
                    Files.newBufferedWriter(
                        it.resolve("runtime-$runtimeInstanceId.jsonl"),
                        StandardCharsets.UTF_8,
                        CREATE,
                        APPEND,
                        WRITE,
                    )
                }
            } catch (failure: IOException) {
                System.err.println("Could not open the Ludii execution trace: ${failure.message}")
                null
            }

        fun quoteJson(value: String): String =
            buildString {
                append('"')
                value.forEach { character ->
                    when (character) {
                        '"' -> append("\\\"")
                        '\\' -> append("\\\\")
                        '\b' -> append("\\b")
                        '\u000C' -> append("\\f")
                        '\n' -> append("\\n")
                        '\r' -> append("\\r")
                        '\t' -> append("\\t")
                        else ->
                            if (character.code < JSON_CONTROL_CHARACTER_LIMIT) {
                                append("\\u%04x".format(character.code))
                            } else {
                                append(character)
                            }
                    }
                }
                append('"')
            }

        private fun memoryUsageJson(usage: MemoryUsage?): String =
            usage?.let {
                """
                {
                  "initBytes":${jsonMetric(it.init)},
                  "usedBytes":${jsonMetric(it.used)},
                  "committedBytes":${jsonMetric(it.committed)},
                  "maxBytes":${jsonMetric(it.max)}
                }
                """.trimIndent().replace('\n', ' ')
            } ?: "null"

        private fun jsonMetric(value: Long): String = if (value < 0) "null" else value.toString()

        const val JSON_CONTROL_CHARACTER_LIMIT = 0x20
    }
}

internal fun tracerOfLudiiRuntime(): TracerOfLudiiRuntime = TracerOfLudiiRuntime.shared()
