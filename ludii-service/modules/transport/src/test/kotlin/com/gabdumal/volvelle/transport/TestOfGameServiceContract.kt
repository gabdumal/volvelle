package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.dto.CategoryOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.GameDiagnostic
import com.gabdumal.volvelle.transport.games.dto.GameMetadata
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.OptionArgument
import com.gabdumal.volvelle.transport.games.dto.OptionCategory
import com.gabdumal.volvelle.transport.games.dto.OptionChoice
import com.gabdumal.volvelle.transport.games.dto.OriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionModeOfOriginDefinitionInLudiiInspection
import com.google.gson.Gson
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainAll
import org.eclipse.lsp4j.jsonrpc.services.ServiceEndpoints

class TestOfGameServiceContract :
    FunSpec({
        test("LSP4J registers the exact dotted wire method names") {
            ServiceEndpoints.getSupportedMethods(ServiceOfVolvelle::class.java).keys shouldContainAll
                listOf("game.inspect", "game.compile")
        }

        test("sidecar DTOs serialize noun-first camelCase field names") {
            val gson = Gson()
            val inspectRequest = gson.toJson(RequestToInspectGame(contentOfSource = "(game \"Chess\")"))
            check(inspectRequest.contains("\"contentOfSource\""))

            val compileRequest =
                gson.toJson(
                    RequestToCompileGame(
                        contentOfSource = "(game \"Chess\")",
                        settingsOfOptions = emptyList(),
                    ),
                )
            check(compileRequest.contains("\"contentOfSource\""))
            check(compileRequest.contains("\"settingsOfOptions\""))

            val inspection =
                gson.toJson(
                    ResponseOfLudiiGameInspection(
                        metadataOfGame = GameMetadata(countOfPlayers = 2, countOfBoardSites = 33),
                        defaultOptionsInEffect = emptyList(),
                        categoriesOfOptions =
                            listOf(
                                OptionCategory(
                                    indexOfDeclaration = 0,
                                    heading = "Start Rules",
                                    tag = "Start Rules",
                                    tagsOfArguments = listOf("count"),
                                    choices =
                                        listOf(
                                            OptionChoice(
                                                headingsOfMenu = listOf("Start Rules", "13 Geese"),
                                                selection = "Start Rules/13 Geese",
                                                description = null,
                                                priority = 0,
                                                arguments =
                                                    listOf(
                                                        OptionArgument(
                                                            name = "count",
                                                            expression = "13",
                                                        ),
                                                    ),
                                            ),
                                        ),
                                ),
                            ),
                        originDefinitions =
                            listOf(
                                OriginDefinitionInLudiiInspection(
                                    kind = KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME,
                                    displayName = "Default Game",
                                    indexOfDeclaration = 0,
                                    priority = 0,
                                    categories =
                                        listOf(
                                            CategoryOfOriginDefinitionInLudiiInspection(
                                                headingOfOptionCategory = "Start Rules",
                                                selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.FIXED,
                                                selectionOfBase = "Start Rules/13 Geese",
                                                selections = listOf("Start Rules/13 Geese"),
                                            ),
                                        ),
                                ),
                                OriginDefinitionInLudiiInspection(
                                    kind = KindOfOriginDefinitionInLudiiInspection.RULESET,
                                    displayName = "Thirteen Geese",
                                    indexOfDeclaration = 1,
                                    priority = 0,
                                    categories =
                                        listOf(
                                            CategoryOfOriginDefinitionInLudiiInspection(
                                                headingOfOptionCategory = "Start Rules",
                                                selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.FIXED,
                                                selectionOfBase = "Start Rules/13 Geese",
                                                selections = listOf("Start Rules/13 Geese"),
                                            ),
                                        ),
                                ),
                            ),
                    ),
                )
            check(inspection.contains("\"kind\":\"defaultGame\""))
            check(inspection.contains("\"selectionMode\":\"fixed\""))
            check(inspection.contains("\"kind\":\"ruleset\""))

            listOf(
                "metadataOfGame",
                "countOfPlayers",
                "countOfBoardSites",
                "defaultOptionsInEffect",
                "categoriesOfOptions",
                "indexOfDeclaration",
                "tagsOfArguments",
                "headingsOfMenu",
                "arguments",
                "originDefinitions",
                "displayName",
                "selectionMode",
                "selectionOfBase",
                "selections",
            ).forEach { field -> check(inspection.contains("\"$field\"")) }

            val compilation =
                gson.toJson(
                    ResponseOfLudiiGameCompilation(
                        successOfCompilation = true,
                        optionsOfRequest = emptyList(),
                        optionsInEffect = emptyList(),
                        metadataOfGame = null,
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
            listOf("successOfCompilation", "optionsOfRequest", "optionsInEffect", "diagnostics").forEach { field ->
                check(compilation.contains("\"$field\""))
            }
        }
    })
