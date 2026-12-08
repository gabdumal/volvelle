package com.gabdumal.volvelle.diagnostics.ludii.dto

/** Runtime facts collected from the exact Ludii JAR loaded by Volvelle. */
data class LudiiCapabilities(
    val version: String,
    val javaVersion: String,
    val classes: List<LudiiClass>,
    val discoveredAgents: List<LudiiClass>,
    val randomSources: List<LudiiRandomSource>,
    val notes: List<String>,
)

data class LudiiClass(
    val name: String,
    val present: Boolean,
    val constructors: List<String> = emptyList(),
    val methods: List<String> = emptyList(),
    val fields: List<String> = emptyList(),
    val error: String? = null,
    val friendlyName: String? = null,
    val isAbstract: Boolean? = null,
    val hasPublicNoArgumentConstructor: Boolean? = null,
    val supportsGame: Boolean? = null,
    val defaultMaxSecondsPerMove: Double? = null,
    val defaultMaxIterationsPerMove: Int? = null,
    val defaultMaxSearchDepthPerMove: Int? = null,
)

data class LudiiRandomSource(
    val source: String,
    val seedControl: String,
    val details: String,
)

data class RequestToProbeLudiiSimulation(
    val contentOfSource: String?,
    val seed: Long?,
    val maxActions: Int? = null,
)

data class PlayerLimits(
    val numberOfPlayer: Int,
    val requestedMaxSeconds: Double,
    val observedMaxSeconds: Double?,
    val observedMaxIterations: Int?,
    val observedMaxSearchDepth: Int?,
)

data class LudiiCancellationProbe(
    val countOfActivePlayers: Int,
    val countOfAgentsStarted: Int,
    val agentsObservingInterrupt: List<Int>,
    val modelReadyAfterInterrupt: Boolean,
    val modelRunningAfterInterrupt: Boolean,
    val countOfTrialMovesBeforeInterrupt: Int,
    val countOfTrialMovesAfterInterrupt: Int,
    val trialWasUnchanged: Boolean,
    val durationOfInterruptInMilliseconds: Long,
    val allActiveAgentsObservedInterrupt: Boolean,
)

data class LudiiAgentControlsProbe(
    val version: String,
    val nameOfGame: String,
    val classOfModel: String,
    val isAlternating: Boolean,
    val isSimultaneous: Boolean,
    val requestedMaxIterations: Int,
    val requestedMaxSearchDepth: Int,
    val limitsOfPlayers: List<PlayerLimits>,
    val limitsOfPlayersDuringPlayout: List<PlayerLimits>,
    val cancellation: LudiiCancellationProbe,
    val notes: List<String>,
)

data class LudiiAgentTiming(
    val slotOfAgent: Int,
    val countOfDecisions: Int,
    val totalThinkingTimeInMilliseconds: Long,
    val averageThinkingTimeInMilliseconds: Double,
)

data class LudiiSimulationProbe(
    val version: String,
    val nameOfGame: String,
    val seed: Long,
    val maxActions: Int,
    val countOfPlayers: Int,
    val gameIsAlternating: Boolean,
    val gameIsSimultaneous: Boolean,
    val gameIsStochastic: Boolean,
    val classOfModel: String,
    val initialStateHash: Long,
    val countOfSetupMoves: Int,
    val countOfPlayoutMoves: Int,
    val countOfTrialMoves: Int,
    val mappingsOfPlayersToAgentsAtInitialization: List<Int>,
    val mappingsOfPlayersToAgentsAtCompletion: List<Int>,
    val durationOfPlayoutInMilliseconds: Long,
    val timingsOfAgents: List<LudiiAgentTiming>,
    val moveTraceSerializationRoundTripMatches: Boolean,
    val serializedMoveTrace: List<String>,
    val trialOver: Boolean,
    val numberOfWinningPlayer: Int?,
    val endType: String?,
    val ranking: List<Double>,
    val moveTrace: List<String>,
    val compatibleAgents: List<LudiiClass>,
    val sameSeedInitialStateMatches: Boolean,
    val differentSeedChangesInitialState: Boolean,
    val sameSeedReplayMatches: Boolean,
    val differentSeedChangesTrace: Boolean,
    val uniformRandomFallbackReplayMatches: Boolean,
    val differentSeedChangesFallbackTrace: Boolean,
    val contextRngCanBeSeeded: Boolean,
    val playoutRandomCanBeSeeded: Boolean,
    val notes: List<String>,
)
