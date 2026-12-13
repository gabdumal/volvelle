package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExecutorCoroutineDispatcher
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.future.asCompletableFuture
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.Semaphore
import java.util.concurrent.atomic.AtomicInteger
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/**
 * Coroutine-managed RPC execution boundary for a reusable JVM worker.
 *
 * Production workers deliberately remain at one execution slot by default. Phase 2 permits
 * an explicit two-slot experimental prototype for its workload allowlist. Rust continues to own
 * the global FIFO and process admission; this service enforces only local slot capacity.
 */
class ImplementationOfLudiiSimulationService private constructor(
    private val executeTrial: suspend (RequestToExecuteLudiiTrial, () -> Unit) -> ResponseOfLudiiTrialExecution,
    private val parallelism: Int,
    private val executionDispatcher: kotlinx.coroutines.CoroutineDispatcher,
    private val orchestrationDispatcher: kotlinx.coroutines.CoroutineDispatcher,
    private val ownedExecutionDispatcher: ExecutorCoroutineDispatcher?,
) : ServiceOfLudiiSimulation {
    /** Creates the production one-slot worker service with an owned CPU dispatcher. */
    constructor(executorOfTrial: ExecutorOfLudiiTrial) : this(
        executorOfTrial,
        PRODUCTION_EXECUTION_PARALLELISM,
    )

    /**
     * Creates an explicitly configured experimental worker service.
     *
     * Production composition must use the one-argument constructor unless the worker has been
     * deliberately started with the Phase 2 experimental slot setting. The executor enforces
     * the workload allowlist before a Trial is initialized.
     */
    constructor(
        executorOfTrial: ExecutorOfLudiiTrial,
        experimentalParallelism: Int,
    ) : this(
        executorOfTrial,
        experimentalParallelism,
        createExecutionDispatcher(
            parallelism = experimentalParallelism,
            allowExperimentalConcurrentWorkloads = executorOfTrial.allowExperimentalConcurrentWorkloads,
        ),
    )

    private constructor(
        executorOfTrial: ExecutorOfLudiiTrial,
        parallelism: Int,
        dispatcher: ExecutorCoroutineDispatcher,
    ) : this(
        executeTrial = { request, checkpoint -> executorOfTrial.execute(request, checkpoint = checkpoint) },
        parallelism = parallelism,
        executionDispatcher = dispatcher,
        orchestrationDispatcher = Dispatchers.Default,
        ownedExecutionDispatcher = dispatcher,
    )

    /** Test seam for deterministic scheduler, admission, and lifecycle tests. */
    internal constructor(
        executeTrial: suspend (RequestToExecuteLudiiTrial, () -> Unit) -> ResponseOfLudiiTrialExecution,
        parallelism: Int,
        dispatcherForExecution: kotlinx.coroutines.CoroutineDispatcher,
        dispatcherForOrchestration: kotlinx.coroutines.CoroutineDispatcher = dispatcherForExecution,
    ) : this(
        executeTrial,
        parallelism,
        dispatcherForExecution,
        dispatcherForOrchestration,
        null,
    )

    private val job = SupervisorJob()
    private val scope =
        CoroutineScope(
            job + orchestrationDispatcher + CoroutineName("volvelle-ludii-worker"),
        )
    private val admission = Semaphore(parallelism)
    private val admissionLock = Any()
    private val inFlight = linkedMapOf<String, Deferred<ResponseOfLudiiTrialExecution>>()
    private val shutdownLock = Mutex()
    private var accepting = true
    private var shutdownCompleted = false

    init {
        require(parallelism in PRODUCTION_EXECUTION_PARALLELISM..MAX_EXPERIMENTAL_EXECUTION_PARALLELISM) {
            "Ludii execution parallelism must be between one and two during Phase 2."
        }
    }

    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> {
        val requestId = request.idOfTrial
        val accepted =
            synchronized(admissionLock) {
                when {
                    !accepting -> return rejectedFuture("The Ludii worker is shutting down.")
                    requestId in inFlight -> return rejectedFuture("The Trial request is already in flight.")
                    !admission.tryAcquire() -> return rejectedFuture("Ludii execution capacity is unavailable.")
                }

                val task =
                    scope.async(
                        context = CoroutineName("ludii-trial-$requestId"),
                        start = CoroutineStart.LAZY,
                    ) {
                        withContext(executionDispatcher) {
                            val context = currentCoroutineContext()
                            executeTrial(request) { context.ensureActive() }
                        }
                    }
                val response = task.asCompletableFuture()
                inFlight[requestId] = task
                task.invokeOnCompletion {
                    synchronized(admissionLock) {
                        if (inFlight.remove(requestId) === task) {
                            admission.release()
                        }
                    }
                }
                AcceptedRequest(task, response)
            }

        // Registration and the completion hook are installed before a short Trial can start.
        // Start outside the lock so no Ludii work can execute while admission is locked.
        accepted.task.start()
        return accepted.response
    }

    /**
     * Stops admission, drains accepted requests, and closes the owned dispatcher.
     *
     * Returns false only when a synchronous Ludii call did not reach a cancellation checkpoint
     * within the drain and cancellation windows. In that case the dispatcher is deliberately not
     * closed while its thread is still executing; the Rust process supervisor must retire the JVM.
     */
    suspend fun shutdown(
        drainTimeout: Duration = DEFAULT_DRAIN_TIMEOUT,
        cancellationGrace: Duration = DEFAULT_CANCELLATION_GRACE,
    ): Boolean =
        shutdownLock.withLock {
            if (shutdownCompleted) {
                return@withLock true
            }

            val tasks =
                synchronized(admissionLock) {
                    accepting = false
                    inFlight.values.toList()
                }

            val drained =
                withTimeoutOrNull(drainTimeout) {
                    tasks.joinAll()
                    true
                } ?: false

            if (!drained) {
                tasks.forEach { task ->
                    task.cancel(CancellationException("The Ludii worker shutdown deadline expired."))
                }
                val cancelled =
                    withTimeoutOrNull(cancellationGrace) {
                        tasks.joinAll()
                        true
                    } ?: false
                if (!cancelled) {
                    job.cancel(CancellationException("The Ludii worker is being retired."))
                    return@withLock false
                }
            }

            scope.cancel()
            ownedExecutionDispatcher?.close()
            shutdownCompleted = true
            true
        }

    internal fun snapshot(): SnapshotOfLudiiSimulationService =
        synchronized(admissionLock) {
            SnapshotOfLudiiSimulationService(
                acceptingRequests = accepting,
                activeRequestIds = inFlight.keys.toSet(),
                capacity = parallelism,
            )
        }

    private fun rejectedFuture(message: String): CompletableFuture<ResponseOfLudiiTrialExecution> =
        CompletableFuture.failedFuture(RejectedExecutionException(message))

    private data class AcceptedRequest(
        val task: Deferred<ResponseOfLudiiTrialExecution>,
        val response: CompletableFuture<ResponseOfLudiiTrialExecution>,
    )

    private companion object {
        const val PRODUCTION_EXECUTION_PARALLELISM = 1
        const val MAX_EXPERIMENTAL_EXECUTION_PARALLELISM = 2
        val DEFAULT_DRAIN_TIMEOUT: Duration = 30.seconds
        val DEFAULT_CANCELLATION_GRACE: Duration = 5.seconds

        fun createExecutionDispatcher(
            parallelism: Int,
            allowExperimentalConcurrentWorkloads: Boolean,
        ): ExecutorCoroutineDispatcher {
            require(parallelism in PRODUCTION_EXECUTION_PARALLELISM..MAX_EXPERIMENTAL_EXECUTION_PARALLELISM) {
                "Ludii execution parallelism must be between one and two during Phase 2."
            }
            require(parallelism == PRODUCTION_EXECUTION_PARALLELISM || allowExperimentalConcurrentWorkloads) {
                "Two-slot execution requires the source-audited experimental workload allowlist."
            }
            val nextThreadNumber = AtomicInteger(0)
            return Executors
                .newFixedThreadPool(parallelism) { task ->
                    Thread(task, "ludii-trial-${nextThreadNumber.incrementAndGet()}").apply {
                        isDaemon = true
                    }
                }.asCoroutineDispatcher()
        }
    }
}

internal data class SnapshotOfLudiiSimulationService(
    val acceptingRequests: Boolean,
    val activeRequestIds: Set<String>,
    val capacity: Int,
) {
    val activeSlotCount: Int
        get() = activeRequestIds.size
}
