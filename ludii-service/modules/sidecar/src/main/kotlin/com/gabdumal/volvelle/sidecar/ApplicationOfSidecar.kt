package com.gabdumal.volvelle.sidecar

import com.gabdumal.volvelle.service.games.HandlerOfGameCompilation
import com.gabdumal.volvelle.service.games.HandlerOfGameInspection
import com.gabdumal.volvelle.service.games.ImplementationOfGameService
import com.gabdumal.volvelle.service.games.ImplementationOfVolvelleService
import com.gabdumal.volvelle.service.ludii.agents.ImplementationOfLudiiAgentsService
import com.gabdumal.volvelle.service.ludii.agents.InspectorOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.agents.ListerOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ServerOfRpc
import java.io.PrintStream
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory

/** Composition root for the long-lived production Ludii sidecar process. */
class ApplicationOfSidecar {
    fun run(protocolOutput: PrintStream) {
        System.err.println("Starting Volvelle Ludii service")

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
                ImplementationOfGameService(
                    handlerOfInspection = HandlerOfGameInspection(loaderOfGame, inspectorOfGame),
                    handlerOfCompilation = HandlerOfGameCompilation(loaderOfGame, compilerOfGame),
                    executor = executorForRequests,
                )

            val serviceOfAgents =
                ImplementationOfLudiiAgentsService(
                    lister = ListerOfLudiiAgents(loaderOfGame),
                    inspector = InspectorOfLudiiAgents(),
                    executor = executorForRequests,
                )

            val serviceOfVolvelle =
                ImplementationOfVolvelleService(
                    serviceOfGame,
                    serviceOfAgents,
                )
            ServerOfRpc.start(serviceOfVolvelle, protocolOutput)
        } finally {
            executorForRequests.shutdownNow()
        }
    }
}
