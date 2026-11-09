package com.gabdumal.volvelle.application.simulation

import com.gabdumal.volvelle.domain.simulation.SimulationProgress
import com.gabdumal.volvelle.domain.simulation.SimulationSnapshot
import com.gabdumal.volvelle.domain.simulation.SimulationStatus
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicReference

class SimulationManager(
    private val simulationExecutor: SimulationExecutor,
    private val maxConcurrentRuns: Int = 2,
    private val onSnapshot: (SimulationSnapshot) -> Unit = {},
) : AutoCloseable {
    private class ManagedRun(
        initialSnapshot: SimulationSnapshot,
    ) {
        val snapshot = AtomicReference(initialSnapshot)

        @Volatile
        var job: Job? = null
    }

    private val scope =
        CoroutineScope(
            SupervisorJob() + Dispatchers.Default,
        )

    private val semaphore = Semaphore(maxConcurrentRuns)

    private val runs = ConcurrentHashMap<String, ManagedRun>()

    init {
        require(maxConcurrentRuns > 0) {
            "The maximum number of concurrent simulations must be positive."
        }
    }

    fun start(totalGames: Long): SimulationSnapshot {
        require(totalGames > 0) {
            "The total number of games must be positive."
        }

        val now = System.currentTimeMillis()

        val initialSnapshot =
            SimulationSnapshot(
                simulationRunId = UUID.randomUUID().toString(),
                status = SimulationStatus.QUEUED,
                totalGames = totalGames,
                completedGames = 0,
                wins = 0,
                losses = 0,
                draws = 0,
                createdAtEpochMillis = now,
                updatedAtEpochMillis = now,
            )

        val run = ManagedRun(initialSnapshot)

        runs[initialSnapshot.simulationRunId] = run

        publish(initialSnapshot)

        val job =
            scope.launch(start = CoroutineStart.LAZY) {
                execute(run)
            }

        run.job = job
        job.start()

        return initialSnapshot
    }

    fun cancel(simulationRunId: String): Boolean {
        val run = runs[simulationRunId] ?: return false

        while (true) {
            val current = run.snapshot.get()

            val nextStatus =
                when (current.status) {
                    SimulationStatus.QUEUED -> SimulationStatus.CANCELLED
                    SimulationStatus.RUNNING -> SimulationStatus.CANCELLING
                    else -> return false
                }

            val updated =
                current.copy(
                    status = nextStatus,
                    updatedAtEpochMillis = System.currentTimeMillis(),
                )

            if (run.snapshot.compareAndSet(current, updated)) {
                publish(updated)
                run.job?.cancel()
                return true
            }
        }
    }

    fun get(simulationRunId: String): SimulationSnapshot? = runs[simulationRunId]?.snapshot?.get()

    fun list(): List<SimulationSnapshot> =
        runs.values
            .map { it.snapshot.get() }
            .sortedByDescending { it.createdAtEpochMillis }

    private suspend fun execute(run: ManagedRun) {
        try {
            semaphore.withPermit {
                val started =
                    transition(
                        run = run,
                        expected = setOf(SimulationStatus.QUEUED),
                        target = SimulationStatus.RUNNING,
                    )

                if (!started) {
                    transition(
                        run = run,
                        expected = setOf(SimulationStatus.CANCELLING),
                        target = SimulationStatus.CANCELLED,
                    )
                    return
                }

                val coroutineContext = currentCoroutineContext()

                simulationExecutor.execute(
                    totalGames = run.snapshot.get().totalGames,
                ) { progress ->
                    coroutineContext.ensureActive()
                    updateProgress(run, progress)
                }

                coroutineContext.ensureActive()

                val completed =
                    transition(
                        run = run,
                        expected = setOf(SimulationStatus.RUNNING),
                        target = SimulationStatus.COMPLETED,
                    )

                if (!completed) {
                    transition(
                        run = run,
                        expected = setOf(SimulationStatus.CANCELLING),
                        target = SimulationStatus.CANCELLED,
                    )
                }
            }
        } catch (exception: CancellationException) {
            transition(
                run = run,
                expected =
                    setOf(
                        SimulationStatus.QUEUED,
                        SimulationStatus.RUNNING,
                        SimulationStatus.CANCELLING,
                    ),
                target = SimulationStatus.CANCELLED,
            )

            throw exception
        } catch (exception: Exception) {
            val failed =
                transition(
                    run = run,
                    expected =
                        setOf(
                            SimulationStatus.QUEUED,
                            SimulationStatus.RUNNING,
                        ),
                    target = SimulationStatus.FAILED,
                    errorMessage = exception.message ?: "Simulation failed.",
                )

            if (!failed) {
                transition(
                    run = run,
                    expected = setOf(SimulationStatus.CANCELLING),
                    target = SimulationStatus.CANCELLED,
                )
            }
        }
    }

    private fun transition(
        run: ManagedRun,
        expected: Set<SimulationStatus>,
        target: SimulationStatus,
        errorMessage: String? = null,
    ): Boolean {
        while (true) {
            val current = run.snapshot.get()

            if (current.status !in expected) {
                return false
            }

            val updated =
                current.copy(
                    status = target,
                    updatedAtEpochMillis = System.currentTimeMillis(),
                    errorMessage = errorMessage,
                )

            if (run.snapshot.compareAndSet(current, updated)) {
                publish(updated)
                return true
            }
        }
    }

    private fun updateProgress(
        run: ManagedRun,
        progress: SimulationProgress,
    ) {
        while (true) {
            val current = run.snapshot.get()

            if (current.status != SimulationStatus.RUNNING) {
                return
            }

            require(progress.completedGames >= current.completedGames) {
                "Simulation progress cannot decrease."
            }

            require(progress.completedGames <= current.totalGames) {
                "Simulation progress cannot exceed the total number of games."
            }

            val updated =
                current.copy(
                    completedGames = progress.completedGames,
                    wins = progress.wins,
                    losses = progress.losses,
                    draws = progress.draws,
                    updatedAtEpochMillis = System.currentTimeMillis(),
                )

            if (run.snapshot.compareAndSet(current, updated)) {
                publish(updated)
                return
            }
        }
    }

    private fun publish(snapshot: SimulationSnapshot) {
        try {
            onSnapshot(snapshot)
        } catch (exception: Exception) {
            System.err.println(
                "Could not publish simulation update: ${exception.message}",
            )
        }
    }

    override fun close() {
        scope.cancel()
    }
}
