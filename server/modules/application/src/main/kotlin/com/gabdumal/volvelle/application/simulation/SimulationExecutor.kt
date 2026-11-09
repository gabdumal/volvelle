package com.gabdumal.volvelle.application.simulation

import com.gabdumal.volvelle.domain.simulation.SimulationProgress

fun interface SimulationExecutor {
    suspend fun execute(
        totalGames: Long,
        onProgress: suspend (SimulationProgress) -> Unit,
    )
}
