package com.gabdumal.volvelle.transport.jsonrpc

import com.gabdumal.volvelle.application.simulation.SimulationManager
import com.gabdumal.volvelle.transport.jsonrpc.dto.PingResult
import com.gabdumal.volvelle.transport.jsonrpc.dto.SimulationCancelResult
import com.gabdumal.volvelle.transport.jsonrpc.dto.SimulationGetResult
import com.gabdumal.volvelle.transport.jsonrpc.dto.SimulationIdParams
import com.gabdumal.volvelle.transport.jsonrpc.dto.SimulationListResult
import com.gabdumal.volvelle.transport.jsonrpc.dto.StartSimulationParams
import com.gabdumal.volvelle.transport.jsonrpc.dto.StartSimulationResult
import com.gabdumal.volvelle.transport.jsonrpc.dto.toDto
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

class SimulationRpcService(
    private val simulationManager: SimulationManager,
) {
    @JsonRequest("system/ping")
    fun ping(): CompletableFuture<PingResult> = CompletableFuture.completedFuture(PingResult())

    @JsonRequest("simulation/start")
    fun startSimulation(params: StartSimulationParams): CompletableFuture<StartSimulationResult> {
        val snapshot = simulationManager.start(params.totalGames)

        return CompletableFuture.completedFuture(
            StartSimulationResult(
                simulationRunId = snapshot.simulationRunId,
                status = snapshot.status.name,
            ),
        )
    }

    @JsonRequest("simulation/cancel")
    fun cancelSimulation(params: SimulationIdParams): CompletableFuture<SimulationCancelResult> {
        val accepted = simulationManager.cancel(params.simulationRunId)
        val snapshot = simulationManager.get(params.simulationRunId)

        return CompletableFuture.completedFuture(
            SimulationCancelResult(
                accepted = accepted,
                snapshot = snapshot?.toDto(),
            ),
        )
    }

    @JsonRequest("simulation/get")
    fun getSimulation(params: SimulationIdParams): CompletableFuture<SimulationGetResult> {
        val snapshot = simulationManager.get(params.simulationRunId)

        return CompletableFuture.completedFuture(
            SimulationGetResult(
                found = snapshot != null,
                snapshot = snapshot?.toDto(),
            ),
        )
    }

    @JsonRequest("simulation/list")
    fun listSimulations(): CompletableFuture<SimulationListResult> {
        val snapshots = simulationManager.list().map { it.toDto() }

        return CompletableFuture.completedFuture(
            SimulationListResult(snapshots),
        )
    }
}
