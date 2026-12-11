package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.ExceptionOfSourceMaterialization
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import com.google.gson.JsonObject
import org.apache.commons.rng.core.source64.SplitMix64
import other.AI
import other.context.Context
import other.move.Move
import other.trial.Trial
import utils.AIRegistry
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.max

/**
 * Loads and executes exactly one Ludii trial. It owns no queue, lifecycle, or persistence.
 * Registered Ludii AIs currently expose no supported seed setter; their child seeds are
 * carried for future adapters but cannot control ThreadLocalRandom-backed strategies.
 */
class ExecutorOfLudiiTrial(
    private val loader: LoaderOfLudiiGame,
    private val resolveAgent: (String) -> AI? = { registeredName -> AIRegistry.fromRegistry(registeredName) },
) {
    fun execute(request: RequestToExecuteLudiiTrial): ResponseOfLudiiTrialExecution =
        try {
            ResponseOfLudiiTrialExecution(executeOne(request))
        } catch (failure: IllegalArgumentException) {
            failedResponse(failure)
        } catch (failure: IllegalStateException) {
            failedResponse(failure)
        } catch (failure: SecurityException) {
            failedResponse(failure)
        } catch (failure: ExceptionOfSourceMaterialization) {
            failedResponse(failure)
        }

    private fun executeOne(request: RequestToExecuteLudiiTrial): OutcomeOfLudiiTrialExecution {
        validateRuntimeVersions(request)
        return loader.withMaterializedSource(request.contentOfSource) { file ->
            val game = loadGame(request, file)
            val countOfPlayers = game.players().count()
            validateRequest(request, countOfPlayers)
            val initializedTrial = initializeTrial(request, game)
            val agents = initializeAgents(request, game, countOfPlayers)
            val outcome =
                runCatching {
                    val playback = executeGame(request, game, initializedTrial.context, countOfPlayers, agents)
                    createOutcome(initializedTrial, agents, playback, countOfPlayers)
                }
            try {
                outcome.getOrThrow()
            } finally {
                closeAgents(agents, outcome.exceptionOrNull())
            }
        }
    }

    private fun validateRuntimeVersions(request: RequestToExecuteLudiiTrial) {
        require(request.expectedLudiiVersion == main.Constants.LUDEME_VERSION) {
            "The simulation expects Ludii ${request.expectedLudiiVersion}, but this worker runs " +
                "${main.Constants.LUDEME_VERSION}."
        }
        val actualJavaVersion = System.getProperty("java.version")
        require(request.expectedJavaVersion == actualJavaVersion) {
            "The simulation expects Java ${request.expectedJavaVersion}, but this worker runs $actualJavaVersion."
        }
    }

    private fun loadGame(
        request: RequestToExecuteLudiiTrial,
        file: java.io.File,
    ) = loader.loadConfigured(file, request.selections)

    private fun initializeTrial(
        request: RequestToExecuteLudiiTrial,
        game: game.Game,
    ): InitializedTrial {
        val context = Context(game, Trial(game))
        context.rng().restoreState(SplitMix64(request.seedOfGame).saveState())
        game.start(context)
        val countOfSetupMoves = context.trial().numMoves()
        val mappingsAtInitialization = mappingsOfPlayersToAgents(context)
        val mappingExpectedAtInitialization =
            request.mappingsOfPlayersToAgentsAtInitialization.sortedBy(
                MappingOfPlayerToAgent::numberOfPlayer,
            )
        require(mappingsAtInitialization == mappingExpectedAtInitialization) {
            "The configured initial player-to-agent mapping does not match Ludii's initial state."
        }
        return InitializedTrial(context, countOfSetupMoves, mappingsAtInitialization)
    }

    private fun initializeAgents(
        request: RequestToExecuteLudiiTrial,
        game: game.Game,
        countOfPlayers: Int,
    ): RuntimeOfAgents {
        val metricsByAgent =
            request.assignments.associate { it.slotOfAgent.toInt() to MetricsOfAgent() }
        val runtime =
            RuntimeOfAgents(
                agents = MutableList<AI?>(countOfPlayers + 1) { null },
                timeLimits = DoubleArray(countOfPlayers + 1),
                metricsByAgent = metricsByAgent,
                agentsToClose = mutableListOf(),
            )
        val initialization =
            runCatching {
                request.assignments.forEach { assignment ->
                    val slot = assignment.slotOfAgent.toInt()
                    val adapter =
                        createAgentAdapter(
                            assignment,
                            metricsByAgent.getValue(slot),
                        )
                    runtime.agents[slot] = adapter
                    runtime.agentsToClose += adapter
                    adapter.configureDelegate()
                    adapter.initAI(game, slot)
                    runtime.timeLimits[slot] =
                        assignment.configuration.maxSecondsPerMove ?: adapter.defaultMaxSecondsPerMove
                }
            }
        try {
            initialization.getOrThrow()
        } finally {
            initialization.exceptionOrNull()?.let { failure -> closeAgents(runtime, failure) }
        }
        return runtime
    }

    private fun createAgentAdapter(
        assignment: AgentForTrial,
        metrics: MetricsOfAgent,
    ): AgentForExecution {
        val parameters = assignment.configuration.parameters
        require(parameters is JsonObject && parameters.size() == 0) {
            "Agent '${assignment.registeredAgentName}' has parameters that this Ludii adapter " +
                "does not support yet."
        }
        val delegate =
            requireNotNull(resolveAgent(assignment.registeredAgentName)) {
                "Ludii no longer registers agent '${assignment.registeredAgentName}'."
            }
        return AgentForExecution(assignment, delegate, metrics)
    }

    private fun closeAgents(
        runtime: RuntimeOfAgents,
        failure: Throwable?,
    ) {
        var failureOfCleanup: Throwable? = null
        runtime.agentsToClose.asReversed().forEach { agent ->
            runCatching { agent.closeAI() }.exceptionOrNull()?.let { caught ->
                val previousFailure = failureOfCleanup
                if (previousFailure == null) {
                    failureOfCleanup = caught
                } else if (previousFailure !== caught) {
                    previousFailure.addSuppressed(caught)
                }
            }
        }
        runtime.agentsToClose.clear()
        runtime.agents.indices.forEach { slot -> runtime.agents[slot] = null }

        val cleanupFailure = failureOfCleanup ?: return
        if (failure != null) {
            if (failure !== cleanupFailure) {
                failure.addSuppressed(cleanupFailure)
            }
        } else {
            throw IllegalStateException("Ludii could not close all trial agents.", cleanupFailure)
        }
    }

    private fun executeGame(
        request: RequestToExecuteLudiiTrial,
        game: game.Game,
        context: Context,
        countOfPlayers: Int,
        agents: RuntimeOfAgents,
    ): PlaybackOfTrial {
        val turnsOfPlayers = (1..countOfPlayers).associateWith { 0 }.toMutableMap()
        val startedAt = System.nanoTime()
        var wasTruncated = false
        while (!context.trial().over()) {
            val activePlayers =
                activePlayersForNextStep(context, game.isSimultaneousMoveGame(), countOfPlayers)
            check(activePlayers.isNotEmpty()) {
                "Ludii reported an unfinished trial with no active player able to decide."
            }
            if (
                reachedTurnLimit(
                    activePlayers,
                    turnsOfPlayers,
                    request.maxTurnsPerPlayer?.toInt(),
                )
            ) {
                wasTruncated = true
                break
            }
            incrementTurns(activePlayers, turnsOfPlayers)
            executeModelStep(context, agents)
        }
        val duration = (System.nanoTime() - startedAt) / NANOS_PER_MILLISECOND
        return PlaybackOfTrial(wasTruncated, turnsOfPlayers, duration)
    }

    private fun reachedTurnLimit(
        activePlayers: List<Int>,
        turnsOfPlayers: Map<Int, Int>,
        maxTurnsPerPlayer: Int?,
    ): Boolean {
        val turnLimit = maxTurnsPerPlayer ?: return false
        return activePlayers.any { player -> turnsOfPlayers.getValue(player) >= turnLimit }
    }

    private fun incrementTurns(
        activePlayers: List<Int>,
        turnsOfPlayers: MutableMap<Int, Int>,
    ) {
        activePlayers.forEach { player -> turnsOfPlayers[player] = turnsOfPlayers.getValue(player) + 1 }
    }

    private fun executeModelStep(
        context: Context,
        agents: RuntimeOfAgents,
    ) {
        val moveCountBefore = context.trial().numMoves()
        context.model().startNewStep(
            context,
            agents.agents,
            agents.timeLimits,
            -1,
            -1,
            0.0,
            true,
            false,
            true,
            null,
            null,
        )
        check(context.trial().numMoves() > moveCountBefore || context.trial().over()) {
            "Ludii completed a model step without recording a move or ending the trial."
        }
    }

    private fun createOutcome(
        initializedTrial: InitializedTrial,
        agents: RuntimeOfAgents,
        playback: PlaybackOfTrial,
        countOfPlayers: Int,
    ): OutcomeOfLudiiTrialExecution {
        val context = initializedTrial.context
        val trial = context.trial()
        val result =
            createResult(
                initializedTrial,
                agents,
                playback,
                context,
                countOfPlayers,
            )
        return if (trial.over()) {
            OutcomeOfLudiiTrialExecution.Completed(result)
        } else {
            OutcomeOfLudiiTrialExecution.Truncated(result)
        }
    }

    private fun createResult(
        initializedTrial: InitializedTrial,
        agents: RuntimeOfAgents,
        playback: PlaybackOfTrial,
        context: Context,
        countOfPlayers: Int,
    ): ResultOfLudiiTrial {
        val trial = context.trial()
        val status = trial.status()
        return ResultOfLudiiTrial(
            terminationReason =
                if (playback.wasTruncated && !trial.over()) {
                    TerminationReasonOfTrial.MAX_TURN_LIMIT_REACHED
                } else {
                    TerminationReasonOfTrial.GAME_ENDED
                },
            numberOfWinningPlayer = status?.winner()?.takeIf { it > 0 }?.toLong(),
            ranking = createRanking(trial, countOfPlayers),
            endType = status?.endType()?.toString(),
            countOfSetupMoves = initializedTrial.countOfSetupMoves.toLong(),
            countOfPlayoutMoves = max(0, trial.numMoves() - initializedTrial.countOfSetupMoves).toLong(),
            mappingsOfPlayersToAgentsAtInitialization = initializedTrial.mappingsAtInitialization,
            mappingsOfPlayersToAgentsAtCompletion = mappingsOfPlayersToAgents(context),
            timingsOfAgents = createTimings(agents.metricsByAgent),
            turnsOfPlayers = createTurnCounts(playback.turnsOfPlayers),
            durationInMilliseconds = playback.durationInMilliseconds,
            versionOfMoveSerialization = VERSION_OF_MOVE_SERIALIZATION.toLong(),
            serializedMoves = (0 until trial.numMoves()).map { trial.getMove(it).toTrialFormat(null) },
        )
    }

    private fun createRanking(
        trial: Trial,
        countOfPlayers: Int,
    ): List<RankOfPlayer> {
        val rankingValues = trial.ranking()
        if (!trial.over() || rankingValues == null) return emptyList()
        return (1..countOfPlayers).map { player ->
            val ludiiRank = rankingValues[player].toDouble()
            // Some completed single-player Ludii games leave the only rank slot
            // at its uninitialized zero value. With one participant, their
            // ordinal position is necessarily rank 1; outcome remains in status.
            val normalizedRank = if (countOfPlayers == 1 && ludiiRank == 0.0) 1.0 else ludiiRank
            RankOfPlayer(player.toLong(), normalizedRank)
        }
    }

    private fun createTimings(metricsByAgent: Map<Int, MetricsOfAgent>): List<TimingOfAgent> =
        metricsByAgent.toSortedMap().map { (slot, metrics) ->
            TimingOfAgent(
                slot.toLong(),
                metrics.countOfDecisions.get().toLong(),
                metrics.totalNanos.get() / NANOS_PER_MILLISECOND,
            )
        }

    private fun createTurnCounts(turnsOfPlayers: Map<Int, Int>): List<TurnsOfPlayer> =
        turnsOfPlayers.toSortedMap().map { (player, turns) ->
            TurnsOfPlayer(player.toLong(), turns.toLong())
        }

    private fun validateRequest(
        request: RequestToExecuteLudiiTrial,
        countOfPlayers: Int,
    ) {
        require(request.numberOfTrial in 1..MAXIMUM_VALUE_OF_U32) {
            "numberOfTrial must be a positive unsigned 32-bit integer."
        }
        require(request.contentOfSource.isNotBlank()) { "contentOfSource is required." }
        validateTurnLimit(request.maxTurnsPerPlayer)
        require(request.assignments.size == countOfPlayers) {
            "Exactly one agent assignment is required per player."
        }
        val expected = (1L..countOfPlayers.toLong()).toSet()
        require(request.assignments.map(AgentForTrial::numberOfPlayer).toSet() == expected) {
            "Agent assignments must cover every player exactly once."
        }
        require(request.assignments.map(AgentForTrial::slotOfAgent).toSet() == expected) {
            "Agent slots must cover every original agent exactly once."
        }
        require(request.mappingsOfPlayersToAgentsAtInitialization.size == countOfPlayers) {
            "The initial player-to-agent mapping must cover every player."
        }
        request.assignments.forEach(::validateAgentLimits)
    }

    private fun validateTurnLimit(maxTurnsPerPlayer: Long?) {
        require(maxTurnsPerPlayer == null || maxTurnsPerPlayer in 1..Int.MAX_VALUE.toLong()) {
            "maxTurnsPerPlayer must be a positive signed 32-bit integer when supplied."
        }
    }

    private fun validateAgentLimits(assignment: AgentForTrial) {
        val maxSecondsPerMove = assignment.configuration.maxSecondsPerMove
        val maxIterationsPerMove = assignment.configuration.maxIterationsPerMove
        val maxSearchDepthPerMove = assignment.configuration.maxSearchDepthPerMove
        require(maxSecondsPerMove == null || (maxSecondsPerMove.isFinite() && maxSecondsPerMove > 0.0)) {
            "Agent thinking-time limits must be finite and positive."
        }
        require(maxIterationsPerMove == null || maxIterationsPerMove in 1..Int.MAX_VALUE.toLong()) {
            "Agent iteration limits must be positive 32-bit integers."
        }
        require(
            maxSearchDepthPerMove == null || maxSearchDepthPerMove in 1..Int.MAX_VALUE.toLong(),
        ) {
            "Agent search-depth limits must be positive 32-bit integers."
        }
    }

    private fun activePlayersForNextStep(
        context: Context,
        simultaneous: Boolean,
        countOfPlayers: Int,
    ): List<Int> =
        if (simultaneous) {
            (1..countOfPlayers).filter(context::active)
        } else {
            listOf(context.state().mover()).filter(context::active)
        }

    private fun mappingsOfPlayersToAgents(context: Context): List<MappingOfPlayerToAgent> =
        (1..context.game().players().count()).map { player ->
            MappingOfPlayerToAgent(player.toLong(), context.state().playerToAgent(player).toLong())
        }

    private fun failedResponse(failure: RuntimeException): ResponseOfLudiiTrialExecution =
        ResponseOfLudiiTrialExecution(
            OutcomeOfLudiiTrialExecution.Failed(
                failure.message ?: failure.javaClass.name,
            ),
        )

    private data class InitializedTrial(
        val context: Context,
        val countOfSetupMoves: Int,
        val mappingsAtInitialization: List<MappingOfPlayerToAgent>,
    )

    private data class RuntimeOfAgents(
        val agents: MutableList<AI?>,
        val timeLimits: DoubleArray,
        val metricsByAgent: Map<Int, MetricsOfAgent>,
        val agentsToClose: MutableList<AgentForExecution>,
    )

    private data class PlaybackOfTrial(
        val wasTruncated: Boolean,
        val turnsOfPlayers: Map<Int, Int>,
        val durationInMilliseconds: Long,
    )

    private class MetricsOfAgent {
        val countOfDecisions = AtomicInteger(0)
        val totalNanos = AtomicLong(0L)
    }

    private class AgentForExecution(
        private val assignment: AgentForTrial,
        private val delegate: AI,
        private val metrics: MetricsOfAgent,
    ) : AI() {
        private val isClosed = AtomicBoolean(false)

        val defaultMaxSecondsPerMove: Double
            get() = delegate.maxSecondsPerMove()

        fun configureDelegate() {
            assignment.configuration.leniency?.let(delegate::setLeniency)
        }

        override fun initAI(
            game: game.Game,
            playerID: Int,
        ) {
            delegate.initAI(game, playerID)
        }

        override fun selectAction(
            game: game.Game,
            context: Context,
            maxSeconds: Double,
            maxIterations: Int,
            maxDepth: Int,
        ): Move {
            val configuredMaxSecondsPerMove = assignment.configuration.maxSecondsPerMove
            val configuredMaxIterationsPerMove = assignment.configuration.maxIterationsPerMove
            val configuredMaxSearchDepthPerMove = assignment.configuration.maxSearchDepthPerMove
            val seconds = configuredMaxSecondsPerMove ?: maxSeconds
            val iterations =
                configuredMaxIterationsPerMove?.toInt()
                    ?: defaultLimit(delegate, "maxIterationsPerMove")
                    ?: maxIterations
            val depth =
                configuredMaxSearchDepthPerMove?.toInt()
                    ?: defaultLimit(delegate, "maxSearchDepthPerMove")
                    ?: maxDepth
            metrics.countOfDecisions.incrementAndGet()
            val startedAt = System.nanoTime()
            return try {
                delegate.selectAction(game, context, seconds, iterations, depth)
            } finally {
                metrics.totalNanos.addAndGet(System.nanoTime() - startedAt)
            }
        }

        override fun setWantsInterrupt(value: Boolean) {
            super.setWantsInterrupt(value)
            delegate.setWantsInterrupt(value)
        }

        override fun closeAI() {
            if (isClosed.compareAndSet(false, true)) {
                delegate.closeAI()
            }
        }

        private fun defaultLimit(
            agent: AI,
            methodName: String,
        ): Int? =
            runCatching {
                AI::class.java
                    .getDeclaredMethod(methodName)
                    .apply { isAccessible = true }
                    .invoke(agent) as Int
            }.getOrNull()
    }

    private companion object {
        const val VERSION_OF_MOVE_SERIALIZATION = 1
        const val NANOS_PER_MILLISECOND = 1_000_000L
        const val MAXIMUM_VALUE_OF_U32 = 4_294_967_295L
    }
}
