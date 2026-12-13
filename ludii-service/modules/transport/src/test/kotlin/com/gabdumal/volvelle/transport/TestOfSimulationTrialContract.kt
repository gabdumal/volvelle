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
            val gson = gsonConfiguredForJsonRpc()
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
            val json = gson.toJson(request)

            check(json.contains("\"numberOfPlayer\""))
            check(json.contains("\"slotOfAgent\""))
            check(json.contains("\"numberOfTrial\":4294967295"))
            check(json.contains("\"seedOfGame\":-9223372036854775808"))
            check(json.contains("\"seedOfPlayout\":9223372036854775807"))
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
            val selectionObject = requestObject.getAsJsonArray("selections").single().asJsonObject
            check(selectionObject.get("nameOfOption").asString == "Board Size")
            check(selectionObject.get("nameOfItem").asString == "5x5")

            val decoded = gson.fromJson(json, RequestToExecuteLudiiTrial::class.java)
            check(decoded.maxTurnsPerPlayer == null)
            check(decoded.selections.single() == SelectionOfOption("Board Size", "5x5"))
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
            check(json.contains(""""status":"completed""""))
            check(!json.contains("messageOfFailure"))

            val decoded = gson.fromJson(json, ResponseOfLudiiTrialExecution::class.java)
            check(decoded.outcome is OutcomeOfLudiiTrialExecution.Completed)

            val nullableResult = result.copy(numberOfWinningPlayer = null, endType = null)
            val nullableJson =
                gson.toJson(
                    ResponseOfLudiiTrialExecution(
                        outcome = OutcomeOfLudiiTrialExecution.Completed(nullableResult),
                    ),
                )
            val decodedNullable =
                gson
                    .fromJson(nullableJson, ResponseOfLudiiTrialExecution::class.java)
                    .outcome as OutcomeOfLudiiTrialExecution.Completed
            check(decodedNullable.result.numberOfWinningPlayer == null)
            check(decodedNullable.result.endType == null)

            val missingRequiredResultField =
                JsonParser.parseString(json).asJsonObject.apply {
                    getAsJsonObject("outcome")
                        .getAsJsonObject("result")
                        .remove("countOfSetupMoves")
                }
            check(
                runCatching {
                    gson.fromJson(missingRequiredResultField, ResponseOfLudiiTrialExecution::class.java)
                }.isFailure,
            )

            val numericTerminationReason =
                JsonParser.parseString(json).asJsonObject.apply {
                    getAsJsonObject("outcome")
                        .getAsJsonObject("result")
                        .addProperty("terminationReason", 0)
                }
            check(
                runCatching {
                    gson.fromJson(numericTerminationReason, ResponseOfLudiiTrialExecution::class.java)
                }.isFailure,
            )

            val truncatedJson =
                gson.toJson(
                    ResponseOfLudiiTrialExecution(
                        outcome = OutcomeOfLudiiTrialExecution.Truncated(result),
                    ),
                )
            check(truncatedJson.contains(""""status":"truncated""""))
            val decodedTruncated = gson.fromJson(truncatedJson, ResponseOfLudiiTrialExecution::class.java)
            check(decodedTruncated.outcome is OutcomeOfLudiiTrialExecution.Truncated)
        }

        test("full Rust unsigned values survive Kotlin Long transport without narrowing") {
            val maximumOfU32 = 4_294_967_295L
            val request =
                RequestToExecuteLudiiTrial(
                    idOfSimulation = "simulation-1",
                    idOfTrial = "trial-1",
                    numberOfTrial = maximumOfU32,
                    expectedLudiiVersion = "1.3.14",
                    expectedJavaVersion = "25",
                    contentOfSource = "(game \"Chess\")",
                    selections = listOf(SelectionOfOption("Board Size", "5x5")),
                    seedOfGame = Long.MIN_VALUE,
                    seedOfPlayout = Long.MAX_VALUE,
                    maxTurnsPerPlayer = maximumOfU32,
                    mappingsOfPlayersToAgentsAtInitialization =
                        listOf(MappingOfPlayerToAgent(maximumOfU32, maximumOfU32)),
                    assignments =
                        listOf(
                            AgentForTrial(
                                numberOfPlayer = maximumOfU32,
                                slotOfAgent = maximumOfU32,
                                registeredAgentName = "Random",
                                configuration =
                                    ConfigurationOfAgentForTrial(
                                        maxSecondsPerMove = null,
                                        maxIterationsPerMove = maximumOfU32,
                                        maxSearchDepthPerMove = maximumOfU32,
                                        leniency = null,
                                        parameters = JsonObject(),
                                    ),
                                seed = Long.MIN_VALUE,
                            ),
                        ),
                )
            val gson = gsonConfiguredForJsonRpc()
            val decoded = gson.fromJson(gson.toJson(request), RequestToExecuteLudiiTrial::class.java)
            val decodedAssignment = decoded.assignments.single()
            val decodedMapping = decoded.mappingsOfPlayersToAgentsAtInitialization.single()

            check(decoded.numberOfTrial == maximumOfU32)
            check(decoded.maxTurnsPerPlayer == maximumOfU32)
            check(decodedMapping.numberOfPlayer == maximumOfU32)
            check(decodedMapping.slotOfAgent == maximumOfU32)
            check(decodedAssignment.numberOfPlayer == maximumOfU32)
            check(decodedAssignment.slotOfAgent == maximumOfU32)
            check(decodedAssignment.configuration.maxIterationsPerMove == maximumOfU32)
            check(decodedAssignment.configuration.maxSearchDepthPerMove == maximumOfU32)
            check(decodedAssignment.seed == Long.MIN_VALUE)
            check(decoded.seedOfGame == Long.MIN_VALUE)
            check(decoded.seedOfPlayout == Long.MAX_VALUE)

            val result =
                ResultOfLudiiTrial(
                    terminationReason = TerminationReasonOfTrial.GAME_ENDED,
                    numberOfWinningPlayer = maximumOfU32,
                    ranking = listOf(RankOfPlayer(maximumOfU32, 1.0)),
                    endType = null,
                    countOfSetupMoves = maximumOfU32,
                    countOfPlayoutMoves = maximumOfU32,
                    mappingsOfPlayersToAgentsAtInitialization =
                        listOf(MappingOfPlayerToAgent(maximumOfU32, maximumOfU32)),
                    mappingsOfPlayersToAgentsAtCompletion =
                        listOf(MappingOfPlayerToAgent(maximumOfU32, maximumOfU32)),
                    timingsOfAgents = listOf(TimingOfAgent(maximumOfU32, maximumOfU32, Long.MAX_VALUE)),
                    turnsOfPlayers = listOf(TurnsOfPlayer(maximumOfU32, maximumOfU32)),
                    durationInMilliseconds = Long.MAX_VALUE,
                    versionOfMoveSerialization = maximumOfU32,
                    serializedMoves = emptyList(),
                )
            val resultResponse =
                ResponseOfLudiiTrialExecution(
                    outcome = OutcomeOfLudiiTrialExecution.Completed(result),
                )
            val decodedResultResponse =
                gson.fromJson(gson.toJson(resultResponse), ResponseOfLudiiTrialExecution::class.java)
            val decodedResult = (decodedResultResponse.outcome as OutcomeOfLudiiTrialExecution.Completed).result

            check(decodedResult == result)
            check(decodedResult.numberOfWinningPlayer == maximumOfU32)
            check(decodedResult.ranking.single().numberOfPlayer == maximumOfU32)
            check(decodedResult.countOfSetupMoves == maximumOfU32)
            check(decodedResult.countOfPlayoutMoves == maximumOfU32)
            check(decodedResult.mappingsOfPlayersToAgentsAtInitialization.single().slotOfAgent == maximumOfU32)
            check(decodedResult.timingsOfAgents.single().slotOfAgent == maximumOfU32)
            check(decodedResult.timingsOfAgents.single().countOfDecisions == maximumOfU32)
            check(decodedResult.turnsOfPlayers.single().numberOfPlayer == maximumOfU32)
            check(decodedResult.turnsOfPlayers.single().countOfTurns == maximumOfU32)
            check(decodedResult.versionOfMoveSerialization == maximumOfU32)
            check(decodedResult.durationInMilliseconds == Long.MAX_VALUE)
            check(decodedResult.timingsOfAgents.single().totalThinkingTimeInMilliseconds == Long.MAX_VALUE)
        }

        test("required trial request fields reject omission while nullable values remain optional") {
            val gson = gsonConfiguredForJsonRpc()
            val request =
                RequestToExecuteLudiiTrial(
                    idOfSimulation = "simulation-1",
                    idOfTrial = "trial-1",
                    numberOfTrial = 1L,
                    expectedLudiiVersion = "1.3.14",
                    expectedJavaVersion = "25",
                    contentOfSource = "(game \"Chess\")",
                    selections = listOf(SelectionOfOption("Board Size", "5x5")),
                    seedOfGame = 1L,
                    seedOfPlayout = 2L,
                    maxTurnsPerPlayer = null,
                    mappingsOfPlayersToAgentsAtInitialization = listOf(MappingOfPlayerToAgent(1L, 1L)),
                    assignments =
                        listOf(
                            AgentForTrial(
                                numberOfPlayer = 1L,
                                slotOfAgent = 1L,
                                registeredAgentName = "Random",
                                configuration =
                                    ConfigurationOfAgentForTrial(null, null, null, null, JsonObject()),
                                seed = 13L,
                            ),
                        ),
                )
            val requestJson = JsonParser.parseString(gson.toJson(request)).asJsonObject

            val missingTrialId = requestJson.deepCopy().apply { remove("idOfTrial") }
            check(
                runCatching {
                    gson.fromJson(missingTrialId, RequestToExecuteLudiiTrial::class.java)
                }.isFailure,
            )

            val missingSelectionItem =
                requestJson.deepCopy().apply {
                    getAsJsonArray("selections").single().asJsonObject.remove("nameOfItem")
                }
            check(
                runCatching {
                    gson.fromJson(missingSelectionItem, RequestToExecuteLudiiTrial::class.java)
                }.isFailure,
            )

            val missingAgentSeed =
                requestJson.deepCopy().apply {
                    getAsJsonArray("assignments").single().asJsonObject.remove("seed")
                }
            check(
                runCatching {
                    gson.fromJson(missingAgentSeed, RequestToExecuteLudiiTrial::class.java)
                }.isFailure,
            )

            val missingParameters =
                requestJson.deepCopy().apply {
                    getAsJsonArray("assignments")
                        .single()
                        .asJsonObject
                        .getAsJsonObject("configuration")
                        .remove("parameters")
                }
            check(
                runCatching {
                    gson.fromJson(missingParameters, RequestToExecuteLudiiTrial::class.java)
                }.isFailure,
            )
            check(gson.fromJson(requestJson, RequestToExecuteLudiiTrial::class.java).maxTurnsPerPlayer == null)
        }

        test("failed trial outcomes serialize without a result and reject invalid shapes") {
            val gson = gsonConfiguredForJsonRpc()
            val response =
                ResponseOfLudiiTrialExecution(
                    OutcomeOfLudiiTrialExecution.Failed("agent failed"),
                )
            val json = gson.toJson(response)
            check(json.contains(""""status":"failed""""))
            check(json.contains(""""messageOfFailure":"agent failed""""))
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
