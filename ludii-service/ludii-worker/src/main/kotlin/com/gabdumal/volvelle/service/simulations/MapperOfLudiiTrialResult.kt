package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToParticipant
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RankOfParticipant
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfParticipant
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import other.context.Context
import kotlin.math.max

/** Converts Ludii's final state and playback observations into a trial result. */
internal class MapperOfLudiiTrialResult {
    fun createOutcomeOfLudiiTrial(
        trialAfterInitialization: TrialAfterInitialization,
        runtimeOfAIInstancesForLudiiTrial: RuntimeOfAIInstancesForLudiiTrial,
        playbackOfLudiiTrial: PlaybackOfLudiiTrial,
        countOfPlayers: Int,
    ): OutcomeOfLudiiTrialExecution {
        val contextOfLudiiTrial = trialAfterInitialization.contextOfLudiiTrial
        val trialOfLudiiGame = contextOfLudiiTrial.trial()
        val result =
            createResultOfLudiiTrial(
                trialAfterInitialization,
                runtimeOfAIInstancesForLudiiTrial,
                playbackOfLudiiTrial,
                contextOfLudiiTrial,
                countOfPlayers,
            )
        return if (trialOfLudiiGame.over()) {
            OutcomeOfLudiiTrialExecution.Completed(result)
        } else {
            OutcomeOfLudiiTrialExecution.Truncated(result)
        }
    }

    private fun createResultOfLudiiTrial(
        trialAfterInitialization: TrialAfterInitialization,
        runtimeOfAIInstancesForLudiiTrial: RuntimeOfAIInstancesForLudiiTrial,
        playbackOfLudiiTrial: PlaybackOfLudiiTrial,
        contextOfLudiiTrial: Context,
        countOfPlayers: Int,
    ): ResultOfLudiiTrial {
        val trialOfLudiiGame = contextOfLudiiTrial.trial()
        val statusOfTrial = trialOfLudiiGame.status()
        val mappingsOfPlayersToParticipantsAtCompletion =
            mappingsOfPlayersToParticipants(contextOfLudiiTrial)
        val participantNumberByPlayer =
            mappingsOfPlayersToParticipantsAtCompletion.associate {
                it.numberOfPlayer to it.numberOfParticipant
            }
        val numberOfWinningPlayer = statusOfTrial?.winner()?.takeIf { it > 0 }?.toLong()
        val rankingOfPlayersFromLudii = trialOfLudiiGame.ranking()
        val rankingValues =
            if (!trialOfLudiiGame.over() || rankingOfPlayersFromLudii == null) {
                null
            } else {
                (1..countOfPlayers).map { numberOfPlayer -> rankingOfPlayersFromLudii[numberOfPlayer] }
            }
        val rankingOfPlayers = createRankingOfPlayers(trialOfLudiiGame.over(), rankingValues, countOfPlayers)
        val rankingOfParticipants =
            rankingOfPlayers
                .map { ranking ->
                    RankOfParticipant(
                        numberOfParticipant =
                            requireNotNull(participantNumberByPlayer[ranking.numberOfPlayer]) {
                                "Ludii's completion mapping omitted player ${ranking.numberOfPlayer}."
                            },
                        rank = ranking.rank,
                    )
                }.sortedBy(RankOfParticipant::numberOfParticipant)

        return ResultOfLudiiTrial(
            terminationReason =
                if (playbackOfLudiiTrial.wasTruncated && !trialOfLudiiGame.over()) {
                    TerminationReasonOfTrial.MAX_TURN_LIMIT_REACHED
                } else {
                    TerminationReasonOfTrial.GAME_ENDED
                },
            numberOfWinningPlayer = numberOfWinningPlayer,
            numberOfWinningParticipant =
                numberOfWinningPlayer?.let { participantNumberByPlayer[it] },
            ranking = rankingOfPlayers,
            rankingOfParticipants = rankingOfParticipants,
            endType = statusOfTrial?.endType()?.toString(),
            countOfSetupMoves = trialAfterInitialization.countOfSetupMoves.toLong(),
            countOfPlayoutMoves =
                max(0, trialOfLudiiGame.numMoves() - trialAfterInitialization.countOfSetupMoves).toLong(),
            mappingsOfPlayersToParticipantsAtInitialization =
                trialAfterInitialization.mappingsOfPlayersToParticipants,
            mappingsOfPlayersToParticipantsAtCompletion =
            mappingsOfPlayersToParticipantsAtCompletion,
            timingsOfParticipants =
                createTimingsOfParticipants(
                    runtimeOfAIInstancesForLudiiTrial.metricsByParticipantNumber,
                ),
            turnsOfPlayers = createTurnCountsOfPlayers(playbackOfLudiiTrial.countOfTurnsByPlayer),
            decisionsOfParticipants = runtimeOfAIInstancesForLudiiTrial.decisionsOfParticipants(),
            durationInMilliseconds = playbackOfLudiiTrial.durationInMilliseconds,
            serializedMoves =
                (0 until trialOfLudiiGame.numMoves()).map { trialOfLudiiGame.getMove(it).toTrialFormat(null) },
        )
    }

    internal fun createRankingOfPlayers(
        isTrialOver: Boolean,
        rankingValues: List<Double>?,
        countOfPlayers: Int,
    ): List<RankOfPlayer> {
        if (!isTrialOver || rankingValues == null) return emptyList()
        return (1..countOfPlayers).map { numberOfPlayer ->
            val ludiiRank = rankingValues[numberOfPlayer - 1]
            // Some completed single-player Ludii games leave the only rank slot
            // at its uninitialized zero value. With one participant, their
            // ordinal position is necessarily rank 1; outcome remains in status.
            val normalizedRank = if (countOfPlayers == 1 && ludiiRank == 0.0) 1.0 else ludiiRank
            RankOfPlayer(numberOfPlayer.toLong(), normalizedRank)
        }
    }

    internal fun createTimingsOfParticipants(
        metricsByParticipantNumber: Map<Int, MetricsOfParticipantInTrial>,
    ): List<TimingOfParticipant> =
        metricsByParticipantNumber.toSortedMap().map { (numberOfParticipant, metrics) ->
            TimingOfParticipant(
                numberOfParticipant.toLong(),
                metrics.decisionsOfParticipant.size.toLong(),
                metrics.totalThinkingTimeInNanoseconds.get() / NANOS_PER_MILLISECOND,
            )
        }

    internal fun createTurnCountsOfPlayers(countOfTurnsByPlayer: Map<Int, Int>): List<TurnsOfPlayer> =
        countOfTurnsByPlayer.toSortedMap().map { (numberOfPlayer, countOfTurns) ->
            TurnsOfPlayer(numberOfPlayer.toLong(), countOfTurns.toLong())
        }

    internal fun mappingsOfPlayersToParticipants(contextOfLudiiTrial: Context): List<MappingOfPlayerToParticipant> =
        MapperOfPlayerToParticipantInLudii.mappingsOfPlayersToParticipants(contextOfLudiiTrial)

    private companion object {
        const val NANOS_PER_MILLISECOND = 1_000_000L
    }
}

internal data class TrialAfterInitialization(
    val contextOfLudiiTrial: Context,
    val countOfSetupMoves: Int,
    val mappingsOfPlayersToParticipants: List<MappingOfPlayerToParticipant>,
)
