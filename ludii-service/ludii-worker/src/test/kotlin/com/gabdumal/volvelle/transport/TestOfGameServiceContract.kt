package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.dto.GameDiagnostic
import com.gabdumal.volvelle.transport.games.dto.ItemOfLudiiOption
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.OptionDefinitionOfOriginInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.OptionOfLudiiGameInspection
import com.gabdumal.volvelle.transport.games.dto.OriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionModeOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.ludii.dto.LudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.LudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.google.gson.JsonParser
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainAll
import org.eclipse.lsp4j.jsonrpc.services.ServiceEndpoints

class TestOfGameServiceContract :
    FunSpec({
        test("LSP4J registers the exact dotted wire method names") {
            ServiceEndpoints.getSupportedMethods(ServiceOfVolvelle::class.java).keys shouldContainAll
                listOf("game.inspect", "game.compile")
        }

        test("game DTOs expose structured Option–Item selections and Origin definitions") {
            val gson = gsonConfiguredForJsonRpc()
            val inspectRequest = gson.toJson(RequestToInspectGame(contentOfSource = "(game \"Chess\")"))
            check(inspectRequest.contains("\"contentOfSource\""))

            val compileRequest =
                gson.toJson(
                    RequestToCompileGame(
                        contentOfSource = "(game \"Chess\")",
                        selections = listOf(SelectionOfOption("Board Size", "5x5")),
                    ),
                )
            check(compileRequest.contains("\"selections\""))
            check(compileRequest.contains(""""nameOfOption":"Board Size""""))
            check(compileRequest.contains(""""nameOfItem":"5x5""""))
            val compileRequestObject = JsonParser.parseString(compileRequest).asJsonObject
            check(compileRequestObject.keySet() == setOf("contentOfSource", "selections"))
            check(
                compileRequestObject
                    .getAsJsonArray("selections")
                    .single()
                    .asJsonObject
                    .keySet() ==
                    setOf("nameOfOption", "nameOfItem"),
            )

            val agentDiscoveryRequest =
                gson.toJson(
                    RequestToInspectLudiiAgents(
                        contentOfSource = "(game \"Chess\")",
                        selections = listOf(SelectionOfOption("Board Size", "5x5")),
                    ),
                )
            check(agentDiscoveryRequest.contains("\"selections\""))
            check(agentDiscoveryRequest.contains(""""nameOfOption":"Board Size""""))
            check(agentDiscoveryRequest.contains(""""nameOfItem":"5x5""""))

            val inspection =
                gson.toJson(
                    ResponseOfLudiiGameInspection(
                        options =
                            listOf(
                                OptionOfLudiiGameInspection(
                                    indexOfDeclaration = 0,
                                    name = "Board Size",
                                    items =
                                        listOf(
                                            ItemOfLudiiOption(
                                                name = "5x5",
                                                description = "The game is played on a 5x5 board.",
                                            ),
                                        ),
                                ),
                            ),
                        originDefinitions =
                            listOf(
                                OriginDefinitionInLudiiInspection(
                                    kind = KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME,
                                    displayName = "Default game",
                                    indexOfDeclaration = 0,
                                    options =
                                        listOf(
                                            OptionDefinitionOfOriginInLudiiInspection(
                                                nameOfOption = "Board Size",
                                                selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.FIXED,
                                                nameOfBaseItem = "5x5",
                                                namesOfAllowedItems = listOf("5x5"),
                                            ),
                                        ),
                                ),
                                OriginDefinitionInLudiiInspection(
                                    kind = KindOfOriginDefinitionInLudiiInspection.RULESET,
                                    displayName = "Tournament",
                                    indexOfDeclaration = 1,
                                    options =
                                        listOf(
                                            OptionDefinitionOfOriginInLudiiInspection(
                                                nameOfOption = "Board Size",
                                                selectionMode =
                                                    SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION,
                                                nameOfBaseItem = "5x5",
                                                namesOfAllowedItems = listOf("5x5", "7x7"),
                                            ),
                                        ),
                                ),
                            ),
                    ),
                )
            val decodedInspection = gson.fromJson(inspection, ResponseOfLudiiGameInspection::class.java)
            check(
                decodedInspection.options
                    .single()
                    .items
                    .single()
                    .name == "5x5",
            )
            check(decodedInspection.originDefinitions[0].kind == KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME)
            check(
                decodedInspection.originDefinitions[1].options[0].selectionMode ==
                    SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION,
            )

            check(inspection.contains(""""kind":"defaultGame""""))
            check(inspection.contains(""""selectionMode":"fixed""""))
            check(inspection.contains(""""kind":"ruleset""""))
            val inspectionObject = JsonParser.parseString(inspection).asJsonObject
            check(inspectionObject.keySet() == setOf("options", "originDefinitions"))
            val optionObject = inspectionObject.getAsJsonArray("options").single().asJsonObject
            check(optionObject.keySet() == setOf("indexOfDeclaration", "name", "items"))
            val itemObject = optionObject.getAsJsonArray("items").single().asJsonObject
            check(itemObject.keySet() == setOf("name", "description"))
            val originObject = inspectionObject.getAsJsonArray("originDefinitions").first().asJsonObject
            check(originObject.keySet() == setOf("kind", "displayName", "indexOfDeclaration", "options"))
            val definitionObject = originObject.getAsJsonArray("options").single().asJsonObject
            check(
                definitionObject.keySet() ==
                    setOf("nameOfOption", "selectionMode", "nameOfBaseItem", "namesOfAllowedItems"),
            )
            val rulesetDefinitionObject =
                inspectionObject
                    .getAsJsonArray("originDefinitions")[1]
                    .asJsonObject
                    .getAsJsonArray("options")
                    .single()
                    .asJsonObject
            check(
                rulesetDefinitionObject
                    .getAsJsonArray("namesOfAllowedItems")
                    .map { item -> item.asString } == listOf("5x5", "7x7"),
            )

            listOf(
                "options",
                "items",
                "name",
                "description",
                "originDefinitions",
                "displayName",
                "selectionMode",
                "nameOfOption",
                "nameOfBaseItem",
                "namesOfAllowedItems",
            ).forEach { field -> check(inspection.contains("\"$field\"")) }
            val compilation =
                gson.toJson(
                    ResponseOfLudiiGameCompilation(
                        successOfCompilation = false,
                        diagnostics =
                            listOf(
                                GameDiagnostic(
                                    code = "GAME_COMPILATION_FAILED",
                                    message = "Compilation failed",
                                    details = null,
                                ),
                            ),
                    ),
                )
            listOf("successOfCompilation", "diagnostics").forEach { field ->
                check(compilation.contains("\"$field\""))
            }
            val compilationObject = JsonParser.parseString(compilation).asJsonObject
            check(compilationObject.keySet() == setOf("successOfCompilation", "diagnostics"))
        }

        test("LSP4J protocol enums use every explicit string value in both directions") {
            val gson = gsonConfiguredForJsonRpc()
            val originKinds =
                listOf(
                    KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME to "defaultGame",
                    KindOfOriginDefinitionInLudiiInspection.RULESET to "ruleset",
                )
            val selectionModes =
                listOf(
                    SelectionModeOfOriginDefinitionInLudiiInspection.FIXED to "fixed",
                    SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION to "variation",
                )
            val terminationReasons =
                listOf(
                    TerminationReasonOfTrial.GAME_ENDED to "gameEnded",
                    TerminationReasonOfTrial.MAX_TURN_LIMIT_REACHED to "maxTurnLimitReached",
                    TerminationReasonOfTrial.FORCE_CANCELLED to "forceCancelled",
                    TerminationReasonOfTrial.EXECUTION_FAILURE to "executionFailure",
                    TerminationReasonOfTrial.SIMULATION_STOPPED to "simulationStopped",
                    TerminationReasonOfTrial.SIMULATION_CANCELLED to "simulationCancelled",
                    TerminationReasonOfTrial.SIMULATION_FAILED to "simulationFailed",
                )

            originKinds.forEach { (value, wireValue) ->
                check(gson.toJson(value) == "\"$wireValue\"")
                check(gson.fromJson("\"$wireValue\"", KindOfOriginDefinitionInLudiiInspection::class.java) == value)
            }
            selectionModes.forEach { (value, wireValue) ->
                check(gson.toJson(value) == "\"$wireValue\"")
                check(
                    gson.fromJson(
                        "\"$wireValue\"",
                        SelectionModeOfOriginDefinitionInLudiiInspection::class.java,
                    ) == value,
                )
            }
            terminationReasons.forEach { (value, wireValue) ->
                check(gson.toJson(value) == "\"$wireValue\"")
                check(gson.fromJson("\"$wireValue\"", TerminationReasonOfTrial::class.java) == value)
            }

            check(
                runCatching {
                    gson.fromJson("0", KindOfOriginDefinitionInLudiiInspection::class.java)
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson("\"unknown\"", KindOfOriginDefinitionInLudiiInspection::class.java)
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson("1", SelectionModeOfOriginDefinitionInLudiiInspection::class.java)
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson("\"unknown\"", SelectionModeOfOriginDefinitionInLudiiInspection::class.java)
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson("2", TerminationReasonOfTrial::class.java)
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson("\"game_ended\"", TerminationReasonOfTrial::class.java)
                }.isFailure,
            )
        }

        test("agent-discovery requests and responses enforce required and nullable fields") {
            val gson = gsonConfiguredForJsonRpc()
            val agentRequest =
                RequestToInspectLudiiAgents(
                    contentOfSource = "(game \"Chess\")",
                    selections = listOf(SelectionOfOption("Board Size", "5x5")),
                )
            val decodedAgentRequest =
                gson.fromJson(gson.toJson(agentRequest), RequestToInspectLudiiAgents::class.java)
            check(decodedAgentRequest == agentRequest)

            val configurationRequest = RequestToInspectLudiiAgentConfigurations(listOf("Random", "UCT"))
            val decodedConfigurationRequest =
                gson.fromJson(
                    gson.toJson(configurationRequest),
                    RequestToInspectLudiiAgentConfigurations::class.java,
                )
            check(decodedConfigurationRequest == configurationRequest)
            check(
                runCatching {
                    gson.fromJson("{}", RequestToInspectLudiiAgentConfigurations::class.java)
                }.isFailure,
            )

            val gameMetadata =
                LudiiAgentsForGame(
                    version = "1.3.14",
                    javaVersion = "25",
                    nameOfGame = "Chess",
                    countOfPlayers = 2,
                    isAlternating = true,
                    isSimultaneous = false,
                    isStochastic = false,
                    gameRandomnessSeedability = "GUARANTEED",
                    gameRandomnessSeedabilityDetails = "Game random sources are seeded.",
                    registeredAgentNames = listOf("Random", "UCT"),
                    notes = emptyList(),
                )
            val gameJson = JsonParser.parseString(gson.toJson(gameMetadata)).asJsonObject
            val decodedGameMetadata = gson.fromJson(gameJson, LudiiAgentsForGame::class.java)
            check(decodedGameMetadata == gameMetadata)
            val missingNotes = gameJson.deepCopy().apply { remove("notes") }
            check(
                runCatching {
                    gson.fromJson(missingNotes, LudiiAgentsForGame::class.java)
                }.isFailure,
            )

            val agentJson =
                """
                {
                    "registeredName":"Random",
                    "seedability":"GUARANTEED",
                    "seedabilityDetails":"The agent supports deterministic seeding."
                }
                """.trimIndent()
            val decodedAgent = gson.fromJson(agentJson, LudiiRegisteredAgent::class.java)
            check(decodedAgent.registeredName == "Random")
            check(decodedAgent.className == null)
            check(decodedAgent.defaultMaxIterationsPerMove == null)
            check(decodedAgent.error == null)
            check(
                runCatching {
                    gson.fromJson(
                        """{"registeredName":"Random","seedability":"GUARANTEED"}""",
                        LudiiRegisteredAgent::class.java,
                    )
                }.isFailure,
            )
        }

        test("required JSON fields reject omission while real optional fields remain nullable") {
            val gson = gsonConfiguredForJsonRpc()

            check(runCatching { gson.fromJson("{}", RequestToInspectGame::class.java) }.isFailure)
            check(
                runCatching {
                    gson.fromJson(
                        """
                        {"contentOfSource":"(game \"Chess\")","legacyField":true}
                        """.trimIndent(),
                        RequestToInspectGame::class.java,
                    )
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson(
                        """
                        {
                            "contentOfSource":"(game \"Chess\")",
                            "selections":[{"nameOfOption":"Board Size","nameOfItem":"5x5","legacyField":true}]
                        }
                        """.trimIndent(),
                        RequestToCompileGame::class.java,
                    )
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson("{\"options\":[]}", ResponseOfLudiiGameInspection::class.java)
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson(
                        "{\"successOfCompilation\":true}",
                        ResponseOfLudiiGameCompilation::class.java,
                    )
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson(
                        """{"successOfCompilation":true,"diagnostics":null}""",
                        ResponseOfLudiiGameCompilation::class.java,
                    )
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson("{\"contentOfSource\":null}", RequestToInspectGame::class.java)
                }.isFailure,
            )
            check(
                runCatching {
                    gson.fromJson("""{"nameOfOption":"Board Size"}""", SelectionOfOption::class.java)
                }.isFailure,
            )

            val item = gson.fromJson("""{"name":"5x5"}""", ItemOfLudiiOption::class.java)
            check(item.description == null)
            val diagnostic =
                gson.fromJson(
                    """{"code":"GAME_COMPILATION_FAILED","message":"Invalid game"}""",
                    GameDiagnostic::class.java,
                )
            check(diagnostic.details == null)
        }
    })
