package com.gabdumal.volvelle.transport.simulations.dto

/** JSON contract mirrored by Rust's integrations::ludii_simulation module. */
data class ConfigurationOfAgentForTrial(
    val maxSecondsPerMove: Double?,
    val maxIterationsPerMove: Int?,
    val maxSearchDepthPerMove: Int?,
    val leniency: Double?,
    val parameters: Map<String, Any?> = emptyMap(),
)

data class AgentForTrial(
    val playerNumber: Int,
    val agentSlot: Int,
    val registeredAgentName: String,
    val configuration: ConfigurationOfAgentForTrial,
    /** Reserved child seed for future explicitly seed-aware Agent adapters. */
    val seed: Long,
)

data class PlayerToAgentMapping(
    val playerNumber: Int,
    val agentSlot: Int,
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
    val initialPlayerToAgent: List<PlayerToAgentMapping>,
    val assignments: List<AgentForTrial>,
)

data class RankOfPlayer(
    val playerNumber: Int,
    val rank: Double,
)

data class TimingOfAgent(
    val agentSlot: Int,
    val countOfDecisions: Int,
    val totalThinkingTimeMilliseconds: Long,
)

data class TurnsOfPlayer(
    val playerNumber: Int,
    val countOfTurns: Int,
)

data class ResultOfLudiiTrial(
    val terminationReason: String,
    val winnerPlayerNumber: Int?,
    val ranking: List<RankOfPlayer>,
    val endType: String?,
    val countOfSetupMoves: Int,
    val countOfPlayoutMoves: Int,
    val initialPlayerToAgent: List<PlayerToAgentMapping>,
    val finalPlayerToAgent: List<PlayerToAgentMapping>,
    val timingsOfAgents: List<TimingOfAgent>,
    val turnsByPlayer: List<TurnsOfPlayer>,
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
