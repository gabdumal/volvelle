package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.CompilerOfLudiiGame
import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import io.kotest.assertions.withClue
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe

/**
 * Integration coverage for the option shapes found in the checked-in Ludii fixtures.
 * These tests intentionally use the real Ludii loader: mapper-only tests cannot prove
 * that the selection strings emitted by inspection are accepted by GameLoader.
 */
class IntegrationTestOfLudiiGameOptions :
    FunSpec({
        val expectationsOfFixtures =
            listOf(
                "Adugo.lud" to listOf(2), // Parameterized numeric choice (the original regression).
                "Bajr.lud" to listOf(3, 2), // Multiple categories with several arguments per choice.
                "Chisolo.lud" to listOf(4, 4, 2, 2), // Complex expressions and several categories.
                "Fox and Geese.lud" to listOf(3), // A single category with three choices.
                "Gavalata.lud" to listOf(2, 2, 2), // Three independent option categories.
                "Hex.lud" to listOf(17, 2, 2), // Parameterless/toggle options and a long choice list.
            )

        fun loadSourceOfFixture(nameOfFixture: String): String =
            requireNotNull(javaClass.getResourceAsStream("/games/$nameOfFixture")) {
                "Missing Ludii option integration fixture: $nameOfFixture"
            }.bufferedReader().use { it.readText() }

        fun extractSelectionsOfDefaultOrigin(inspection: ResponseOfLudiiGameInspection): List<String> =
            inspection.originDefinitions
                .single { it.kind == KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME }
                .categories
                .map { it.selectionOfBase }

        test("every inspected choice can be selected and is returned as in effect") {
            val loader = LoaderOfLudiiGame()
            val inspector = InspectorOfLudiiGame()
            val compiler = CompilerOfLudiiGame(loader)
            val handlerOfInspection = HandlerOfGameInspection(loader, inspector)
            val handlerOfCompilation = HandlerOfGameCompilation(loader, compiler)
            val failures = mutableListOf<String>()

            expectationsOfFixtures.forEach { (nameOfFixture, countsOfExpectedChoices) ->
                val source = loadSourceOfFixture(nameOfFixture)
                val inspection = handlerOfInspection.inspect(RequestToInspectGame(source))
                val selectionsOfDefaultOrigin = extractSelectionsOfDefaultOrigin(inspection)

                withClue("fixture=$nameOfFixture") {
                    inspection.categoriesOfOptions.map { it.choices.size } shouldBe countsOfExpectedChoices
                }

                inspection.categoriesOfOptions.forEach { category ->
                    val defaultForCategory =
                        selectionsOfDefaultOrigin.singleOrNull {
                            it.startsWith("${category.heading}/")
                        }

                    withClue("fixture=$nameOfFixture category=${category.heading}") {
                        (category.choices.isNotEmpty()) shouldBe true
                        val defaultSelection =
                            requireNotNull(defaultForCategory) {
                                "No default option was present in the options in effect for ${category.heading} in $nameOfFixture."
                            }
                        val matchingDefault = category.choices.single { it.selection == defaultSelection }
                        matchingDefault.selection shouldBe defaultSelection
                        category.choices
                            .map { it.selection }
                            .distinct()
                            .size shouldBe category.choices.size
                    }

                    category.choices.forEach { choice ->
                        val optionsOfRequest =
                            (
                                selectionsOfDefaultOrigin.filterNot {
                                    it.startsWith("${category.heading}/")
                                } + choice.selection
                            ).sorted()
                        val compilation =
                            handlerOfCompilation.compile(
                                RequestToCompileGame(
                                    contentOfSource = source,
                                    settingsOfOptions = optionsOfRequest,
                                ),
                            )

                        val hasUnexpectedCompilationResult =
                            listOf(
                                !compilation.successOfCompilation,
                                compilation.optionsOfRequest.toSet() != optionsOfRequest.toSet(),
                                compilation.optionsInEffect.toSet() != optionsOfRequest.toSet(),
                                compilation.diagnostics.isNotEmpty(),
                            ).any { it }

                        if (hasUnexpectedCompilationResult) {
                            failures +=
                                "fixture=$nameOfFixture choice=${choice.selection}; " +
                                "optionsOfRequest=${compilation.optionsOfRequest}; " +
                                "optionsInEffect=${compilation.optionsInEffect}; " +
                                "successOfCompilation=${compilation.successOfCompilation}; " +
                                "diagnostics=${compilation.diagnostics}"
                        }
                    }
                }

                // Also verify that independently selected values compose when multiple
                // categories are supplied together, rather than only working in isolation.
                val settingsOfCombinedSelection =
                    inspection.categoriesOfOptions
                        .map { category ->
                            val defaultSetting =
                                selectionsOfDefaultOrigin.singleOrNull {
                                    it.startsWith("${category.heading}/")
                                }
                            category.choices.firstOrNull { it.selection != defaultSetting }?.selection
                                ?: requireNotNull(defaultSetting) {
                                    "No default option was returned for ${category.heading} in $nameOfFixture."
                                }
                        }.sorted()
                val compilationOfCombinedSelection =
                    handlerOfCompilation.compile(
                        RequestToCompileGame(contentOfSource = source, settingsOfOptions = settingsOfCombinedSelection),
                    )

                if (
                    !compilationOfCombinedSelection.successOfCompilation ||
                    compilationOfCombinedSelection.optionsInEffect.toSet() != settingsOfCombinedSelection.toSet() ||
                    compilationOfCombinedSelection.diagnostics.isNotEmpty()
                ) {
                    failures +=
                        "fixture=$nameOfFixture combined settings=$settingsOfCombinedSelection; " +
                        "optionsInEffect=${compilationOfCombinedSelection.optionsInEffect}; " +
                        "successOfCompilation=${compilationOfCombinedSelection.successOfCompilation}; " +
                        "diagnostics=${compilationOfCombinedSelection.diagnostics}"
                }
            }

            withClue("Ludii option-selection failures:\n${failures.joinToString("\n")}") {
                failures.shouldBeEmpty()
            }
        }

        test("Adugo exposes and applies both End Rules choices") {
            val source = loadSourceOfFixture("Adugo.lud")
            val loader = LoaderOfLudiiGame()
            val inspection =
                HandlerOfGameInspection(loader, InspectorOfLudiiGame()).inspect(
                    RequestToInspectGame(source),
                )
            val endRules = inspection.categoriesOfOptions.single { it.heading == "End Rules" }
            val choices = endRules.choices.map { it.selection }

            choices.toSet() shouldBe
                setOf(
                    "End Rules/Capture all the dogs",
                    "End Rules/Capture at least five dogs",
                )
        }

        test("a partial option override leaves unrequested categories at their defaults") {
            val source = loadSourceOfFixture("Hex.lud")
            val loader = LoaderOfLudiiGame()
            val inspection =
                HandlerOfGameInspection(loader, InspectorOfLudiiGame()).inspect(
                    RequestToInspectGame(source),
                )
            val selectionsOfDefaultOrigin = extractSelectionsOfDefaultOrigin(inspection)
            val requested = "End Rules/Misere"
            val expectedOptionsInEffect =
                (selectionsOfDefaultOrigin.filterNot { it.startsWith("End Rules/") } + requested)
                    .sorted()
            val compilation =
                HandlerOfGameCompilation(loader, CompilerOfLudiiGame(loader)).compile(
                    RequestToCompileGame(contentOfSource = source, settingsOfOptions = listOf(requested)),
                )

            compilation.successOfCompilation shouldBe true
            compilation.optionsInEffect.sorted() shouldBe expectedOptionsInEffect
            compilation.diagnostics.shouldBeEmpty()
        }

        test("an empty option list still compiles the default configuration") {
            val source = loadSourceOfFixture("Adugo.lud")
            val loader = LoaderOfLudiiGame()
            val inspection =
                HandlerOfGameInspection(loader, InspectorOfLudiiGame()).inspect(
                    RequestToInspectGame(source),
                )
            val selectionsOfDefaultOrigin = extractSelectionsOfDefaultOrigin(inspection)
            val compilation =
                HandlerOfGameCompilation(loader, CompilerOfLudiiGame(loader)).compile(
                    RequestToCompileGame(contentOfSource = source, settingsOfOptions = emptyList()),
                )

            compilation.successOfCompilation shouldBe true
            compilation.optionsInEffect.toSet() shouldBe selectionsOfDefaultOrigin.toSet()
            compilation.diagnostics.shouldBeEmpty()
        }
    })
