package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.dto.DtoOfGameCompilation
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameDiagnostic
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameInspection
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameMetadata
import com.gabdumal.volvelle.transport.games.dto.DtoOfOptionArgument
import com.gabdumal.volvelle.transport.games.dto.DtoOfOptionCategory
import com.gabdumal.volvelle.transport.games.dto.DtoOfOptionChoice
import com.gabdumal.volvelle.transport.games.dto.DtoOfRuleset
import com.gabdumal.volvelle.transport.games.dto.DtoOfRulesetConfiguration
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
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
                    DtoOfGameInspection(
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
                                                tag = "13 Geese",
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
                        rulesets =
                            listOf(
                                DtoOfRuleset(
                                    indexOfDeclaration = 0,
                                    heading = "Thirteen Geese",
                                    priority = 0,
                                    settingsOfOptions = listOf("Start Rules/13 Geese"),
                                    allSettingsOfOptions = listOf(listOf("Start Rules/13 Geese")),
                                    variations = emptyMap(),
                                    configurations =
                                        listOf(
                                            DtoOfRulesetConfiguration(
                                                indexOfConfiguration = 0,
                                                rawSettingsOfOptions = listOf("Start Rules/13 Geese"),
                                                completeSettingsOfOptions = listOf("Start Rules/13 Geese"),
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
                "indexOfConfiguration",
                "settingsOfOptions",
                "allSettingsOfOptions",
                "rawSettingsOfOptions",
                "completeSettingsOfOptions",
            ).forEach { field -> check(inspection.contains("\"$field\"")) }
            listOf(
                "gameMetadata",
                "playerCount",
                "boardSiteCount",
                "defaultEffectiveOptions",
                "declarationIndex",
                "argTags",
                "menuHeadings",
                "optionSettings",
                "allOptionSettings",
                "configurationIndex",
                "rawOptionSettings",
                "completeOptionSettings",
            ).forEach { field -> check(!inspection.contains("\"$field\"")) }

            val compilation =
                gson.toJson(
                    DtoOfGameCompilation(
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
