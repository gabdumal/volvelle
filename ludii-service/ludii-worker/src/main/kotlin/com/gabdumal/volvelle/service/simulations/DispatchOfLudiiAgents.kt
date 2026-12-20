package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import other.context.Context
import other.model.AlternatingMove
import other.model.Model
import other.model.SimultaneousMove

/** Resolves attribution from the model Ludii is executing in the current game phase. */
internal object DispatchOfLudiiAgents {
    fun activeModel(context: Context): Model = context.currentInstanceContext().model()

    fun requireSupportedModel(context: Context): Model =
        when (val model = activeModel(context)) {
            is AlternatingMove, is SimultaneousMove -> model
            else -> throw IllegalArgumentException(
                "Volvelle supports Ludii alternating-move and simultaneous-move phases; " +
                    "the active phase uses ${model.javaClass.simpleName}.",
            )
        }

    fun numberOfAgentForPlayer(
        context: Context,
        numberOfPlayer: Int,
    ): Int =
        when (requireSupportedModel(context)) {
            is AlternatingMove -> context.state().playerToAgent(numberOfPlayer)
            is SimultaneousMove -> numberOfPlayer
            else -> error("The supported Ludii model check returned an unknown model.")
        }

    fun numberOfPlayerForAgent(
        context: Context,
        numberOfAgent: Int,
    ): Int =
        when (requireSupportedModel(context)) {
            is AlternatingMove -> {
                val numberOfPlayer = context.state().mover()
                check(context.state().playerToAgent(numberOfPlayer) == numberOfAgent) {
                    "Ludii dispatched Agent $numberOfAgent for Player $numberOfPlayer, " +
                        "but the current Player-to-Agent mapping disagrees."
                }
                numberOfPlayer
            }
            is SimultaneousMove -> numberOfAgent
            else -> error("The supported Ludii model check returned an unknown model.")
        }

    fun mappings(
        context: Context,
        countOfPlayers: Int,
    ): List<MappingOfPlayerToAgent> {
        requireSupportedModel(context)
        return (1..countOfPlayers).map { player ->
            MappingOfPlayerToAgent(
                numberOfPlayer = player.toLong(),
                numberOfAgent = numberOfAgentForPlayer(context, player).toLong(),
            )
        }
    }

    fun isAlternatingMove(context: Context): Boolean = requireSupportedModel(context) is AlternatingMove

    fun activePlayers(
        context: Context,
        countOfPlayers: Int,
    ): List<Int> {
        val instanceContext = context.currentInstanceContext()
        return when (requireSupportedModel(context)) {
            is AlternatingMove ->
                listOf(instanceContext.state().mover()).filter { player -> instanceContext.active(player) }
            is SimultaneousMove ->
                (1..countOfPlayers).filter { player -> instanceContext.active(player) }
            else -> error("The supported Ludii model check returned an unknown model.")
        }
    }
}
