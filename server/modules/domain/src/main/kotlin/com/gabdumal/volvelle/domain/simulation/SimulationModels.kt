package com.gabdumal.volvelle.domain.simulation

enum class SimulationStatus {
    QUEUED,
    RUNNING,
    CANCELLING,
    COMPLETED,
    CANCELLED,
    FAILED,
}

data class SimulationProgress(
    val completedGames: Long,
    val wins: Long,
    val losses: Long,
    val draws: Long,
)

data class SimulationSnapshot(
    val simulationRunId: String,
    val status: SimulationStatus,
    val totalGames: Long,
    val completedGames: Long,
    val wins: Long,
    val losses: Long,
    val draws: Long,
    val createdAtEpochMillis: Long,
    val updatedAtEpochMillis: Long,
    val errorMessage: String? = null,
)
