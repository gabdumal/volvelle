package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RankOfPlayer
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.gabdumal.volvelle.transport.simulations.dto.TimingOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.TurnsOfPlayer
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import io.kotest.core.spec.style.FunSpec

class TestOfSimulationTrialContract :
    FunSpec({
        test("trial request serializes the Rust noun-first field names") {
            val request =
                RequestToExecuteLudiiTrial(
                    idOfSimulation = "simulation-1",
                    idOfTrial = "trial-1",
                    numberOfTrial = 4_294_967_295L,
                    expectedLudiiVersion = "1.3.14",
                    expectedJavaVersion = "25",
                    contentOfSource = "(game \"Chess\")",
                    selections = listOf(SelectionOfOption("Board Size", "5x5")),
                    seedOfGame = Long.MIN_VALUE,
                    seedOfPlayout = Long.MAX_VALUE,
                    maxTurnsPerPlayer = null,
                    mappingsOfPlayersToAgentsAtInitialization = listOf(MappingOfPlayerToAgent(1L, 1L)),
                    assignments =
                        listOf(
                            AgentForTrial(
                                numberOfPlayer = 1L,
                                slotOfAgent = 1L,
                                registeredAgentName = "Random",
                                configuration =
                                    ConfigurationOfAgentForTrial(
                                        maxSecondsPerMove = null,
                                        maxIterationsPerMove = null,
                                        maxSearchDepthPerMove = null,
                                        leniency = null,
                                        parameters = JsonObject(),
                                    ),
                                seed = 13L,
                            ),
                        ),
                )
            val json = gsonConfiguredForJsonRpc().toJson(request)

            check(json.contains("\"numberOfPlayer\""))
            check(json.contains("\"slotOfAgent\""))
            check(json.contains("\"numberOfTrial\":4294967295"))
            check(json.contains("\"seedOfGame\":-9223372036854775808"))
            check(json.contains("\"seedOfPlayout\":9223372036854775807"))
            check(json.contains("\"selections\":[{\"nameOfOption\":\"Board Size\",\"nameOfItem\":\"5x5\"}]"))
            val requestObject = JsonParser.parseString(json).asJsonObject
            check(
                requestObject.keySet() - setOf("maxTurnsPerPlayer") ==
                    setOf(
                        "idOfSimulation",
                        "idOfTrial",
                        "numberOfTrial",
                        "expectedLudiiVersion",
                        "expectedJavaVersion",
                        "contentOfSource",
                        "selections",
                        "seedOfGame",
                        "seedOfPlayout",
                        "mappingsOfPlayersToAgentsAtInitialization",
                        "assignments",
                    ),
            )
        }

        test("trial result serializes the Rust noun-first field names") {
            val result =
                ResultOfLudiiTrial(
                    terminationReason = TerminationReasonOfTrial.GAME_ENDED,
                    numberOfWinningPlayer = 1L,
                    ranking = listOf(RankOfPlayer(1L, 1.0)),
                    endType = "normal",
                    countOfSetupMoves = 0L,
                    countOfPlayoutMoves = 1L,
                    mappingsOfPlayersToAgentsAtInitialization = listOf(MappingOfPlayerToAgent(1L, 1L)),
                    mappingsOfPlayersToAgentsAtCompletion = listOf(MappingOfPlayerToAgent(1L, 1L)),
                    timingsOfAgents = listOf(TimingOfAgent(1L, 1L, 12L)),
                    turnsOfPlayers = listOf(TurnsOfPlayer(1L, 1L)),
                    durationInMilliseconds = 12L,
                    versionOfMoveSerialization = 1L,
                    serializedMoves = listOf("move"),
                )
            val response =
                ResponseOfLudiiTrialExecution(
                    outcome = OutcomeOfLudiiTrialExecution.Completed(result),
                )
            val gson = gsonConfiguredForJsonRpc()
            val json = gson.toJson(response)

            listOf(
                "numberOfWinningPlayer",
                "numberOfPlayer",
                "slotOfAgent",
                "totalThinkingTimeInMilliseconds",
                "mappingsOfPlayersToAgentsAtInitialization",
                "mappingsOfPlayersToAgentsAtCompletion",
                "turnsOfPlayers",
            ).forEach { field -> check(json.contains("\"$field\"")) }
            check(json.contains("\"status\":\"completed\""))
            check(!json.contains("messageOfFailure"))

            val decoded = gson.fromJson(json, ResponseOfLudiiTrialExecution::class.java)
            check(decoded.outcome is OutcomeOfLudiiTrialExecution.Completed)

            val truncatedJson =
                gson.toJson(
                    ResponseOfLudiiTrialExecution(
                        outcome = OutcomeOfLudiiTrialExecution.Truncated(result),
                    ),
                )
            check(truncatedJson.contains("\"status\":\"truncated\""))
            val decodedTruncated = gson.fromJson(truncatedJson, ResponseOfLudiiTrialExecution::class.java)
            check(decodedTruncated.outcome is OutcomeOfLudiiTrialExecution.Truncated)
        }

        test("failed trial outcomes serialize without a result and reject invalid shapes") {
            val gson = gsonConfiguredForJsonRpc()
            val response =
                ResponseOfLudiiTrialExecution(
                    OutcomeOfLudiiTrialExecution.Failed("agent failed"),
                )
            val json = gson.toJson(response)
            check(json.contains("\"status\":\"failed\""))
            check(json.contains("\"messageOfFailure\":\"agent failed\""))
            check(!json.contains("\"result\""))
            check(
                runCatching {
                    gson.fromJson(
                        """{"outcome":{"status":"failed","result":{}}}""",
                        ResponseOfLudiiTrialExecution::class.java,
                    )
                }.isFailure,
            )
        }
    })
