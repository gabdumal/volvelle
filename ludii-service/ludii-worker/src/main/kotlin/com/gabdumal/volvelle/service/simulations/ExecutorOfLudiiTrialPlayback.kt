package com.gabdumal.volvelle.service.simulations

import other.context.Context

/** Runs Ludii model steps and records the per-player playback counters for one trial. */
internal class ExecutorOfLudiiTrialPlayback {
    fun execute(
        game: game.Game,
        context: Context,
        countOfPlayers: Int,
        agents: RuntimeOfAgents,
        maxTurnsPerPlayer: Int?,
        checkpoint: () -> Unit,
    ): PlaybackOfTrial {
        val turnsOfPlayers = (1..countOfPlayers).associateWith { 0 }.toMutableMap()
        val startedAt = System.nanoTime()
        var wasTruncated = false
        while (!context.trial().over()) {
            checkpoint()
            val activePlayers =
                activePlayersForNextStep(context, game.isSimultaneousMoveGame(), countOfPlayers)
            check(activePlayers.isNotEmpty()) {
                "Ludii reported an unfinished trial with no active player able to decide."
            }
            if (reachedTurnLimit(activePlayers, turnsOfPlayers, maxTurnsPerPlayer)) {
                wasTruncated = true
                break
            }
            incrementTurns(activePlayers, turnsOfPlayers)
            executeModelStep(context, agents)
            checkpoint()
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

    private companion object {
        const val NANOS_PER_MILLISECOND = 1_000_000L
    }
}

internal data class PlaybackOfTrial(
    val wasTruncated: Boolean,
    val turnsOfPlayers: Map<Int, Int>,
    val durationInMilliseconds: Long,
)
