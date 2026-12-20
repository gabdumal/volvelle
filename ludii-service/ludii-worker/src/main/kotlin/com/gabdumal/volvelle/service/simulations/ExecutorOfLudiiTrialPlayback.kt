package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.DecisionOfAgent
import other.context.Context

/** Runs native Ludii model steps; Volvelle only enforces its optional per-role turn cap. */
internal class ExecutorOfLudiiTrialPlayback {
    fun execute(
        context: Context,
        countOfPlayers: Int,
        countOfSetupMoves: Int,
        agents: RuntimeOfAgents,
        maxTurnsPerPlayer: Int?,
        checkpoint: () -> Unit,
    ): PlaybackOfTrial {
        val startedAt = System.nanoTime()
        var wasTruncated = false
        val turnsOfPlayers = (1..countOfPlayers).associateWith { 0 }.toMutableMap()
        var nextMoveIndex = countOfSetupMoves
        var previousMover = 0

        while (!context.trial().over()) {
            checkpoint()
            val activePlayers = DispatchOfLudiiAgents.activePlayers(context, countOfPlayers)
            check(activePlayers.isNotEmpty()) {
                "Ludii reported an unfinished trial with no active player able to decide."
            }
            if (
                reachedTurnLimit(
                    activePlayers,
                    turnsOfPlayers,
                    previousMover,
                    DispatchOfLudiiAgents.isAlternatingMove(context),
                    maxTurnsPerPlayer,
                )
            ) {
                wasTruncated = true
                break
            }

            val moveCountBefore = context.trial().numMoves()
            executeModelStep(context, agents)
            checkpoint()
            val decisions = agents.decisions()
            previousMover =
                updateTurnCountsForNewMoves(
                    context = context,
                    countOfPlayers = countOfPlayers,
                    nextMoveIndex = nextMoveIndex,
                    previousMover = previousMover,
                    turnsOfPlayers = turnsOfPlayers,
                    decisions = decisions,
                )
            nextMoveIndex = context.trial().numMoves()
            check(nextMoveIndex >= moveCountBefore) {
                "Ludii reduced the Trial move history while executing a model step."
            }
        }

        val duration = (System.nanoTime() - startedAt) / NANOS_PER_MILLISECOND
        return PlaybackOfTrial(
            wasTruncated = wasTruncated,
            turnsOfPlayers = turnsOfPlayers,
            durationInMilliseconds = duration,
        )
    }

    private fun reachedTurnLimit(
        activePlayers: List<Int>,
        turnsOfPlayers: Map<Int, Int>,
        previousMover: Int,
        isAlternatingMove: Boolean,
        maxTurnsPerPlayer: Int?,
    ): Boolean {
        val turnLimit = maxTurnsPerPlayer ?: return false
        val playerContinuingCurrentTurn =
            previousMover.takeIf { isAlternatingMove && activePlayers.singleOrNull() == previousMover }
        return activePlayers.any { player ->
            player != playerContinuingCurrentTurn && turnsOfPlayers.getValue(player) >= turnLimit
        }
    }

    private fun executeModelStep(
        context: Context,
        agents: RuntimeOfAgents,
    ) {
        DispatchOfLudiiAgents.requireSupportedModel(context)
        val moveCountBefore = context.trial().numMoves()
        context.model().startNewStep(context, agents.agents, agents.timeLimits)
        check(context.trial().numMoves() > moveCountBefore || context.trial().over()) {
            "Ludii completed a model step without recording a move or ending the trial."
        }
    }

    /**
     * Derives role turns from newly appended Ludii moves. A simultaneous combined
     * move has a synthetic mover outside the Player range, so the decision records
     * for that move identify the Players who actually participated.
     */
    private fun updateTurnCountsForNewMoves(
        context: Context,
        countOfPlayers: Int,
        nextMoveIndex: Int,
        previousMover: Int,
        turnsOfPlayers: MutableMap<Int, Int>,
        decisions: List<DecisionOfAgent>,
    ): Int {
        var lastMover = previousMover
        for (moveIndex in nextMoveIndex until context.trial().numMoves()) {
            val mover = context.trial().getMove(moveIndex).mover()
            if (mover in 1..countOfPlayers) {
                if (mover != lastMover) {
                    turnsOfPlayers[mover] = turnsOfPlayers.getValue(mover) + 1
                }
                lastMover = mover
            } else {
                decisions
                    .asSequence()
                    .filter { it.moveIndex == moveIndex.toLong() }
                    .map { it.numberOfPlayer.toInt() }
                    .distinct()
                    .forEach { player ->
                        if (player in 1..countOfPlayers) {
                            turnsOfPlayers[player] = turnsOfPlayers.getValue(player) + 1
                        }
                    }
                lastMover = 0
            }
        }
        return lastMover
    }

    private companion object {
        const val NANOS_PER_MILLISECOND = 1_000_000L
    }
}

internal data class PlaybackOfTrial(
    val wasTruncated: Boolean,
    val turnsOfPlayers: Map<Int, Int>,
    val durationInMilliseconds: Long,
)
