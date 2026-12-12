package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import other.context.Context
import kotlin.math.max

/** Converts completed Ludii state and playback metrics into the worker's transport result. */
internal class MapperOfLudiiTrialResult {
    fun createOutcome(
        initializedTrial: InitializedTrial,
        agents: RuntimeOfAgents,
        playback: PlaybackOfTrial,
        countOfPlayers: Int,
    ): OutcomeOfLudiiTrialExecution {
        val context = initializedTrial.context
        val trial = context.trial()
        val result = createResult(initializedTrial, agents, playback, context, countOfPlayers)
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
        val ludiiRanking = trial.ranking()
        val rankingValues =
            if (!trial.over() || ludiiRanking == null) {
                null
            } else {
                (1..countOfPlayers).map { player -> ludiiRanking[player].toDouble() }
            }
        return ResultOfLudiiTrial(
            terminationReason =
                if (playback.wasTruncated && !trial.over()) {
                    TerminationReasonOfTrial.MAX_TURN_LIMIT_REACHED
                } else {
                    TerminationReasonOfTrial.GAME_ENDED
                },
            numberOfWinningPlayer = status?.winner()?.takeIf { it > 0 }?.toLong(),
            ranking = createRanking(trial.over(), rankingValues, countOfPlayers),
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

    internal fun createRanking(
        trialIsOver: Boolean,
        rankingValues: List<Double>?,
        countOfPlayers: Int,
    ): List<RankOfPlayer> {
        if (!trialIsOver || rankingValues == null) return emptyList()
        return (1..countOfPlayers).map { player ->
            val ludiiRank = rankingValues[player - 1]
            // Some completed single-player Ludii games leave the only rank slot
            // at its uninitialized zero value. With one participant, their
            // ordinal position is necessarily rank 1; outcome remains in status.
            val normalizedRank = if (countOfPlayers == 1 && ludiiRank == 0.0) 1.0 else ludiiRank
            RankOfPlayer(player.toLong(), normalizedRank)
        }
    }

    internal fun createTimings(metricsByAgent: Map<Int, MetricsOfAgent>): List<TimingOfAgent> =
        metricsByAgent.toSortedMap().map { (slot, metrics) ->
            TimingOfAgent(
                slot.toLong(),
                metrics.countOfDecisions.get().toLong(),
                metrics.totalNanos.get() / NANOS_PER_MILLISECOND,
            )
        }

    internal fun createTurnCounts(turnsOfPlayers: Map<Int, Int>): List<TurnsOfPlayer> =
        turnsOfPlayers.toSortedMap().map { (player, turns) ->
            TurnsOfPlayer(player.toLong(), turns.toLong())
        }

    internal fun mappingsOfPlayersToAgents(context: Context): List<MappingOfPlayerToAgent> =
        (1..context.game().players().count()).map { player ->
            MappingOfPlayerToAgent(player.toLong(), context.state().playerToAgent(player).toLong())
        }

    private companion object {
        const val VERSION_OF_MOVE_SERIALIZATION = 1
        const val NANOS_PER_MILLISECOND = 1_000_000L
    }
}

internal data class InitializedTrial(
    val context: Context,
    val countOfSetupMoves: Int,
    val mappingsAtInitialization: List<MappingOfPlayerToAgent>,
)
