package com.gabdumal.volvelle.transport.jsonrpc.dto

import com.gabdumal.volvelle.domain.simulation.SimulationSnapshot

data class PingResult(
    var status: String = "ok",
    var backendVersion: String = "0.1.0",
)

data class StartSimulationParams(
    var totalGames: Long = 10_000,
)

data class StartSimulationResult(
    var simulationRunId: String = "",
    var status: String = "",
)

data class SimulationIdParams(
    var simulationRunId: String = "",
)

data class SimulationSnapshotDto(
    var simulationRunId: String = "",
    var status: String = "",
    var totalGames: Long = 0,
    var completedGames: Long = 0,
    var wins: Long = 0,
    var losses: Long = 0,
    var draws: Long = 0,
    var createdAtEpochMillis: Long = 0,
    var updatedAtEpochMillis: Long = 0,
    var errorMessage: String? = null,
)

data class SimulationGetResult(
    var found: Boolean = false,
    var snapshot: SimulationSnapshotDto? = null,
)

data class SimulationCancelResult(
    var accepted: Boolean = false,
    var snapshot: SimulationSnapshotDto? = null,
)

data class SimulationListResult(
    var snapshots: List<SimulationSnapshotDto> = emptyList(),
)

internal fun SimulationSnapshot.toDto() =
    SimulationSnapshotDto(
        simulationRunId = simulationRunId,
        status = status.name,
        totalGames = totalGames,
        completedGames = completedGames,
        wins = wins,
        losses = losses,
        draws = draws,
        createdAtEpochMillis = createdAtEpochMillis,
        updatedAtEpochMillis = updatedAtEpochMillis,
        errorMessage = errorMessage,
    )
