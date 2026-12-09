package com.gabdumal.volvelle.simulation.worker

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.simulations.ExecutorOfLudiiTrial
import com.gabdumal.volvelle.service.simulations.ImplementationOfLudiiSimulationService
import com.gabdumal.volvelle.service.simulations.ImplementationOfSimulationWorkerService
import com.gabdumal.volvelle.transport.ServerOfRpc
import java.io.PrintStream
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory

/**
 * Reusable isolated JVM worker entry point. It executes one trial request at a time,
 * but the process and its Ludii loader are retained for subsequent trial requests.
 * It intentionally does not initialize inspection or probe services.
 */
class ApplicationOfSimulationWorker {
    fun run(protocolOutput: PrintStream) {
        System.err.println("Starting Volvelle Ludii simulation worker")
        val executor =
            Executors.newSingleThreadExecutor(
                ThreadFactory { task ->
                    Thread(task, "ludii-simulation-trial-worker").apply { isDaemon = true }
                },
            )
        try {
            val loader = LoaderOfLudiiGame()
            val simulationService = ImplementationOfLudiiSimulationService(ExecutorOfLudiiTrial(loader), executor)
            val workerService =
                ImplementationOfSimulationWorkerService(simulationService)
            ServerOfRpc.start(workerService, protocolOutput)
        } finally {
            executor.shutdownNow()
        }
    }
}
