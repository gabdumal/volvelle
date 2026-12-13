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
 * admitted Trial slot by default. Two slots require the explicit Phase 2 environment opt-in and
 * are restricted to the executor's source-audited workload allowlist. This entry point does not
 * initialize inspection or probe services.
 */
class ApplicationOfSimulationWorker {
    fun run(protocolOutput: PrintStream) {
        System.err.println("Starting Volvelle Ludii simulation worker")
        val loader = LoaderOfLudiiGame()
        val experimentalParallelism = ConfigurationOfSimulationWorker.readExperimentalTrialSlots()
        val executorOfTrial =
            ExecutorOfLudiiTrial(
                loader = loader,
                allowExperimentalConcurrentWorkloads = experimentalParallelism > 1,
            )
        val simulationService =
            if (experimentalParallelism == 1) {
                ImplementationOfLudiiSimulationService(executorOfTrial)
            } else {
                ImplementationOfLudiiSimulationService(executorOfTrial, experimentalParallelism)
            }
        System.err.println(
            "Ludii simulation worker configured with $experimentalParallelism Trial execution slot(s)" +
                if (experimentalParallelism > 1) " (experimental allowlist enabled)" else "",
        )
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
