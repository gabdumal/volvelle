package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToParticipant
import other.context.Context
import other.model.AlternatingMove
import other.model.Model
import other.model.SimultaneousMove

/** Resolves Participant attribution using Ludii's active model for the current phase. */
internal object MapperOfPlayerToParticipantInLudii {
    fun modelOfCurrentPhase(contextOfLudiiTrial: Context): Model {
        val modelOfCurrentPhase = contextOfLudiiTrial.currentInstanceContext().model()
        return when (modelOfCurrentPhase) {
            is AlternatingMove, is SimultaneousMove -> modelOfCurrentPhase
            else -> throw IllegalArgumentException(
                "Volvelle supports alternating-move and simultaneous-move phases; " +
                    "the active phase uses ${modelOfCurrentPhase.javaClass.simpleName}.",
            )
        }
    }

    fun numberOfPlayerForParticipant(
        contextOfLudiiTrial: Context,
        numberOfParticipant: Int,
    ): Int {
        val contextOfCurrentLudiiInstance = contextOfLudiiTrial.currentInstanceContext()
        val modelOfCurrentPhase = modelOfCurrentPhase(contextOfLudiiTrial)
        return when (modelOfCurrentPhase) {
            is AlternatingMove -> {
                val numberOfPlayer = contextOfCurrentLudiiInstance.state().mover()
                check(
                    numberOfParticipantForPlayer(
                        contextOfCurrentLudiiInstance,
                        modelOfCurrentPhase,
                        numberOfPlayer,
                    ) == numberOfParticipant,
                ) {
                    "Ludii dispatched Participant $numberOfParticipant for Player $numberOfPlayer, " +
                        "but the current Player-to-Participant mapping disagrees."
                }
                numberOfPlayer
            }
            // SimultaneousMove selects ais.get(player) directly and ignores State.playerToAgent().
            is SimultaneousMove -> numberOfParticipant
            else -> error("The supported Ludii model check returned an unknown model.")
        }
    }

    fun mappingsOfPlayersToParticipants(contextOfLudiiTrial: Context): List<MappingOfPlayerToParticipant> {
        val contextOfCurrentLudiiInstance = contextOfLudiiTrial.currentInstanceContext()
        val modelOfCurrentPhase = modelOfCurrentPhase(contextOfLudiiTrial)
        val countOfPlayers = contextOfCurrentLudiiInstance.game().players().count()
        return (1..countOfPlayers).map { numberOfPlayer ->
            MappingOfPlayerToParticipant(
                numberOfPlayer = numberOfPlayer.toLong(),
                numberOfParticipant =
                    numberOfParticipantForPlayer(
                        contextOfCurrentLudiiInstance,
                        modelOfCurrentPhase,
                        numberOfPlayer,
                    ).toLong(),
            )
        }
    }

    private fun numberOfParticipantForPlayer(
        contextOfCurrentLudiiInstance: Context,
        modelOfCurrentPhase: Model,
        numberOfPlayer: Int,
    ): Int =
        when (modelOfCurrentPhase) {
            is AlternatingMove -> contextOfCurrentLudiiInstance.state().playerToAgent(numberOfPlayer)
            is SimultaneousMove -> numberOfPlayer
            else -> error("The supported Ludii model check returned an unknown model.")
        }
}
