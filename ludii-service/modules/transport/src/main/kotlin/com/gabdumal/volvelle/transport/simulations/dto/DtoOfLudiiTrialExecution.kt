package com.gabdumal.volvelle.transport.simulations.dto

/** One-Trial JSON contract. Field names intentionally mirror Rust's Serde DTOs exactly. */
data class ConfigurationOfAgentForTrial(
    val maxSecondsPerMove: Double?,
    val maxIterationsPerMove: Int?,
    val maxSearchDepthPerMove: Int?,
    val leniency: Double?,
    val parameters: Map<String, Any?> = emptyMap(),
)

data class AgentForTrial(
    val numberOfPlayer: Int,
    val slotOfAgent: Int,
    val registeredAgentName: String,
    val configuration: ConfigurationOfAgentForTrial,
    /** Reserved child seed for future explicitly seed-aware agent adapters. */
    val seed: Long,
)

data class MappingOfPlayerToAgent(
    val numberOfPlayer: Int,
    val slotOfAgent: Int,
)

data class RequestToExecuteLudiiTrial(
    val idOfSimulation: String,
    val idOfTrial: String,
    val numberOfTrial: Int,
    val expectedLudiiVersion: String,
    val expectedJavaVersion: String,
    val contentOfSource: String,
    val settingsOfOptions: List<String>,
    val seedOfGame: Long,
    val seedOfPlayout: Long,
    val maxTurnsPerPlayer: Int?,
    val rotateStartingPlayer: Boolean,
    val mappingsOfPlayersToAgentsAtInitialization: List<MappingOfPlayerToAgent>,
    val assignments: List<AgentForTrial>,
)

data class RankOfPlayer(
    val numberOfPlayer: Int,
    val rank: Double,
)

data class TimingOfAgent(
    val slotOfAgent: Int,
    val countOfDecisions: Int,
    val totalThinkingTimeInMilliseconds: Long,
)

data class TurnsOfPlayer(
    val numberOfPlayer: Int,
    val countOfTurns: Int,
)

data class ResultOfLudiiTrial(
    val terminationReason: String,
    val numberOfWinningPlayer: Int?,
    val ranking: List<RankOfPlayer>,
    val endType: String?,
    val countOfSetupMoves: Int,
    val countOfPlayoutMoves: Int,
    val mappingsOfPlayersToAgentsAtInitialization: List<MappingOfPlayerToAgent>,
    val mappingsOfPlayersToAgentsAtCompletion: List<MappingOfPlayerToAgent>,
    val timingsOfAgents: List<TimingOfAgent>,
    val turnsOfPlayers: List<TurnsOfPlayer>,
    val durationInMilliseconds: Long,
    val versionOfMoveSerialization: Int,
    val serializedMoves: List<String>,
)

data class OutcomeOfLudiiTrialExecution(
    /** completed, truncated, or failed */
    val status: String,
    val result: ResultOfLudiiTrial? = null,
    val messageOfFailure: String? = null,
)

data class ResponseOfLudiiTrialExecution(
    val outcome: OutcomeOfLudiiTrialExecution,
)
