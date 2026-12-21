package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.ParticipantForTrial
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial

/** Validates the worker request before creating any per-trial AI instances. */
internal class ValidatorOfLudiiTrialRequest(
    private val actualLudiiVersion: () -> String,
    private val actualJavaVersion: () -> String?,
) {
    fun validateRuntimeVersions(request: RequestToExecuteLudiiTrial) {
        val ludiiVersion = actualLudiiVersion()
        val javaVersion = actualJavaVersion()
        require(request.expectedLudiiVersion == ludiiVersion) {
            "The simulation expects Ludii ${request.expectedLudiiVersion}, but this runtime runs $ludiiVersion."
        }
        require(request.expectedJavaVersion == javaVersion) {
            "The simulation expects Java ${request.expectedJavaVersion}, but this runtime runs $javaVersion."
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
        require(request.participants.size == countOfPlayers) {
            "Exactly one participant is required per player."
        }
        val expectedParticipantNumbers = (1L..countOfPlayers.toLong()).toSet()
        val actualParticipantNumbers =
            request.participants.map(ParticipantForTrial::numberOfParticipant).toSet()
        require(actualParticipantNumbers == expectedParticipantNumbers) {
            "Participants must cover every participant number exactly once."
        }
        require(request.participants.all { it.registeredAgentStrategyName.isNotBlank() }) {
            "Every participant must select a registered agent strategy."
        }
    }

    private fun validateTurnLimit(maxTurnsPerPlayer: Int?) {
        require(maxTurnsPerPlayer == null || maxTurnsPerPlayer > 0) {
            "maxTurnsPerPlayer must be a positive signed 32-bit integer when supplied."
        }
    }

    private companion object {
        const val MAXIMUM_VALUE_OF_U32 = 4_294_967_295L
    }
}
