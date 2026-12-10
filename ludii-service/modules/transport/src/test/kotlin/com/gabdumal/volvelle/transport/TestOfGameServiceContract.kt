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

        test("sidecar DTOs expose structured Option–Item selections and Origin definitions") {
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
            check(compileRequest.contains("\"nameOfOption\":\"Board Size\""))
            check(compileRequest.contains("\"nameOfItem\":\"5x5\""))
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
            check(agentDiscoveryRequest.contains("\"nameOfOption\":\"Board Size\""))
            check(agentDiscoveryRequest.contains("\"nameOfItem\":\"5x5\""))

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

            check(inspection.contains("\"kind\":\"defaultGame\""))
            check(inspection.contains("\"selectionMode\":\"fixed\""))
            check(inspection.contains("\"kind\":\"ruleset\""))
            check(inspection.contains("\"namesOfAllowedItems\":[\"5x5\",\"7x7\"]"))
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

        test("LSP4J protocol enums use explicit string values instead of ordinal values") {
            val gson = gsonConfiguredForJsonRpc()

            check(gson.toJson(KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME) == "\"defaultGame\"")
            check(gson.toJson(KindOfOriginDefinitionInLudiiInspection.RULESET) == "\"ruleset\"")
            check(gson.toJson(SelectionModeOfOriginDefinitionInLudiiInspection.FIXED) == "\"fixed\"")
            check(gson.toJson(SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION) == "\"variation\"")
            check(gson.toJson(TerminationReasonOfTrial.GAME_ENDED) == "\"gameEnded\"")

            check(
                gson.fromJson("\"defaultGame\"", KindOfOriginDefinitionInLudiiInspection::class.java) ==
                    KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME,
            )
            check(
                gson.fromJson("\"variation\"", SelectionModeOfOriginDefinitionInLudiiInspection::class.java) ==
                    SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION,
            )
            check(
                runCatching {
                    gson.fromJson("0", KindOfOriginDefinitionInLudiiInspection::class.java)
                }.isFailure,
            )
        }
    })
