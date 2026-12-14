package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import io.kotest.assertions.withClue
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe

/** Integration coverage for the Option and Item shapes found in the checked-in Ludii fixtures. */
class IntegrationTestOfLudiiGameOptions :
    FunSpec({
        val expectationsOfFixtures =
            listOf(
                "Adugo.lud" to listOf(2),
                "Bajr.lud" to listOf(3, 2),
                "Chisolo.lud" to listOf(4, 4, 2, 2),
                "Fox and Geese.lud" to listOf(3),
                "Gavalata.lud" to listOf(2, 2, 2),
                "Hex.lud" to listOf(17, 2, 2),
            )

        fun loadSourceOfFixture(nameOfFixture: String): String =
            requireNotNull(javaClass.getResourceAsStream("/games/$nameOfFixture")) {
                "Missing Ludii option integration fixture: $nameOfFixture"
            }.bufferedReader().use { it.readText() }

        fun selectionsOfDefaultOrigin(inspection: ResponseOfLudiiGameInspection): List<SelectionOfOption> =
            inspection.originDefinitions
                .single { it.kind == KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME }
                .options
                .map { option -> SelectionOfOption(option.nameOfOption, option.nameOfBaseItem) }

        test("every inspected Item can be selected as part of a complete configuration") {
            val loader = LoaderOfLudiiGame()
            val inspector = InspectorOfLudiiGame()
            val compiler = CompilerOfLudiiGame(loader)
            val handlerOfInspection = HandlerOfGameInspection(loader, inspector)
            val handlerOfCompilation = HandlerOfGameCompilation(loader, compiler)
            val failures = mutableListOf<String>()

            expectationsOfFixtures.forEach { (nameOfFixture, countsOfExpectedItems) ->
                val source = loadSourceOfFixture(nameOfFixture)
                val inspection = handlerOfInspection.inspect(RequestToInspectGame(source))
                val selectionsOfDefault = selectionsOfDefaultOrigin(inspection)

                withClue("fixture=$nameOfFixture") {
                    inspection.options.map { it.items.size } shouldBe countsOfExpectedItems
                }

                inspection.options.forEach { option ->
                    withClue("fixture=$nameOfFixture option=${option.name}") {
                        option.items.isNotEmpty() shouldBe true
                        option.items
                            .map { it.name }
                            .distinct()
                            .size shouldBe option.items.size
                        val defaultSelection = selectionsOfDefault.single { it.nameOfOption == option.name }
                        option.items.any { it.name == defaultSelection.nameOfItem } shouldBe true
                    }

                    option.items.forEach { item ->
                        val selections =
                            selectionsOfDefault.map { defaultSelection ->
                                if (defaultSelection.nameOfOption == option.name) {
                                    SelectionOfOption(option.name, item.name)
                                } else {
                                    defaultSelection
                                }
                            }
                        val compilation =
                            handlerOfCompilation.compile(
                                RequestToCompileGame(contentOfSource = source, selections = selections),
                            )

                        if (!compilation.successOfCompilation || compilation.diagnostics.isNotEmpty()) {
                            failures +=
                                "fixture=$nameOfFixture selection=${option.name}=${item.name}; " +
                                "successOfCompilation=${compilation.successOfCompilation}; " +
                                "diagnostics=${compilation.diagnostics}"
                        }
                    }
                }

                val selectionsOfCombinedConfiguration =
                    inspection.options.map { option ->
                        val defaultSelection = selectionsOfDefault.single { it.nameOfOption == option.name }
                        val differentItem = option.items.firstOrNull { it.name != defaultSelection.nameOfItem }
                        SelectionOfOption(option.name, differentItem?.name ?: defaultSelection.nameOfItem)
                    }
                val compilationOfCombinedConfiguration =
                    handlerOfCompilation.compile(
                        RequestToCompileGame(
                            contentOfSource = source,
                            selections = selectionsOfCombinedConfiguration,
                        ),
                    )

                if (
                    !compilationOfCombinedConfiguration.successOfCompilation ||
                    compilationOfCombinedConfiguration.diagnostics.isNotEmpty()
                ) {
                    failures +=
                        "fixture=$nameOfFixture combined selections=$selectionsOfCombinedConfiguration; " +
                        "successOfCompilation=${compilationOfCombinedConfiguration.successOfCompilation}; " +
                        "diagnostics=${compilationOfCombinedConfiguration.diagnostics}"
                }
            }

            withClue("Ludii Option–Item selection failures:\n${failures.joinToString("\n")}") {
                failures.shouldBeEmpty()
            }
        }

        test("reuses Option metadata but compiles a fresh Game for every preparation") {
            val source = loadSourceOfFixture("Hex.lud")
            val loader = LoaderOfLudiiGame()
            val inspection =
                HandlerOfGameInspection(loader, InspectorOfLudiiGame()).inspect(RequestToInspectGame(source))
            val selections = selectionsOfDefaultOrigin(inspection)

            val first = loader.withMaterializedSource(source) { file -> loader.prepareConfigured(file, selections) }
            val second = loader.withMaterializedSource(source) { file -> loader.prepareConfigured(file, selections) }

            first.wasSourceMetadataCacheHit shouldBe false
            second.wasSourceMetadataCacheHit shouldBe true
            (first.game === second.game) shouldBe false
            first.game.name() shouldBe second.game.name()
        }

        test("Adugo exposes both End Rules Items by name") {
            val source = loadSourceOfFixture("Adugo.lud")
            val inspection =
                HandlerOfGameInspection(LoaderOfLudiiGame(), InspectorOfLudiiGame())
                    .inspect(RequestToInspectGame(source))
            val endRules = inspection.options.single { it.name == "End Rules" }

            endRules.items.map { it.name }.toSet() shouldBe
                setOf(
                    "Capture all the dogs",
                    "Capture at least five dogs",
                )
        }

        test("a configuration must select exactly one Item for every Option") {
            val source = loadSourceOfFixture("Hex.lud")
            val loader = LoaderOfLudiiGame()
            val handlerOfInspection = HandlerOfGameInspection(loader, InspectorOfLudiiGame())
            val inspection = handlerOfInspection.inspect(RequestToInspectGame(source))
            val completeSelections = selectionsOfDefaultOrigin(inspection)
            val compilation =
                HandlerOfGameCompilation(loader, CompilerOfLudiiGame(loader)).compile(
                    RequestToCompileGame(
                        contentOfSource = source,
                        selections = completeSelections.dropLast(1),
                    ),
                )

            compilation.successOfCompilation shouldBe false
            compilation.diagnostics.isNotEmpty() shouldBe true
        }

        test("an empty selection set compiles a game that declares no Options") {
            val source = loadSourceOfFixture("Tic-Tac-Toe.lud")
            val loader = LoaderOfLudiiGame()
            val handlerOfInspection = HandlerOfGameInspection(loader, InspectorOfLudiiGame())
            val inspection = handlerOfInspection.inspect(RequestToInspectGame(source))
            val compilation =
                HandlerOfGameCompilation(loader, CompilerOfLudiiGame(loader)).compile(
                    RequestToCompileGame(contentOfSource = source, selections = emptyList()),
                )

            inspection.options.shouldBeEmpty()
            compilation.successOfCompilation shouldBe true
            compilation.diagnostics.shouldBeEmpty()
        }
    })
