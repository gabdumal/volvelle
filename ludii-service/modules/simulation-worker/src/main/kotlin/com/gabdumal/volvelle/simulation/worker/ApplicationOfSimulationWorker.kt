package com.gabdumal.volvelle.simulation.worker

import com.gabdumal.volvelle.service.games.ImplementationOfServiceOfPing
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.simulations.ExecutorOfLudiiTrial
import com.gabdumal.volvelle.service.simulations.ImplementationOfServiceOfLudiiSimulation
import com.gabdumal.volvelle.service.simulations.ImplementationOfServiceOfSimulationWorker
import com.gabdumal.volvelle.transport.ServerOfRpc
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory

/**
 * Reusable isolated JVM worker entry point. It executes one trial request at a time,
 * but the process and its Ludii loader are retained for subsequent trial requests.
 * It intentionally does not initialize inspection or probe services.
 */
class ApplicationOfSimulationWorker {
    fun run() {
        System.err.println("Starting Volvelle Ludii simulation worker")
        val executor =
            Executors.newSingleThreadExecutor(
                ThreadFactory { task ->
                    Thread(task, "ludii-simulation-trial-worker").apply { isDaemon = true }
                },
            )
        try {
            val loader = LoaderOfLudiiGame()
            val simulationService = ImplementationOfServiceOfLudiiSimulation(ExecutorOfLudiiTrial(loader), executor)
            val workerService =
                ImplementationOfServiceOfSimulationWorker(
                    ImplementationOfServiceOfPing(),
                    simulationService,
                )
            ServerOfRpc.start(workerService)
        } finally {
            executor.shutdownNow()
        }
    }
}
