package com.gabdumal.volvelle.runtime

import com.gabdumal.volvelle.service.games.HandlerOfGameCompilation
import com.gabdumal.volvelle.service.games.HandlerOfGameInspection
import com.gabdumal.volvelle.service.games.ImplementationOfGameService
import com.gabdumal.volvelle.service.ludii.agents.ImplementationOfLudiiAgentsService
import com.gabdumal.volvelle.service.ludii.agents.InspectorOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.agents.ListerOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.runtime.AdmissionOfLudiiRuntime
import com.gabdumal.volvelle.service.runtime.ImplementationOfLudiiRuntimeService
import com.gabdumal.volvelle.service.simulations.ExecutorOfLudiiTrial
import com.gabdumal.volvelle.service.simulations.ImplementationOfLudiiSimulationService
import com.gabdumal.volvelle.transport.ServerOfRpc
import kotlinx.coroutines.runBlocking
import java.io.PrintStream
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory
import java.util.concurrent.TimeUnit

/** The single composition root for all Ludii operations hosted by this JVM. */
class ApplicationOfLudiiRuntime {
    fun run(protocolOutput: PrintStream) {
        System.err.println("Starting Volvelle Ludii runtime")

        val trialSlotCapacity =
            System
                .getenv(ENVIRONMENT_VARIABLE_OF_TRIAL_SLOT_CAPACITY)
                ?.toIntOrNull()
                ?: DEFAULT_TRIAL_SLOT_CAPACITY
        require(trialSlotCapacity in DEFAULT_TRIAL_SLOT_CAPACITY..MAXIMUM_EXPERIMENTAL_TRIAL_SLOT_CAPACITY) {
            "The runtime currently supports between one and two Trial slots; requested $trialSlotCapacity."
        }
        val admission = AdmissionOfLudiiRuntime(trialSlotCapacity)
        val executorForRuntimeOperations =
            Executors.newSingleThreadExecutor(
                ThreadFactory { task ->
                    Thread(task, "ludii-runtime-operation").apply { isDaemon = true }
                },
            )
        val loader = LoaderOfLudiiGame()
        val serviceOfGame =
            ImplementationOfGameService(
                handlerOfInspection = HandlerOfGameInspection(loader, InspectorOfLudiiGame()),
                handlerOfCompilation = HandlerOfGameCompilation(loader, CompilerOfLudiiGame(loader)),
                executor = executorForRuntimeOperations,
            )
        val serviceOfAgents =
            ImplementationOfLudiiAgentsService(
                lister = ListerOfLudiiAgents(loader),
                inspector = InspectorOfLudiiAgents(),
                executor = executorForRuntimeOperations,
            )
        val serviceOfSimulation =
            ImplementationOfLudiiSimulationService(
                executorOfTrial =
                    ExecutorOfLudiiTrial(
                        loader,
                        allowExperimentalConcurrentWorkloads = trialSlotCapacity > DEFAULT_TRIAL_SLOT_CAPACITY,
                    ),
                runtimeAdmission = admission,
            )
        val serviceOfRuntime =
            ImplementationOfLudiiRuntimeService(
                serviceOfGame = serviceOfGame,
                serviceOfAgents = serviceOfAgents,
                serviceOfSimulation = serviceOfSimulation,
                admission = admission,
            )

        try {
            ServerOfRpc.start(serviceOfRuntime, protocolOutput)
        } finally {
            runBlocking {
                // Reject queued and new work before draining Trials. Otherwise a runtime
                // inspection queued behind a long Trial could prevent Trial shutdown from
                // ever being reached.
                admission.closeAdmission()
                val wasDrained = serviceOfSimulation.shutdown()
                if (!wasDrained) {
                    System.err.println(
                        "A synchronous Ludii operation did not stop before runtime retirement; " +
                            "the process supervisor must terminate this JVM.",
                    )
                }
                serviceOfRuntime.shutdown()
            }
            executorForRuntimeOperations.shutdown()
            if (
                !executorForRuntimeOperations.awaitTermination(
                    REQUEST_EXECUTOR_SHUTDOWN_SECONDS,
                    TimeUnit.SECONDS,
                )
            ) {
                executorForRuntimeOperations.shutdownNow()
            }
        }
    }

    private companion object {
        const val ENVIRONMENT_VARIABLE_OF_TRIAL_SLOT_CAPACITY = "VOLVELLE_RUNTIME_TRIAL_SLOT_CAPACITY"
        const val DEFAULT_TRIAL_SLOT_CAPACITY = 1
        const val MAXIMUM_EXPERIMENTAL_TRIAL_SLOT_CAPACITY = 2
        const val REQUEST_EXECUTOR_SHUTDOWN_SECONDS = 5L
    }
}
