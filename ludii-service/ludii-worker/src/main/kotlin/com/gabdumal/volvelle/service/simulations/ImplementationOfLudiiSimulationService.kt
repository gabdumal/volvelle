package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import java.util.concurrent.Callable
import java.util.concurrent.CancellationException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutionException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** Executes Trial requests; Rust owns scheduling and the global concurrency limit. */
class ImplementationOfLudiiSimulationService private constructor(
    private val executeTrial: (RequestToExecuteLudiiTrial, () -> Unit) -> ResponseOfLudiiTrialExecution,
    private val executor: ExecutorService,
) : ServiceOfLudiiSimulation {
    constructor(executorOfTrial: ExecutorOfLudiiTrial) : this(
        executorOfTrial::execute,
        newExecutor(),
    )

    internal constructor(
        executor: ExecutorService,
        executeTrial: (RequestToExecuteLudiiTrial, () -> Unit) -> ResponseOfLudiiTrialExecution,
    ) : this(executeTrial, executor)

    private val lock = Any()
    private val accepting = AtomicBoolean(true)
    private val inFlight = ConcurrentHashMap<String, RunningTrial>()

    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> {
        val response = CompletableFuture<ResponseOfLudiiTrialExecution>()

        synchronized(lock) {
            if (!accepting.get()) {
                return failedFuture("The Ludii worker is shutting down.")
            }
            if (inFlight.containsKey(request.idOfTrial)) {
                return failedFuture("The Trial request is already in flight.")
            }

            lateinit var runningTrial: RunningTrial
            val task =
                object : FutureTask<Unit>(
                    Callable {
                        response.complete(executeTrial(request, ::checkNotInterrupted))
                        Unit
                    },
                ) {
                    override fun done() {
                        try {
                            get()
                        } catch (failure: CancellationException) {
                            response.completeExceptionally(failure)
                        } catch (failure: ExecutionException) {
                            response.completeExceptionally(failure.cause ?: failure)
                        } catch (failure: InterruptedException) {
                            Thread.currentThread().interrupt()
                            response.completeExceptionally(failure)
                        }
                    }
                }
            runningTrial = RunningTrial(task, response)
            inFlight[request.idOfTrial] = runningTrial

            response.whenComplete { _, _ ->
                if (response.isCancelled) {
                    task.cancel(true)
                }
            }

            try {
                executor.execute {
                    try {
                        task.run()
                    } finally {
                        // FutureTask.done() runs immediately on cancellation, before
                        // an interrupted Ludii call has necessarily stopped. Retain the
                        // ID until the executor wrapper has actually returned.
                        inFlight.remove(request.idOfTrial, runningTrial)
                    }
                }
            } catch (failure: RejectedExecutionException) {
                inFlight.remove(request.idOfTrial, runningTrial)
                response.completeExceptionally(failure)
            }
        }

        return response
    }

    /** Stops new work, allows active Trials to finish, then interrupts anything still running. */
    fun shutdown(): Boolean {
        val activeTrials =
            synchronized(lock) {
                accepting.set(false)
                inFlight.values.toList()
            }

        executor.shutdown()
        if (executor.awaitTermination(SHUTDOWN_GRACE_PERIOD_SECONDS, TimeUnit.SECONDS)) {
            return true
        }

        activeTrials.forEach { trial ->
            trial.response.cancel(false)
            trial.task.cancel(true)
        }
        executor.shutdownNow()
        return executor.awaitTermination(SHUTDOWN_GRACE_PERIOD_SECONDS, TimeUnit.SECONDS)
    }

    private fun failedFuture(message: String): CompletableFuture<ResponseOfLudiiTrialExecution> =
        CompletableFuture.failedFuture(RejectedExecutionException(message))

    private fun checkNotInterrupted() {
        if (Thread.currentThread().isInterrupted) {
            throw java.util.concurrent.CancellationException("The Ludii Trial was cancelled.")
        }
    }

    private data class RunningTrial(
        val task: FutureTask<Unit>,
        val response: CompletableFuture<ResponseOfLudiiTrialExecution>,
    )

    private companion object {
        const val SHUTDOWN_GRACE_PERIOD_SECONDS = 5L

        fun newExecutor(): ExecutorService =
            Executors.newCachedThreadPool { task ->
                Thread(task, "ludii-trial").apply { isDaemon = true }
            }
    }
}
