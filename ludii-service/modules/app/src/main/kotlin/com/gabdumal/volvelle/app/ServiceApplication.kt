package com.gabdumal.volvelle.app

import com.gabdumal.volvelle.service.games.HandlerOfCompilationOfGame
import com.gabdumal.volvelle.service.games.HandlerOfInspectionOfGame
import com.gabdumal.volvelle.service.games.ImplementationOfServiceOfGame
import com.gabdumal.volvelle.service.games.ImplementationOfServiceOfPing
import com.gabdumal.volvelle.service.games.ImplementationOfServiceOfVolvelle
import com.gabdumal.volvelle.service.ludii.capabilities.ImplementationOfServiceOfLudiiCapabilities
import com.gabdumal.volvelle.service.ludii.capabilities.InspectorOfLudiiCapabilities
import com.gabdumal.volvelle.service.ludii.capabilities.ListerOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.capabilities.ProbeOfLudiiAgentControls
import com.gabdumal.volvelle.service.ludii.capabilities.ProbeOfLudiiSimulation
import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ServerOfRpc
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory

/** Composition root for the long-lived Ludii sidecar process. */
class ServiceApplication {
    fun run() {
        System.err.println("Starting Volvelle Ludii service")

        // Ludii's concurrent access guarantees have not been established. A single worker
        // serializes inspection, compilation, and Phase 0 probe requests until verified.
        val executorForRequests =
            Executors.newSingleThreadExecutor(
                ThreadFactory { task ->
                    Thread(task, "ludii-request-worker").apply { isDaemon = true }
                },
            )

        try {
            val loaderOfGame = LoaderOfLudiiGame()
            val inspectorOfGame = InspectorOfLudiiGame()
            val compilerOfGame = CompilerOfLudiiGame(loaderOfGame)

            val serviceOfGame =
                ImplementationOfServiceOfGame(
                    handlerOfInspection = HandlerOfInspectionOfGame(loaderOfGame, inspectorOfGame),
                    handlerOfCompilation = HandlerOfCompilationOfGame(loaderOfGame, compilerOfGame),
                    executor = executorForRequests,
                )

            val inspectorOfCapabilities = InspectorOfLudiiCapabilities()
            val serviceOfCapabilities =
                ImplementationOfServiceOfLudiiCapabilities(
                    inspectorOfCapabilities,
                    ProbeOfLudiiSimulation(loaderOfGame, inspectorOfCapabilities),
                    ListerOfLudiiAgents(loaderOfGame),
                    ProbeOfLudiiAgentControls(loaderOfGame),
                    executorForRequests,
                )

            val serviceOfVolvelle =
                ImplementationOfServiceOfVolvelle(
                    ImplementationOfServiceOfPing(),
                    serviceOfGame,
                    serviceOfCapabilities,
                )
            ServerOfRpc.start(serviceOfVolvelle)
        } finally {
            executorForRequests.shutdownNow()
        }
    }
}
