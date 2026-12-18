package com.gabdumal.volvelle.runtime

import com.gabdumal.volvelle.service.games.HandlerOfGameCompilation
import com.gabdumal.volvelle.service.games.HandlerOfGameInspection
import com.gabdumal.volvelle.service.ludii.agents.InspectorOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.agents.ListerOfLudiiAgents
import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.service.simulations.ExecutorOfLudiiTrial
import com.gabdumal.volvelle.service.simulations.ImplementationOfLudiiSimulationService
import com.gabdumal.volvelle.transport.ServerOfRpc
import com.gabdumal.volvelle.transport.ServiceOfVolvelle
import com.gabdumal.volvelle.transport.WORKER_PROTOCOL_MAJOR_VERSION
import com.gabdumal.volvelle.transport.dto.RequestToGetWorkerProtocolInfo
import com.gabdumal.volvelle.transport.dto.ResponseOfWorkerProtocolInfo
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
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
        val loader = LoaderOfLudiiGame()
        val inspectGame = HandlerOfGameInspection(loader, InspectorOfLudiiGame())
        val compileGame = HandlerOfGameCompilation(loader, CompilerOfLudiiGame(loader))
        val listAgents = ListerOfLudiiAgents(loader)
        val inspectAgents = InspectorOfLudiiAgents()
        val simulationService = ImplementationOfLudiiSimulationService(ExecutorOfLudiiTrial(loader))

        val service =
            object : ServiceOfVolvelle {
                override fun getWorkerProtocolInfo(request: RequestToGetWorkerProtocolInfo) =
                    CompletableFuture.completedFuture(
                        ResponseOfWorkerProtocolInfo(
                            protocolMajorVersion = WORKER_PROTOCOL_MAJOR_VERSION,
                            compatible =
                                request.clientProtocolMajorVersion == WORKER_PROTOCOL_MAJOR_VERSION,
                        ),
                    )

                override fun inspectGame(request: RequestToInspectGame) =
                    CompletableFuture.supplyAsync({ inspectGame.inspect(request) }, requestExecutor)

                override fun compileGame(request: RequestToCompileGame) =
                    CompletableFuture.supplyAsync({ compileGame.compile(request) }, requestExecutor)

                override fun listLudiiAgentsForGame(request: RequestToInspectLudiiAgents) =
                    CompletableFuture.supplyAsync({ listAgents.list(request) }, requestExecutor)

                override fun inspectLudiiAgents(request: RequestToInspectLudiiAgentConfigurations) =
                    CompletableFuture.supplyAsync({ inspectAgents.inspect(request) }, requestExecutor)

                override fun executeLudiiTrial(request: RequestToExecuteLudiiTrial) =
                    simulationService.executeLudiiTrial(request)
            }

        try {
            ServerOfRpc.start(service, protocolOutput)
        } finally {
            if (!simulationService.shutdown()) {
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
