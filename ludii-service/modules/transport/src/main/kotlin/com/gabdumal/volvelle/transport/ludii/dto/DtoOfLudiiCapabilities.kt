package com.gabdumal.volvelle.transport.ludii.dto

/** Runtime facts collected from the exact Ludii JAR loaded by the sidecar. */
data class DtoOfLudiiCapabilities(
    val version: String,
    val javaVersion: String,
    val classes: List<DtoOfLudiiClass>,
    val discoveredAgents: List<DtoOfLudiiClass>,
    val randomSources: List<DtoOfLudiiRandomSource>,
    val notes: List<String>,
)

data class DtoOfLudiiClass(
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

data class DtoOfLudiiRandomSource(
    val source: String,
    val seedControl: String,
    val details: String,
)

data class RequestToProbeLudiiSimulation(
    val contentOfSource: String?,
    val seed: Long?,
    val maxActions: Int? = null,
)

data class RequestToInspectLudiiAgents(
    val contentOfSource: String?,
    val settingsOfOptions: List<String> = emptyList(),
)

data class DtoOfLudiiRegisteredAgent(
    val registeredName: String,
    val className: String?,
    val friendlyName: String?,
    val defaultMaxSecondsPerMove: Double?,
    val defaultMaxIterationsPerMove: Int?,
    val defaultMaxSearchDepthPerMove: Int?,
    val defaultLeniency: Double?,
    val seedability: String,
    val seedabilityDetails: String,
    val error: String? = null,
)

data class DtoOfLudiiAgentsForGame(
    val version: String,
    val javaVersion: String,
    val nameOfGame: String,
    val countOfPlayers: Int,
    val isAlternating: Boolean,
    val isSimultaneous: Boolean,
    val isStochastic: Boolean,
    val gameRandomnessSeedability: String,
    val gameRandomnessSeedabilityDetails: String,
    val registeredAgents: List<DtoOfLudiiRegisteredAgent>,
    val notes: List<String>,
)

data class DtoOfLimitsOfPlayer(
    val numberOfPlayer: Int,
    val requestedMaxSeconds: Double,
    val observedMaxSeconds: Double?,
    val observedMaxIterations: Int?,
    val observedMaxSearchDepth: Int?,
)

data class DtoOfLudiiCancellationProbe(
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

data class DtoOfLudiiAgentControlsProbe(
    val version: String,
    val nameOfGame: String,
    val classOfModel: String,
    val isAlternating: Boolean,
    val isSimultaneous: Boolean,
    val requestedMaxIterations: Int,
    val requestedMaxSearchDepth: Int,
    val limitsOfPlayers: List<DtoOfLimitsOfPlayer>,
    val limitsOfPlayersDuringPlayout: List<DtoOfLimitsOfPlayer>,
    val cancellation: DtoOfLudiiCancellationProbe,
    val notes: List<String>,
)

data class DtoOfLudiiTimingOfAgent(
    val slotOfAgent: Int,
    val countOfDecisions: Int,
    val totalThinkingTimeInMilliseconds: Long,
    val averageThinkingTimeInMilliseconds: Double,
)

data class DtoOfLudiiSimulationProbe(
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
    val timingsOfAgents: List<DtoOfLudiiTimingOfAgent>,
    val moveTraceSerializationRoundTripMatches: Boolean,
    val serializedMoveTrace: List<String>,
    val trialOver: Boolean,
    val numberOfWinningPlayer: Int?,
    val endType: String?,
    val ranking: List<Double>,
    val moveTrace: List<String>,
    val compatibleAgents: List<DtoOfLudiiClass>,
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
