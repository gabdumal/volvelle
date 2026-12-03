package com.gabdumal.volvelle.sidecar

import com.gabdumal.volvelle.service.games.HandlerOfCompilationOfGame
import com.gabdumal.volvelle.service.games.HandlerOfInspectionOfGame
import com.gabdumal.volvelle.service.games.ImplementationOfServiceOfGame
import com.gabdumal.volvelle.service.games.ImplementationOfServiceOfPing
import com.gabdumal.volvelle.service.games.ImplementationOfServiceOfVolvelle
import com.gabdumal.volvelle.service.ludii.agents.ImplementationOfServiceOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.agents.InspectorOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.agents.ListerOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ServerOfRpc
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory

/** Composition root for the long-lived production Ludii sidecar process. */
class ApplicationOfSidecar {
    fun run() {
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
                ImplementationOfServiceOfGame(
                    handlerOfInspection = HandlerOfInspectionOfGame(loaderOfGame, inspectorOfGame),
                    handlerOfCompilation = HandlerOfCompilationOfGame(loaderOfGame, compilerOfGame),
                    executor = executorForRequests,
                )

            val serviceOfAgents =
                ImplementationOfServiceOfLudiiAgents(
                    lister = ListerOfLudiiAgents(loaderOfGame),
                    inspector = InspectorOfLudiiAgents(),
                    executor = executorForRequests,
                )

            val serviceOfVolvelle =
                ImplementationOfServiceOfVolvelle(
                    ImplementationOfServiceOfPing(),
                    serviceOfGame,
                    serviceOfAgents,
                )
            ServerOfRpc.start(serviceOfVolvelle)
        } finally {
            executorForRequests.shutdownNow()
        }
    }
}
