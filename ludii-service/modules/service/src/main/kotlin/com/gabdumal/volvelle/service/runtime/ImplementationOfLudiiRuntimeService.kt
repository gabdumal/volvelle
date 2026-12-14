package com.gabdumal.volvelle.service.runtime

import com.gabdumal.volvelle.transport.ServiceOfVolvelle
import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiAgents
import com.gabdumal.volvelle.transport.ludii.dto.LudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.LudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.RejectedExecutionException
import kotlin.coroutines.coroutineContext
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** One JSON-RPC service surface for all Ludii operations hosted by the runtime JVM. */
class ImplementationOfLudiiRuntimeService(
    private val serviceOfGame: ServiceOfGame,
    private val serviceOfAgents: ServiceOfLudiiAgents,
    private val serviceOfSimulation: ServiceOfLudiiSimulation,
    private val admission: AdmissionOfLudiiRuntime,
) : ServiceOfVolvelle {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default + CoroutineName("volvelle-ludii-runtime"))
    private val lock = Any()
    private val operationJobs = ConcurrentHashMap.newKeySet<Job>()
    private var isAccepting = true

    override fun inspectGame(request: RequestToInspectGame): CompletableFuture<ResponseOfLudiiGameInspection> =
        runExclusive { serviceOfGame.inspectGame(request) }

    override fun compileGame(request: RequestToCompileGame): CompletableFuture<ResponseOfLudiiGameCompilation> =
        runExclusive { serviceOfGame.compileGame(request) }

    override fun listLudiiAgentsForGame(request: RequestToInspectLudiiAgents): CompletableFuture<LudiiAgentsForGame> =
        runExclusive { serviceOfAgents.listLudiiAgentsForGame(request) }

    override fun inspectLudiiAgents(
        request: RequestToInspectLudiiAgentConfigurations,
    ): CompletableFuture<List<LudiiRegisteredAgent>> = runExclusive { serviceOfAgents.inspectLudiiAgents(request) }

    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> =
        synchronized(lock) {
            if (isAccepting) {
                serviceOfSimulation.executeLudiiTrial(request)
            } else {
                CompletableFuture.failedFuture(RejectedExecutionException("The Ludii runtime is shutting down."))
            }
        }

    /** Stops accepting inspection/compile/agent requests and drains those already admitted. */
    suspend fun shutdown() {
        admission.closeAdmission()
        val jobs =
            synchronized(lock) {
                isAccepting = false
                operationJobs.toList()
            }
        jobs.joinAll()
        scope.cancel()
    }

    private fun <T> runExclusive(operation: () -> CompletableFuture<T>): CompletableFuture<T> {
        val response = CompletableFuture<T>()
        val job =
            synchronized(lock) {
                if (!isAccepting) {
                    return CompletableFuture.failedFuture(
                        RejectedExecutionException("The Ludii runtime is shutting down."),
                    )
                }

                scope
                    .launch(start = CoroutineStart.LAZY) {
                        try {
                            val result =
                                admission.withExclusiveLease {
                                    coroutineContext.ensureActive()
                                    // The underlying handler is synchronous Ludii work on an executor.
                                    // Invoke it before entering NonCancellable so a request cancelled while
                                    // queued cannot start work. Once started, retain the exclusive lease
                                    // until the handler really returns, even if the RPC is cancelled.
                                    val operationResult = operation()
                                    withContext(NonCancellable) { operationResult.awaitResult() }
                                }
                            response.complete(result)
                        } catch (failure: CancellationException) {
                            response.cancel(false)
                            throw failure
                        }
                    }.also(operationJobs::add)
            }

        job.invokeOnCompletion { failure ->
            operationJobs.remove(job)
            if (failure != null && !response.isDone) {
                response.completeExceptionally(failure)
            }
        }
        response.whenComplete { _, _ ->
            if (response.isCancelled) {
                job.cancel(CancellationException("The Ludii RPC request was cancelled."))
            }
        }
        job.start()
        return response
    }

    private suspend fun <T> CompletableFuture<T>.awaitResult(): T =
        suspendCancellableCoroutine { continuation ->
            whenComplete { result, failure ->
                if (failure == null) {
                    continuation.resume(result)
                } else {
                    continuation.resumeWithException(failure.cause ?: failure)
                }
            }
        }
}
