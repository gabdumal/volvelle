package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.runtime.AdmissionOfLudiiRuntime
import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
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
import java.util.TreeSet
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/**
 * Coroutine-managed Trial RPC execution hosted by the unified Ludii runtime.
 *
 * Rust owns the outer Simulation FIFO and process supervision. This service validates local
 * Trial admission and delegates runtime-wide shared/exclusive leasing to [AdmissionOfLudiiRuntime].
 */
class ImplementationOfLudiiSimulationService private constructor(
    private val executeTrial: suspend (
        RequestToExecuteLudiiTrial,
        ObserverOfLudiiTrialExecution,
        () -> Unit,
    ) -> ResponseOfLudiiTrialExecution,
    private val parallelism: Int,
    private val isConcurrentExecutionEligible: (RequestToExecuteLudiiTrial) -> Boolean,
    private val executionDispatcher: kotlinx.coroutines.CoroutineDispatcher,
    private val orchestrationDispatcher: kotlinx.coroutines.CoroutineDispatcher,
    private val ownedExecutionDispatcher: ExecutorCoroutineDispatcher?,
    private val runtimeAdmission: AdmissionOfLudiiRuntime,
    private val tracer: TracerOfLudiiRuntime,
) : ServiceOfLudiiSimulation {
    /** Creates the production one-slot runtime service with an owned CPU dispatcher. */
    constructor(executorOfTrial: ExecutorOfLudiiTrial) : this(
        executorOfTrial,
        AdmissionOfLudiiRuntime(PRODUCTION_EXECUTION_PARALLELISM),
    )

    /** Shares the runtime-wide admission gate with inspection, compilation, and agent discovery. */
    constructor(
        executorOfTrial: ExecutorOfLudiiTrial,
        runtimeAdmission: AdmissionOfLudiiRuntime,
    ) : this(
        executorOfTrial,
        runtimeAdmission.maximumCountOfTrialSlots,
        { _ -> executorOfTrial.supportsSameJvmConcurrency() },
        createExecutionDispatcher(
            parallelism = runtimeAdmission.maximumCountOfTrialSlots,
            allowSameJvmConcurrentTrials = executorOfTrial.allowSameJvmConcurrentTrials,
        ),
        runtimeAdmission,
    )

    /**
     * Test and controlled-experiment seam for explicitly configured same-JVM parallelism.
     *
     * Any valid Trial request may share the JVM when the resource-admitted runtime capacity
     * is greater than one. Exclusive leases remain reserved for inspection and compilation.
     */
    constructor(
        executorOfTrial: ExecutorOfLudiiTrial,
        resourceAdmittedParallelism: Int,
    ) : this(
        executorOfTrial,
        resourceAdmittedParallelism,
        { _ -> executorOfTrial.supportsSameJvmConcurrency() },
        createExecutionDispatcher(
            parallelism = resourceAdmittedParallelism,
            allowSameJvmConcurrentTrials = executorOfTrial.allowSameJvmConcurrentTrials,
        ),
        AdmissionOfLudiiRuntime(resourceAdmittedParallelism),
    )

    /** Real-executor integration-test seam for asserting the runtime's exactly-once release trace. */
    internal constructor(
        executorOfTrial: ExecutorOfLudiiTrial,
        resourceAdmittedParallelism: Int,
        tracerForTesting: TracerOfLudiiRuntime,
    ) : this(
        executorOfTrial,
        resourceAdmittedParallelism,
        { _ -> executorOfTrial.supportsSameJvmConcurrency() },
        createExecutionDispatcher(
            parallelism = resourceAdmittedParallelism,
            allowSameJvmConcurrentTrials = executorOfTrial.allowSameJvmConcurrentTrials,
        ),
        AdmissionOfLudiiRuntime(resourceAdmittedParallelism),
        tracerForTesting,
    )

    private constructor(
        executorOfTrial: ExecutorOfLudiiTrial,
        parallelism: Int,
        isConcurrentExecutionEligible: (RequestToExecuteLudiiTrial) -> Boolean,
        dispatcher: ExecutorCoroutineDispatcher,
        runtimeAdmission: AdmissionOfLudiiRuntime,
        tracer: TracerOfLudiiRuntime = tracerOfLudiiRuntime(),
    ) : this(
        executeTrial = { request, observer, checkpoint ->
            executorOfTrial.execute(request, observerForExecution = observer, checkpoint = checkpoint)
        },
        parallelism = parallelism,
        isConcurrentExecutionEligible = isConcurrentExecutionEligible,
        executionDispatcher = dispatcher,
        orchestrationDispatcher = Dispatchers.Default,
        ownedExecutionDispatcher = dispatcher,
        runtimeAdmission = runtimeAdmission,
        tracer = tracer,
    )

    /** Test seam for deterministic scheduler, admission, and lifecycle tests. */
    internal constructor(
        executeTrial: suspend (RequestToExecuteLudiiTrial, () -> Unit) -> ResponseOfLudiiTrialExecution,
        parallelism: Int,
        dispatcherForExecution: kotlinx.coroutines.CoroutineDispatcher,
        dispatcherForOrchestration: kotlinx.coroutines.CoroutineDispatcher = dispatcherForExecution,
        isConcurrentExecutionEligible: (RequestToExecuteLudiiTrial) -> Boolean = { parallelism > 1 },
        tracerForTesting: TracerOfLudiiRuntime = tracerOfLudiiRuntime(),
    ) : this(
        executeTrial = { request, _, checkpoint -> executeTrial(request, checkpoint) },
        parallelism = parallelism,
        isConcurrentExecutionEligible = isConcurrentExecutionEligible,
        executionDispatcher = dispatcherForExecution,
        orchestrationDispatcher = dispatcherForOrchestration,
        ownedExecutionDispatcher = null,
        runtimeAdmission = AdmissionOfLudiiRuntime(parallelism),
        tracer = tracerForTesting,
    )

    private val job = SupervisorJob()
    private val scope =
        CoroutineScope(
            job + orchestrationDispatcher + CoroutineName("volvelle-ludii-trials"),
        )
    private val availableSlotIndices = TreeSet<Int>()
    private var nextUnusedSlotIndex = 0
    private val admissionLock = Any()
    private val inFlight = linkedMapOf<String, Deferred<ResponseOfLudiiTrialExecution>>()
    private var activeExclusiveRequestId: String? = null
    private val shutdownLock = Mutex()
    private var accepting = true
    private var shutdownCompleted = false

    init {
        require(parallelism >= PRODUCTION_EXECUTION_PARALLELISM) {
            "Ludii execution parallelism must be a positive integer."
        }
    }

    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> {
        tracer.record(request, "request_received")
        return when (val result = registerRequest(request)) {
            is RequestAdmission.Rejected -> {
                tracer.record(request, "admission_rejected", outcome = result.reason)
                rejectedFuture(result.reason)
            }
            is RequestAdmission.Accepted -> {
                result.request.task.start()
                result.request.response
            }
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
                availableSlotIndices.isEmpty() && nextUnusedSlotIndex >= parallelism ->
                    RequestAdmission.Rejected("Ludii execution capacity is unavailable.")
                else -> {
                    val slotIndex =
                        availableSlotIndices.pollFirst()
                            ?: nextUnusedSlotIndex.also { nextUnusedSlotIndex += 1 }
                    check(slotIndex < parallelism) { "The Trial-slot allocator exceeded its configured capacity." }
                    val accepted = createAcceptedRequest(request, slotIndex, mayShareJvm)
                    registerAcceptedRequest(request, accepted, mayShareJvm)
                    tracer.record(request, "admission_accepted", slotIndex = slotIndex)
                    RequestAdmission.Accepted(accepted)
                }
            }
        }

    private fun admissionRejectionReason(
        request: RequestToExecuteLudiiTrial,
        mayShareJvm: Boolean,
    ): String? =
        when {
            !accepting -> "The Ludii runtime is shutting down."
            request.idOfTrial in inFlight -> "The Trial request is already in flight."
            activeExclusiveRequestId != null ->
                "An exclusive Trial currently occupies this Ludii runtime."
            !mayShareJvm && inFlight.isNotEmpty() ->
                "This Trial requires an otherwise-idle Ludii runtime."
            else -> null
        }

    private fun createAcceptedRequest(
        request: RequestToExecuteLudiiTrial,
        slotIndex: Int,
        mayShareJvm: Boolean,
    ): AcceptedRequest {
        val executionResult = AtomicReference<ResponseOfLudiiTrialExecution?>()
        val response = CompletableFuture<ResponseOfLudiiTrialExecution>()
        val task =
            scope.async(
                context = CoroutineName("ludii-trial-${request.idOfTrial}"),
                start = CoroutineStart.LAZY,
            ) {
                val executeWithDedicatedDispatcher: suspend () -> ResponseOfLudiiTrialExecution = {
                    withContext(executionDispatcher) {
                        val context = currentCoroutineContext()
                        tracer.record(request, "execution_started", slotIndex = slotIndex)
                        val observer =
                            object : ObserverOfLudiiTrialExecution {
                                override fun phaseStarted(phase: PhaseOfLudiiTrialExecution) {
                                    tracer.record(
                                        request,
                                        "phase_started",
                                        slotIndex = slotIndex,
                                        phase = phase.name.lowercase(),
                                    )
                                }

                                override fun record(
                                    phase: PhaseOfLudiiTrialExecution,
                                    durationNanoseconds: Long,
                                ) {
                                    tracer.record(
                                        request,
                                        "phase_finished",
                                        slotIndex = slotIndex,
                                        phase = phase.name.lowercase(),
                                        durationNanoseconds = durationNanoseconds,
                                    )
                                }
                            }
                        executeTrial(request, observer) { context.ensureActive() }
                    }.also(executionResult::set)
                }
                if (mayShareJvm) {
                    runtimeAdmission.withTrialLease(executeWithDedicatedDispatcher)
                } else {
                    runtimeAdmission.withExclusiveLease(executeWithDedicatedDispatcher)
                }
            }
        return AcceptedRequest(request, slotIndex, task, response, executionResult)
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
            recordExecutionTerminal(accepted, failure)
            // The trace records terminal execution before the lease is released. The slot is
            // then made available before the response future invokes caller callbacks.
            releaseAdmission(accepted)
            completeResponse(accepted, failure)
        }
        accepted.response.whenComplete { _, _ ->
            if (accepted.response.isCancelled && accepted.task.isActive) {
                tracer.record(
                    accepted.request,
                    "cancellation_requested",
                    slotIndex = accepted.slotIndex,
                )
                accepted.task.cancel(CancellationException("The Trial RPC request was cancelled."))
            }
        }
    }

    private fun releaseAdmission(accepted: AcceptedRequest) {
        synchronized(admissionLock) {
            val requestId = accepted.request.idOfTrial
            if (inFlight.remove(requestId) === accepted.task) {
                if (activeExclusiveRequestId == requestId) {
                    activeExclusiveRequestId = null
                }
                // Record release before publishing the slot as reusable. Admission events are
                // written under this same lock, so the append-only trace cannot show a new
                // request occupying the slot before its previous release event.
                tracer.record(
                    accepted.request,
                    "slot_released",
                    slotIndex = accepted.slotIndex,
                )
                availableSlotIndices.add(accepted.slotIndex)
            }
        }
    }

    private fun recordExecutionTerminal(
        accepted: AcceptedRequest,
        failure: Throwable?,
    ) {
        when {
            failure is CancellationException ->
                tracer.record(
                    accepted.request,
                    "execution_cancelled",
                    slotIndex = accepted.slotIndex,
                    outcome = failure.message,
                )
            failure != null ->
                tracer.record(
                    accepted.request,
                    "execution_failed",
                    slotIndex = accepted.slotIndex,
                    outcome = failure.message ?: failure.javaClass.name,
                )
            else -> {
                val completedResult = accepted.executionResult.get()
                val outcome = completedResult?.outcome
                val eventType =
                    if (outcome is OutcomeOfLudiiTrialExecution.Failed) {
                        "execution_failed"
                    } else if (outcome == null) {
                        "execution_failed"
                    } else {
                        "execution_completed"
                    }
                tracer.record(
                    accepted.request,
                    eventType,
                    slotIndex = accepted.slotIndex,
                    outcome = outcome?.let { it::class.simpleName } ?: "missing_execution_result",
                )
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
        if (accepted.response.isDone) {
            tracer.record(
                accepted.request,
                "response_completed",
                slotIndex = accepted.slotIndex,
            )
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
                    task.cancel(CancellationException("The Ludii runtime shutdown deadline expired."))
                }
                val cancelled =
                    withTimeoutOrNull(cancellationGrace) {
                        tasks.joinAll()
                        true
                    } ?: false
                if (!cancelled) {
                    job.cancel(CancellationException("The Ludii runtime is being retired."))
                    return@withLock false
                }
            }

            scope.cancel()
            ownedExecutionDispatcher?.close()
            tracer.close()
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
        val request: RequestToExecuteLudiiTrial,
        val slotIndex: Int,
        val task: Deferred<ResponseOfLudiiTrialExecution>,
        val response: CompletableFuture<ResponseOfLudiiTrialExecution>,
        val executionResult: AtomicReference<ResponseOfLudiiTrialExecution?>,
    )

    private companion object {
        const val PRODUCTION_EXECUTION_PARALLELISM = 1
        val DEFAULT_DRAIN_TIMEOUT: Duration = 30.seconds
        val DEFAULT_CANCELLATION_GRACE: Duration = 5.seconds

        fun createExecutionDispatcher(
            parallelism: Int,
            allowSameJvmConcurrentTrials: Boolean,
        ): ExecutorCoroutineDispatcher {
            require(parallelism >= PRODUCTION_EXECUTION_PARALLELISM) {
                "Ludii execution parallelism must be a positive integer."
            }
            require(parallelism == PRODUCTION_EXECUTION_PARALLELISM || allowSameJvmConcurrentTrials) {
                "Concurrent Trial execution requires a resource-admitted multi-slot runtime."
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
