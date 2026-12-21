package com.gabdumal.volvelle.runtime

import com.gabdumal.volvelle.service.games.HandlerOfGameCompilation
import com.gabdumal.volvelle.service.games.HandlerOfGameInspection
import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.ludii.strategies.DiscovererOfCompatibleRegisteredAgentStrategiesForLudiiGame
import com.gabdumal.volvelle.service.simulations.ExecutorOfLudiiTrial
import com.gabdumal.volvelle.service.simulations.ImplementationOfLudiiSimulationService
import com.gabdumal.volvelle.transport.ServerOfRpc
import com.gabdumal.volvelle.transport.ServiceOfVolvelle
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import java.io.PrintStream
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Composes the small JSON-RPC adapter around Ludii. */
class ApplicationOfLudiiRuntime {
    fun run(protocolOutput: PrintStream) {
        System.err.println("Starting Volvelle Ludii worker")

        val requestExecutor =
            Executors.newFixedThreadPool(2) { task ->
                Thread(task, "ludii-request").apply { isDaemon = true }
            }
        val loaderOfLudiiGame = LoaderOfLudiiGame()
        val handlerOfGameInspection = HandlerOfGameInspection(loaderOfLudiiGame, InspectorOfLudiiGame())
        val handlerOfGameCompilation =
            HandlerOfGameCompilation(loaderOfLudiiGame, CompilerOfLudiiGame(loaderOfLudiiGame))
        val discovererOfCompatibleRegisteredAgentStrategies =
            DiscovererOfCompatibleRegisteredAgentStrategiesForLudiiGame(loaderOfLudiiGame)
        val serviceOfLudiiSimulation = ImplementationOfLudiiSimulationService(ExecutorOfLudiiTrial(loaderOfLudiiGame))

        val serviceOfVolvelle =
            object : ServiceOfVolvelle {
                override fun inspectGame(request: RequestToInspectGame) =
                    CompletableFuture.supplyAsync({ handlerOfGameInspection.inspect(request) }, requestExecutor)

                override fun compileGame(request: RequestToCompileGame) =
                    CompletableFuture.supplyAsync({ handlerOfGameCompilation.compile(request) }, requestExecutor)

                override fun discoverCompatibleRegisteredAgentStrategiesForLudiiGame(
                    request: RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame,
                ) = CompletableFuture.supplyAsync(
                    {
                        discovererOfCompatibleRegisteredAgentStrategies
                            .discoverCompatibleRegisteredAgentStrategiesForLudiiGame(request)
                    },
                    requestExecutor,
                )

                override fun executeLudiiTrial(request: RequestToExecuteLudiiTrial) =
                    serviceOfLudiiSimulation.executeLudiiTrial(request)
            }

        try {
            ServerOfRpc.start(serviceOfVolvelle, protocolOutput)
        } finally {
            if (!serviceOfLudiiSimulation.shutdown()) {
                System.err.println("A Ludii Trial did not stop before worker shutdown.")
            }
            requestExecutor.shutdown()
            if (
                !requestExecutor.awaitTermination(
                    REQUEST_EXECUTOR_SHUTDOWN_SECONDS,
                    TimeUnit.SECONDS,
                )
            ) {
                requestExecutor.shutdownNow()
            }
        }
    }

    private companion object {
        const val REQUEST_EXECUTOR_SHUTDOWN_SECONDS = 5L
    }
}
