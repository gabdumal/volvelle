package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.dto.CategoryOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameDiagnostic
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameMetadata
import com.gabdumal.volvelle.transport.games.dto.DtoOfOptionArgument
import com.gabdumal.volvelle.transport.games.dto.DtoOfOptionCategory
import com.gabdumal.volvelle.transport.games.dto.DtoOfOptionChoice
import com.gabdumal.volvelle.transport.games.dto.OriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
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
            check(!inspectRequest.contains("sourceContent"))

            val compileRequest =
                gson.toJson(
                    RequestToCompileGame(
                        contentOfSource = "(game \"Chess\")",
                        settingsOfOptions = emptyList(),
                    ),
                )
            check(compileRequest.contains("\"contentOfSource\""))
            check(compileRequest.contains("\"settingsOfOptions\""))
            check(!compileRequest.contains("sourceContent"))
            check(!compileRequest.contains("optionSettings"))

            val inspection =
                gson.toJson(
                    ResponseOfLudiiGameInspection(
                        metadataOfGame = DtoOfGameMetadata(countOfPlayers = 2, countOfBoardSites = 33),
                        defaultOptionsInEffect = emptyList(),
                        categoriesOfOptions =
                            listOf(
                                DtoOfOptionCategory(
                                    indexOfDeclaration = 0,
                                    heading = "Start Rules",
                                    tag = "Start Rules",
                                    tagsOfArguments = listOf("count"),
                                    choices =
                                        listOf(
                                            DtoOfOptionChoice(
                                                headingsOfMenu = listOf("Start Rules", "13 Geese"),
                                                selection = "Start Rules/13 Geese",
                                                description = null,
                                                priority = 0,
                                                arguments =
                                                    listOf(
                                                        DtoOfOptionArgument(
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
                                    kind = "defaultGame",
                                    displayName = "Default Game",
                                    indexOfDeclaration = 0,
                                    priority = 0,
                                    categories =
                                        listOf(
                                            CategoryOfOriginDefinitionInLudiiInspection(
                                                headingOfOptionCategory = "Start Rules",
                                                selectionMode = "fixed",
                                                selectionOfBase = "Start Rules/13 Geese",
                                                selections = listOf("Start Rules/13 Geese"),
                                            ),
                                        ),
                                ),
                                OriginDefinitionInLudiiInspection(
                                    kind = "ruleset",
                                    displayName = "Thirteen Geese",
                                    indexOfDeclaration = 1,
                                    priority = 0,
                                    categories =
                                        listOf(
                                            CategoryOfOriginDefinitionInLudiiInspection(
                                                headingOfOptionCategory = "Start Rules",
                                                selectionMode = "fixed",
                                                selectionOfBase = "Start Rules/13 Geese",
                                                selections = listOf("Start Rules/13 Geese"),
                                            ),
                                        ),
                                ),
                            ),
                    ),
                )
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
            listOf(
                "gameMetadata",
                "playerCount",
                "boardSiteCount",
                "defaultEffectiveOptions",
                "declarationIndex",
                "argTags",
                "menuHeadings",
                "rulesets",
                "allOptionSettings",
                "configurationIndex",
                "rawOptionSettings",
                "completeOptionSettings",
            ).forEach { field -> check(!inspection.contains("\"$field\"")) }

            val compilation =
                gson.toJson(
                    ResponseOfLudiiGameCompilation(
                        successOfCompilation = true,
                        optionsOfRequest = emptyList(),
                        optionsInEffect = emptyList(),
                        metadataOfGame = null,
                        diagnostics =
                            listOf(
                                DtoOfGameDiagnostic(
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
            listOf("successful", "isSuccessful", "requestedOptions", "effectiveOptions").forEach { field ->
                check(!compilation.contains("\"$field\""))
            }
        }
    })
