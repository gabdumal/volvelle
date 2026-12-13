package com.gabdumal.volvelle.simulation.worker

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.simulations.ExecutorOfLudiiTrial
import com.gabdumal.volvelle.service.simulations.ImplementationOfLudiiSimulationService
import com.gabdumal.volvelle.service.simulations.ImplementationOfSimulationWorkerService
import com.gabdumal.volvelle.transport.ServerOfRpc
import kotlinx.coroutines.runBlocking
import java.io.PrintStream

/**
 * Reusable isolated JVM entry point. The service retains its Ludii loader and exposes one
 * admitted Trial slot; it intentionally does not initialize inspection or probe services.
 */
class ApplicationOfSimulationWorker {
    fun run(protocolOutput: PrintStream) {
        System.err.println("Starting Volvelle Ludii simulation worker")
        val loader = LoaderOfLudiiGame()
        val simulationService = ImplementationOfLudiiSimulationService(ExecutorOfLudiiTrial(loader))
        val workerService = ImplementationOfSimulationWorkerService(simulationService)
        try {
            ServerOfRpc.start(workerService, protocolOutput)
        } finally {
            val wasDrained = runBlocking { simulationService.shutdown() }
            if (!wasDrained) {
                System.err.println(
                    "A synchronous Ludii operation did not stop before worker retirement; " +
                        "the process supervisor must terminate this JVM.",
                )
            }
        }
    }
}
