package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.ParticipantForTrial
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

class TestOfLudiiTrialRequestValidator :
    FunSpec({
        val validator = ValidatorOfLudiiTrialRequest({ "1.3.14" }, { "25.0.1" })

        test("accepts the full unsigned 32-bit trial number and valid Participants") {
            val request = createRequest(numberOfTrial = 4_294_967_295L, maxTurnsPerPlayer = Int.MAX_VALUE)
            validator.validateRuntimeVersions(request)
            validator.validateRequest(request, countOfPlayers = 2)
        }

        test("rejects a different Ludii or Java runtime version") {
            val request = createRequest()
            shouldThrow<IllegalArgumentException> {
                ValidatorOfLudiiTrialRequest({ "1.3.13" }, { "25.0.1" }).validateRuntimeVersions(request)
            }
            shouldThrow<IllegalArgumentException> {
                ValidatorOfLudiiTrialRequest({ "1.3.14" }, { "25.0.2" }).validateRuntimeVersions(request)
            }
        }

        test("rejects trial numbers outside the unsigned 32-bit range") {
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(createRequest(numberOfTrial = 0L), countOfPlayers = 2)
            }
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(createRequest(numberOfTrial = 4_294_967_296L), countOfPlayers = 2)
            }
        }

        test("requires exactly one Participant for each Player role") {
            val missingParticipant =
                createRequest().copy(participants = listOf(participant(1L)))
            val duplicateParticipant =
                createRequest().copy(participants = listOf(participant(1L), participant(1L)))
            val outOfRangeParticipant =
                createRequest().copy(participants = listOf(participant(1L), participant(3L)))
            listOf(missingParticipant, duplicateParticipant, outOfRangeParticipant).forEach { request ->
                shouldThrow<IllegalArgumentException> {
                    validator.validateRequest(request, countOfPlayers = 2)
                }
            }
        }

        test("rejects missing source and non-positive turn limits") {
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(createRequest(contentOfSource = "  "), countOfPlayers = 2)
            }
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(createRequest(maxTurnsPerPlayer = 0), countOfPlayers = 2)
            }
        }

        test("rejects a participant count that differs from Ludii's player count") {
            val failure =
                shouldThrow<IllegalArgumentException> {
                    validator.validateRequest(createRequest(), countOfPlayers = 3)
                }
            failure.message shouldBe "Exactly one participant is required per player."
        }
    })

private fun createRequest(
    numberOfTrial: Long = 1L,
    maxTurnsPerPlayer: Int? = null,
    contentOfSource: String = "(game \"test\")",
): RequestToExecuteLudiiTrial =
    RequestToExecuteLudiiTrial(
        idOfSimulation = "simulation",
        idOfTrial = "trial",
        numberOfTrial = numberOfTrial,
        expectedLudiiVersion = "1.3.14",
        expectedJavaVersion = "25.0.1",
        contentOfSource = contentOfSource,
        selections = emptyList(),
        maxTurnsPerPlayer = maxTurnsPerPlayer,
        participants = listOf(participant(1L), participant(2L)),
    )

private fun participant(numberOfParticipant: Long) = ParticipantForTrial(numberOfParticipant, "Random")
