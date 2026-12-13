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
import java.util.concurrent.atomic.AtomicReference
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/**
 * Coroutine-managed RPC execution boundary for a reusable JVM worker.
 *
 * Rust owns process supervision and global Trial admission. This service independently applies
 * an exclusive-request gate for workloads that are not certified for same-JVM overlap, while
 * allowing the audited workload to use the configured local shared slots.
 */
class ImplementationOfLudiiSimulationService private constructor(
    private val executeTrial: suspend (RequestToExecuteLudiiTrial, () -> Unit) -> ResponseOfLudiiTrialExecution,
    private val parallelism: Int,
    private val isConcurrentExecutionEligible: (RequestToExecuteLudiiTrial) -> Boolean,
    private val executionDispatcher: kotlinx.coroutines.CoroutineDispatcher,
    private val orchestrationDispatcher: kotlinx.coroutines.CoroutineDispatcher,
    private val ownedExecutionDispatcher: ExecutorCoroutineDispatcher?,
) : ServiceOfLudiiSimulation {
    /** Creates the production one-slot worker service with an owned CPU dispatcher. */
    constructor(executorOfTrial: ExecutorOfLudiiTrial) : this(
        executorOfTrial,
        PRODUCTION_EXECUTION_PARALLELISM,
        executorOfTrial::isEligibleForSameJvmConcurrency,
        createExecutionDispatcher(
            parallelism = PRODUCTION_EXECUTION_PARALLELISM,
            allowExperimentalConcurrentWorkloads = false,
        ),
    )

    /**
     * Creates an explicitly configured experimental worker service.
     *
     * Composition uses the slot count configured for this supervised JVM. The executor marks
     * only source-audited requests as shareable; all other requests are accepted exclusively.
     */
    constructor(
        executorOfTrial: ExecutorOfLudiiTrial,
        experimentalParallelism: Int,
    ) : this(
        executorOfTrial,
        experimentalParallelism,
        executorOfTrial::isEligibleForSameJvmConcurrency,
        createExecutionDispatcher(
            parallelism = experimentalParallelism,
            allowExperimentalConcurrentWorkloads = executorOfTrial.allowExperimentalConcurrentWorkloads,
        ),
    )

    private constructor(
        executorOfTrial: ExecutorOfLudiiTrial,
        parallelism: Int,
        isConcurrentExecutionEligible: (RequestToExecuteLudiiTrial) -> Boolean,
        dispatcher: ExecutorCoroutineDispatcher,
    ) : this(
        executeTrial = { request, checkpoint -> executorOfTrial.execute(request, checkpoint = checkpoint) },
        parallelism = parallelism,
        isConcurrentExecutionEligible = isConcurrentExecutionEligible,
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
        isConcurrentExecutionEligible: (RequestToExecuteLudiiTrial) -> Boolean = { parallelism > 1 },
    ) : this(
        executeTrial,
        parallelism,
        isConcurrentExecutionEligible,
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
    private var activeExclusiveRequestId: String? = null
    private val shutdownLock = Mutex()
    private var accepting = true
    private var shutdownCompleted = false

    init {
        require(parallelism in PRODUCTION_EXECUTION_PARALLELISM..MAX_EXPERIMENTAL_EXECUTION_PARALLELISM) {
            "Ludii execution parallelism must be between one and two during Phase 3."
        }
    }

    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> =
        when (val result = registerRequest(request)) {
            is RequestAdmission.Rejected -> rejectedFuture(result.reason)
            is RequestAdmission.Accepted -> {
                result.request.task.start()
                result.request.response
            }
        }

    /**
     * Atomically validates admission, reserves a slot, and registers the lazy Trial task.
     *
     * Starting the task is intentionally left to [executeLudiiTrial], after this method releases
     * [admissionLock], so Ludii work never begins while admission state is locked.
     */
    private fun registerRequest(request: RequestToExecuteLudiiTrial): RequestAdmission =
        synchronized(admissionLock) {
            val mayShareJvm = parallelism > 1 && isConcurrentExecutionEligible(request)
            val rejection = admissionRejectionReason(request, mayShareJvm)
            when {
                rejection != null -> RequestAdmission.Rejected(rejection)
                !admission.tryAcquire() ->
                    RequestAdmission.Rejected("Ludii execution capacity is unavailable.")
                else -> {
                    val accepted = createAcceptedRequest(request)
                    registerAcceptedRequest(request, accepted, mayShareJvm)
                    RequestAdmission.Accepted(accepted)
                }
            }
        }

    private fun admissionRejectionReason(
        request: RequestToExecuteLudiiTrial,
        mayShareJvm: Boolean,
    ): String? =
        when {
            !accepting -> "The Ludii worker is shutting down."
            request.idOfTrial in inFlight -> "The Trial request is already in flight."
            activeExclusiveRequestId != null ->
                "An isolated Trial currently occupies this Ludii JVM."
            !mayShareJvm && inFlight.isNotEmpty() ->
                "This Trial requires an otherwise-idle Ludii JVM."
            else -> null
        }

    private fun createAcceptedRequest(request: RequestToExecuteLudiiTrial): AcceptedRequest {
        val executionResult = AtomicReference<ResponseOfLudiiTrialExecution?>()
        val response = CompletableFuture<ResponseOfLudiiTrialExecution>()
        val task =
            scope.async(
                context = CoroutineName("ludii-trial-${request.idOfTrial}"),
                start = CoroutineStart.LAZY,
            ) {
                withContext(executionDispatcher) {
                    val context = currentCoroutineContext()
                    executeTrial(request) { context.ensureActive() }
                }.also(executionResult::set)
            }
        return AcceptedRequest(task, response, executionResult)
    }

    private fun registerAcceptedRequest(
        request: RequestToExecuteLudiiTrial,
        accepted: AcceptedRequest,
        mayShareJvm: Boolean,
    ) {
        val requestId = request.idOfTrial
        inFlight[requestId] = accepted.task
        if (!mayShareJvm) {
            activeExclusiveRequestId = requestId
        }

        accepted.task.invokeOnCompletion { failure ->
            // Release process-local admission before publishing RPC completion. A caller may
            // submit its next request from a future completion callback.
            releaseAdmission(requestId, accepted.task)
            completeResponse(accepted, failure)
        }
        accepted.response.whenComplete { _, _ ->
            if (accepted.response.isCancelled) {
                accepted.task.cancel(CancellationException("The Trial RPC request was cancelled."))
            }
        }
    }

    private fun releaseAdmission(
        requestId: String,
        task: Deferred<ResponseOfLudiiTrialExecution>,
    ) {
        synchronized(admissionLock) {
            if (inFlight.remove(requestId) === task) {
                if (activeExclusiveRequestId == requestId) {
                    activeExclusiveRequestId = null
                }
                admission.release()
            }
        }
    }

    private fun completeResponse(
        accepted: AcceptedRequest,
        failure: Throwable?,
    ) {
        when {
            failure is CancellationException -> accepted.response.cancel(false)
            failure != null -> accepted.response.completeExceptionally(failure)
            else -> {
                val completedResult = accepted.executionResult.get()
                if (completedResult == null) {
                    accepted.response.completeExceptionally(
                        IllegalStateException("The Ludii Trial completed without an execution result."),
                    )
                } else {
                    accepted.response.complete(completedResult)
                }
            }
        }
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

    private sealed interface RequestAdmission {
        data class Accepted(
            val request: AcceptedRequest,
        ) : RequestAdmission

        data class Rejected(
            val reason: String,
        ) : RequestAdmission
    }

    private data class AcceptedRequest(
        val task: Deferred<ResponseOfLudiiTrialExecution>,
        val response: CompletableFuture<ResponseOfLudiiTrialExecution>,
        val executionResult: AtomicReference<ResponseOfLudiiTrialExecution?>,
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
                "Ludii execution parallelism must be between one and two during Phase 3."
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
