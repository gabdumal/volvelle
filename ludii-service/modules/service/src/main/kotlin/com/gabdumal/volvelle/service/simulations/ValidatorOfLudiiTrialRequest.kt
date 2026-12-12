package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial

/** Validates the worker/runtime contract before any agents are constructed. */
internal class ValidatorOfLudiiTrialRequest(
    private val actualLudiiVersion: () -> String,
    private val actualJavaVersion: () -> String?,
) {
    fun validateRuntimeVersions(request: RequestToExecuteLudiiTrial) {
        val ludiiVersion = actualLudiiVersion()
        val javaVersion = actualJavaVersion()
        require(request.expectedLudiiVersion == ludiiVersion) {
            "The simulation expects Ludii ${request.expectedLudiiVersion}, but this worker runs $ludiiVersion."
        }
        require(request.expectedJavaVersion == javaVersion) {
            "The simulation expects Java ${request.expectedJavaVersion}, but this worker runs $javaVersion."
        }
    }

    fun validateRequest(
        request: RequestToExecuteLudiiTrial,
        countOfPlayers: Int,
    ) {
        require(request.numberOfTrial in 1..MAXIMUM_VALUE_OF_U32) {
            "numberOfTrial must be a positive unsigned 32-bit integer."
        }
        require(request.contentOfSource.isNotBlank()) { "contentOfSource is required." }
        validateTurnLimit(request.maxTurnsPerPlayer)
        require(request.assignments.size == countOfPlayers) {
            "Exactly one agent assignment is required per player."
        }
        val expected = (1L..countOfPlayers.toLong()).toSet()
        require(request.assignments.map(AgentForTrial::numberOfPlayer).toSet() == expected) {
            "Agent assignments must cover every player exactly once."
        }
        require(request.assignments.map(AgentForTrial::slotOfAgent).toSet() == expected) {
            "Agent slots must cover every original agent exactly once."
        }
        require(request.mappingsOfPlayersToAgentsAtInitialization.size == countOfPlayers) {
            "The initial player-to-agent mapping must cover every player."
        }
        request.assignments.forEach(::validateAgentLimits)
    }

    private fun validateTurnLimit(maxTurnsPerPlayer: Long?) {
        require(maxTurnsPerPlayer == null || maxTurnsPerPlayer in 1..Int.MAX_VALUE.toLong()) {
            "maxTurnsPerPlayer must be a positive signed 32-bit integer when supplied."
        }
    }

    private fun validateAgentLimits(assignment: AgentForTrial) {
        val maxSecondsPerMove = assignment.configuration.maxSecondsPerMove
        val maxIterationsPerMove = assignment.configuration.maxIterationsPerMove
        val maxSearchDepthPerMove = assignment.configuration.maxSearchDepthPerMove
        require(maxSecondsPerMove == null || (maxSecondsPerMove.isFinite() && maxSecondsPerMove > 0.0)) {
            "Agent thinking-time limits must be finite and positive."
        }
        require(maxIterationsPerMove == null || maxIterationsPerMove in 1..Int.MAX_VALUE.toLong()) {
            "Agent iteration limits must be positive 32-bit integers."
        }
        require(
            maxSearchDepthPerMove == null || maxSearchDepthPerMove in 1..Int.MAX_VALUE.toLong(),
        ) {
            "Agent search-depth limits must be positive 32-bit integers."
        }
    }

    private companion object {
        const val MAXIMUM_VALUE_OF_U32 = 4_294_967_295L
    }
}
