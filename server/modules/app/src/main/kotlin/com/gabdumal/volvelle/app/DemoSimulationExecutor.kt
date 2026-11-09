package com.gabdumal.volvelle.app

import com.gabdumal.volvelle.application.simulation.SimulationExecutor
import com.gabdumal.volvelle.domain.simulation.SimulationProgress
import kotlinx.coroutines.delay

class DemoSimulationExecutor : SimulationExecutor {
    override suspend fun execute(
        totalGames: Long,
        onProgress: suspend (SimulationProgress) -> Unit,
    ) {
        val batchSize = (totalGames / 80).coerceAtLeast(1)

        var completedGames = 0L

        while (completedGames < totalGames) {
            delay(25)

            val remainingGames = totalGames - completedGames

            completedGames += minOf(batchSize, remainingGames)

            val wins = completedGames / 2
            val draws = completedGames / 10
            val losses = completedGames - wins - draws

            onProgress(
                SimulationProgress(
                    completedGames = completedGames,
                    wins = wins,
                    losses = losses,
                    draws = draws,
                ),
            )
        }
    }
}
