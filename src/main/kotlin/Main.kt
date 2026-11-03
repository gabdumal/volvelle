package com.gabdumal.volvelle

import app.StartDesktopApp
import game.Game
import other.AI
import other.GameLoader
import other.context.Context
import other.model.Model
import other.trial.Trial
import utils.RandomAI

data class GameResult(
    val gameName: String,
    val rankings: List<Double>,
)

class LudiiSimulation {

    fun runOneGame(game: Game): GameResult {

        val trial = Trial(game)
        val context = Context(game, trial)

        // Ludii uses 1-based player indexing.
        val agents = ArrayList<AI?>()
        agents.add(null)

        for (player in 1 .. game.players()
            .count()) {
            agents.add(RandomAI())
        }

        game.start(context)

        for (player in 1 .. game.players()
            .count()) {
            agents[player]!!.initAI(game, player)
        }

        val model: Model = context.model()

        while (!trial.over()) {
            model.startNewStep(context, agents, 1.0)
        }

        val rankings = trial.ranking()

        return GameResult(
            gameName = game.name(), rankings = (1 .. game.players()
                .count()).map { rankings[it] })
    }

}

fun main() {
    val game = GameLoader.loadGameFromName(
        "Tic-Tac-Toe.lud"
    )

    val simulation = LudiiSimulation()
    val result = simulation.runOneGame(game)

    println(result)

    val args = emptyArray<String>()
    StartDesktopApp.main(args)
}