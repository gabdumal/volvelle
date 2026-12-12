package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.google.gson.JsonObject
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

class TestOfLudiiTrialRequestValidator :
    FunSpec({
        val validator = ValidatorOfLudiiTrialRequest({ "1.3.14" }, { "25.0.1" })

        test("accepts the full unsigned 32-bit trial number and signed Ludii limits") {
            val request =
                createRequest(
                    numberOfTrial = 4_294_967_295L,
                    maxTurnsPerPlayer = Int.MAX_VALUE.toLong(),
                    configuration =
                        ConfigurationOfAgentForTrial(
                            maxSecondsPerMove = 0.25,
                            maxIterationsPerMove = Int.MAX_VALUE.toLong(),
                            maxSearchDepthPerMove = Int.MAX_VALUE.toLong(),
                            leniency = null,
                            parameters = JsonObject(),
                        ),
                )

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

        test("rejects assignments that do not cover every player and agent slot exactly once") {
            val duplicatePlayer = createRequest().copy(assignments = listOf(agent(1L, 1L), agent(1L, 2L)))
            val duplicateSlot = createRequest().copy(assignments = listOf(agent(1L, 1L), agent(2L, 1L)))

            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(duplicatePlayer, countOfPlayers = 2)
            }
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(duplicateSlot, countOfPlayers = 2)
            }
        }

        test("rejects missing source, invalid turn limits, and invalid agent limits") {
            val blankSource = createRequest().copy(contentOfSource = "  ")
            val invalidTurns = createRequest(maxTurnsPerPlayer = Int.MAX_VALUE.toLong() + 1L)
            val invalidSeconds =
                createRequest(
                    configuration =
                        ConfigurationOfAgentForTrial(
                            maxSecondsPerMove = Double.POSITIVE_INFINITY,
                            maxIterationsPerMove = null,
                            maxSearchDepthPerMove = null,
                            leniency = null,
                            parameters = JsonObject(),
                        ),
                )

            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(blankSource, countOfPlayers = 2)
            }
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(invalidTurns, countOfPlayers = 2)
            }
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(invalidSeconds, countOfPlayers = 2)
            }
        }

        test("rejects every Ludii Int limit before any narrowing conversion") {
            val invalidTurnLimit = createRequest(maxTurnsPerPlayer = Int.MAX_VALUE.toLong() + 1L)
            val invalidIterations =
                createRequest(
                    configuration =
                        ConfigurationOfAgentForTrial(
                            maxSecondsPerMove = null,
                            maxIterationsPerMove = Int.MAX_VALUE.toLong() + 1L,
                            maxSearchDepthPerMove = null,
                            leniency = null,
                            parameters = JsonObject(),
                        ),
                )
            val invalidSearchDepth =
                createRequest(
                    configuration =
                        ConfigurationOfAgentForTrial(
                            maxSecondsPerMove = null,
                            maxIterationsPerMove = null,
                            maxSearchDepthPerMove = Int.MAX_VALUE.toLong() + 1L,
                            leniency = null,
                            parameters = JsonObject(),
                        ),
                )

            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(invalidTurnLimit, countOfPlayers = 2)
            }
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(invalidIterations, countOfPlayers = 2)
            }
            shouldThrow<IllegalArgumentException> {
                validator.validateRequest(invalidSearchDepth, countOfPlayers = 2)
            }
        }

        test("requires one configured initial mapping per player") {
            val request = createRequest().copy(mappingsOfPlayersToAgentsAtInitialization = emptyList())

            val failure =
                shouldThrow<IllegalArgumentException> {
                    validator.validateRequest(request, countOfPlayers = 2)
                }

            failure.message shouldBe "The initial player-to-agent mapping must cover every player."
        }
    })

private fun createRequest(
    numberOfTrial: Long = 1L,
    maxTurnsPerPlayer: Long? = null,
    contentOfSource: String = "(game \"test\")",
    configuration: ConfigurationOfAgentForTrial = emptyConfigurationOfAgent(),
): RequestToExecuteLudiiTrial {
    val mapping = listOf(MappingOfPlayerToAgent(1L, 1L), MappingOfPlayerToAgent(2L, 2L))
    return RequestToExecuteLudiiTrial(
        idOfSimulation = "simulation",
        idOfTrial = "trial",
        numberOfTrial = numberOfTrial,
        expectedLudiiVersion = "1.3.14",
        expectedJavaVersion = "25.0.1",
        contentOfSource = contentOfSource,
        selections = emptyList(),
        seedOfGame = 1L,
        seedOfPlayout = 2L,
        maxTurnsPerPlayer = maxTurnsPerPlayer,
        mappingsOfPlayersToAgentsAtInitialization = mapping,
        assignments = listOf(agent(1L, 1L, configuration), agent(2L, 2L, configuration)),
    )
}

private fun agent(
    player: Long,
    slot: Long,
    configuration: ConfigurationOfAgentForTrial = emptyConfigurationOfAgent(),
) = AgentForTrial(player, slot, "Random", configuration, slot)

private fun emptyConfigurationOfAgent() = ConfigurationOfAgentForTrial(null, null, null, null, JsonObject())
