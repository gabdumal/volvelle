package com.gabdumal.volvelle.simulation.worker

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.simulations.ExecutorOfLudiiTrial
import com.gabdumal.volvelle.service.simulations.ImplementationOfLudiiSimulationService
import com.gabdumal.volvelle.service.simulations.ImplementationOfSimulationWorkerService
import com.gabdumal.volvelle.transport.ServerOfRpc
import kotlinx.coroutines.runBlocking
import java.io.PrintStream

/**
 * Reusable supervised JVM shard entry point. The service retains its Ludii loader and exposes one
 * admitted Trial slot by default. The explicit two-slot setting allows only the executor's
 * source-audited workload to overlap; all other requests are accepted exclusively. This entry
 * point does not initialize inspection or probe services.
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
                if (experimentalParallelism > 1) " (non-allowlisted requests are exclusive)" else "",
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
