package com.gabdumal.volvelle.service.simulations

import other.context.Context
import other.model.AlternatingMove
import other.model.Model
import other.model.SimultaneousMove
import java.util.concurrent.CancellationException

/** Runs native Ludii model steps; Volvelle only enforces its optional per-role turn cap. */
internal class ExecutorOfLudiiTrialPlayback {
    fun execute(
        contextOfLudiiTrial: Context,
        countOfPlayers: Int,
        runtimeOfAIInstancesForLudiiTrial: RuntimeOfAIInstancesForLudiiTrial,
        maxTurnsPerPlayer: Int?,
        checkpoint: () -> Unit,
    ): PlaybackOfLudiiTrial {
        val startedAtInNanoseconds = System.nanoTime()
        var wasTruncated = false
        val countOfTurnsByPlayer = (1..countOfPlayers).associateWith { 0 }.toMutableMap()
        var nextMoveIndexToAccountFor = contextOfLudiiTrial.trial().numInitialPlacementMoves()
        var numberOfLastPlayerToMove = 0

        while (!contextOfLudiiTrial.trial().over()) {
            checkpoint()
            val modelOfCurrentPhase =
                MapperOfPlayerToParticipantInLudii.modelOfCurrentPhase(contextOfLudiiTrial)
            val activePlayersOfCurrentPhase =
                activePlayersOfCurrentPhase(contextOfLudiiTrial, countOfPlayers, modelOfCurrentPhase)
            val isNativeRandomStep =
                modelOfCurrentPhase is AlternatingMove &&
                    contextOfLudiiTrial.currentInstanceContext().state().mover() == 0
            check(activePlayersOfCurrentPhase.isNotEmpty() || isNativeRandomStep) {
                "Ludii reported an unfinished trial with no active player or native random step."
            }
            if (
                hasAnyActivePlayerReachedTurnLimit(
                    activePlayersOfCurrentPhase,
                    countOfTurnsByPlayer,
                    numberOfLastPlayerToMove,
                    modelOfCurrentPhase is AlternatingMove,
                    maxTurnsPerPlayer,
                )
            ) {
                wasTruncated = true
                break
            }

            executeStepOfLudiiModel(
                contextOfLudiiTrial,
                runtimeOfAIInstancesForLudiiTrial,
                isNativeRandomStep,
                checkpoint,
            )
            checkpoint()
            numberOfLastPlayerToMove =
                updateTurnCountsOfPlayersFromCompletedModelStep(
                    contextOfLudiiTrial = contextOfLudiiTrial,
                    countOfPlayers = countOfPlayers,
                    nextMoveIndexToAccountFor = nextMoveIndexToAccountFor,
                    numberOfLastPlayerToMove = numberOfLastPlayerToMove,
                    countOfTurnsByPlayer = countOfTurnsByPlayer,
                    modelOfCurrentPhase = modelOfCurrentPhase,
                )
            nextMoveIndexToAccountFor = contextOfLudiiTrial.trial().numMoves()
        }

        val durationInMilliseconds = (System.nanoTime() - startedAtInNanoseconds) / NANOS_PER_MILLISECOND
        return PlaybackOfLudiiTrial(
            wasTruncated = wasTruncated,
            countOfTurnsByPlayer = countOfTurnsByPlayer,
            durationInMilliseconds = durationInMilliseconds,
        )
    }

    private fun activePlayersOfCurrentPhase(
        contextOfLudiiTrial: Context,
        countOfPlayers: Int,
        modelOfCurrentPhase: Model,
    ): List<Int> {
        val contextOfCurrentLudiiInstance = contextOfLudiiTrial.currentInstanceContext()
        return when (modelOfCurrentPhase) {
            is AlternatingMove -> {
                val numberOfPlayerToMove = contextOfCurrentLudiiInstance.state().mover()
                when (numberOfPlayerToMove) {
                    0 -> emptyList()
                    in 1..countOfPlayers -> listOf(numberOfPlayerToMove).filter(contextOfLudiiTrial::active)
                    else -> error("Ludii reported an invalid alternating mover: $numberOfPlayerToMove.")
                }
            }
            is SimultaneousMove ->
                (1..countOfPlayers).filter(contextOfLudiiTrial::active)
            else -> error("The current Ludii phase does not use a supported move model.")
        }
    }

    private fun hasAnyActivePlayerReachedTurnLimit(
        activePlayersOfCurrentPhase: List<Int>,
        countOfTurnsByPlayer: Map<Int, Int>,
        numberOfLastPlayerToMove: Int,
        isAlternatingMovePhase: Boolean,
        maxTurnsPerPlayer: Int?,
    ): Boolean {
        val maximumNumberOfTurnsPerPlayer = maxTurnsPerPlayer ?: return false
        val numberOfPlayerContinuingCurrentTurn =
            numberOfLastPlayerToMove.takeIf {
                isAlternatingMovePhase && activePlayersOfCurrentPhase.singleOrNull() == numberOfLastPlayerToMove
            }
        return activePlayersOfCurrentPhase.any { numberOfPlayer ->
            numberOfPlayer != numberOfPlayerContinuingCurrentTurn &&
                countOfTurnsByPlayer.getValue(numberOfPlayer) >= maximumNumberOfTurnsPerPlayer
        }
    }

    private fun executeStepOfLudiiModel(
        contextOfLudiiTrial: Context,
        runtimeOfAIInstancesForLudiiTrial: RuntimeOfAIInstancesForLudiiTrial,
        isNativeRandomStep: Boolean,
        checkpoint: () -> Unit,
    ) {
        val modelOfLudiiTrial = contextOfLudiiTrial.model()
        val countOfMovesBeforeStep = contextOfLudiiTrial.trial().numMoves()
        val failureDuringModelStep =
            runCatching {
                modelOfLudiiTrial.startNewStep(
                    contextOfLudiiTrial,
                    runtimeOfAIInstancesForLudiiTrial.aiInstancesByParticipantNumber,
                    runtimeOfAIInstancesForLudiiTrial.maxSecondsPerMoveByParticipantNumber,
                    -1,
                    -1,
                    0.0,
                    false,
                    true,
                    false,
                    null,
                    null,
                    true,
                    Model.MoveMessageCallback { message ->
                        System.err.println("Ludii replaced an invalid agent move with a legal move: $message")
                    },
                )
                if (isNativeRandomStep) {
                    modelOfLudiiTrial.randomStep(contextOfLudiiTrial, null, null)
                }
                while (!modelOfLudiiTrial.isReady()) {
                    checkpoint()
                    checkForFailureDuringAgentDecision(runtimeOfAIInstancesForLudiiTrial)
                    Thread.sleep(MODEL_STEP_POLLING_INTERVAL_MILLISECONDS)
                }
                checkpoint()
                checkForFailureDuringAgentDecision(runtimeOfAIInstancesForLudiiTrial)
            }.exceptionOrNull()

        if (failureDuringModelStep != null) {
            val wasInterrupted = Thread.interrupted() || failureDuringModelStep is InterruptedException
            if (!modelOfLudiiTrial.isReady()) {
                runCatching { modelOfLudiiTrial.interruptAIs() }
                    .exceptionOrNull()
                    ?.let(failureDuringModelStep::addSuppressed)
            }
            if (wasInterrupted) {
                Thread.currentThread().interrupt()
            }
            val failureToPropagate =
                if (failureDuringModelStep is InterruptedException) {
                    CancellationException("The Ludii trial was cancelled.").also {
                        it.initCause(failureDuringModelStep)
                    }
                } else {
                    failureDuringModelStep
                }
            throw failureToPropagate
        }

        check(contextOfLudiiTrial.trial().numMoves() > countOfMovesBeforeStep || contextOfLudiiTrial.trial().over()) {
            "Ludii completed a model step without recording a move or ending the trial."
        }
    }

    private fun checkForFailureDuringAgentDecision(
        runtimeOfAIInstancesForLudiiTrial: RuntimeOfAIInstancesForLudiiTrial,
    ) {
        runtimeOfAIInstancesForLudiiTrial.failureDuringAgentDecision()?.let { failure ->
            throw IllegalStateException(
                "A participant decision failed while selecting a move.",
                failure,
            )
        }
    }

    /**
     * Uses trial moves for alternating turns and Ludii's per-player last-step moves
     * for simultaneous turns. The model's per-player move slots are authoritative
     * even when a move is represented as a pass rather than an ordinary action.
     */
    private fun updateTurnCountsOfPlayersFromCompletedModelStep(
        contextOfLudiiTrial: Context,
        countOfPlayers: Int,
        nextMoveIndexToAccountFor: Int,
        numberOfLastPlayerToMove: Int,
        countOfTurnsByPlayer: MutableMap<Int, Int>,
        modelOfCurrentPhase: Model,
    ): Int =
        when (modelOfCurrentPhase) {
            is AlternatingMove -> {
                var numberOfLastPlayerToMove = numberOfLastPlayerToMove
                for (moveIndex in nextMoveIndexToAccountFor until contextOfLudiiTrial.trial().numMoves()) {
                    val numberOfPlayerWhoMoved = contextOfLudiiTrial.trial().getMove(moveIndex).mover()
                    if (numberOfPlayerWhoMoved in 1..countOfPlayers) {
                        if (numberOfPlayerWhoMoved != numberOfLastPlayerToMove) {
                            countOfTurnsByPlayer[numberOfPlayerWhoMoved] =
                                countOfTurnsByPlayer.getValue(numberOfPlayerWhoMoved) + 1
                        }
                        numberOfLastPlayerToMove = numberOfPlayerWhoMoved
                    } else {
                        numberOfLastPlayerToMove = 0
                    }
                }
                numberOfLastPlayerToMove
            }
            is SimultaneousMove -> {
                val lastStepMoves =
                    requireNotNull(modelOfCurrentPhase.lastStepMoves) {
                        "Ludii did not expose the completed simultaneous model step's player moves."
                    }
                for (numberOfPlayer in 1..countOfPlayers) {
                    if (lastStepMoves.getOrNull(numberOfPlayer) != null) {
                        countOfTurnsByPlayer[numberOfPlayer] = countOfTurnsByPlayer.getValue(numberOfPlayer) + 1
                    }
                }
                0
            }
            else -> error("The current Ludii phase does not use a supported move model.")
        }

    private companion object {
        const val NANOS_PER_MILLISECOND = 1_000_000L
        const val MODEL_STEP_POLLING_INTERVAL_MILLISECONDS = 10L
    }
}

internal data class PlaybackOfLudiiTrial(
    val wasTruncated: Boolean,
    val countOfTurnsByPlayer: Map<Int, Int>,
    val durationInMilliseconds: Long,
)
