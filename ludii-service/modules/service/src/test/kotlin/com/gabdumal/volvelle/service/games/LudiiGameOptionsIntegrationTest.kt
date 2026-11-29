package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.service.ludii.compilation.LudiiGameCompiler
import com.gabdumal.volvelle.service.ludii.inspection.LudiiGameInspector
import com.gabdumal.volvelle.service.ludii.loading.LudiiGameLoader
import com.gabdumal.volvelle.transport.games.dto.CompileGameRequest
import com.gabdumal.volvelle.transport.games.dto.InspectGameRequest
import io.kotest.assertions.withClue
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe

/**
 * Integration coverage for the option shapes found in the checked-in Ludii fixtures.
 * These tests intentionally use the real Ludii loader: mapper-only tests cannot prove
 * that the selection strings emitted by inspection are accepted by GameLoader.
 */
class LudiiGameOptionsIntegrationTest :
    FunSpec({
        val fixtureExpectations =
            listOf(
                "Adugo.lud" to listOf(2), // Parameterized numeric choice (the original regression).
                "Bajr.lud" to listOf(3, 2), // Multiple categories with several arguments per choice.
                "Chisolo.lud" to listOf(4, 4, 2, 2), // Complex expressions and several categories.
                "Fox and Geese.lud" to listOf(3), // A single category with three choices.
                "Gavalata.lud" to listOf(2, 2, 2), // Three independent option categories.
                "Hex.lud" to listOf(17, 2, 2), // Parameterless/toggle options and a long choice list.
            )

        fun fixtureSource(fixtureName: String): String =
            requireNotNull(javaClass.getResourceAsStream("/games/$fixtureName")) {
                "Missing Ludii option integration fixture: $fixtureName"
            }.bufferedReader().use { it.readText() }

        test("every inspected choice can be selected and is returned as effective") {
            val loader = LudiiGameLoader()
            val inspector = LudiiGameInspector()
            val compiler = LudiiGameCompiler(loader)
            val inspectionHandler = GameInspectionHandler(loader, inspector)
            val compilationHandler = GameCompilationHandler(loader, compiler)
            val failures = mutableListOf<String>()

            fixtureExpectations.forEach { (fixtureName, expectedChoiceCounts) ->
                val source = fixtureSource(fixtureName)
                val inspection = inspectionHandler.inspect(InspectGameRequest(source))

                withClue("fixture=$fixtureName") {
                    inspection.optionCategories.map { it.choices.size } shouldBe expectedChoiceCounts
                }

                inspection.optionCategories.forEach { category ->
                    val defaultForCategory =
                        inspection.defaultEffectiveOptions.singleOrNull {
                            it.startsWith("${category.heading}/")
                        }

                    withClue("fixture=$fixtureName category=${category.heading}") {
                        (category.choices.isNotEmpty()) shouldBe true
                        val defaultSelection =
                            requireNotNull(defaultForCategory) {
                                "No effective default option was returned for ${category.heading} in $fixtureName."
                            }
                        val matchingDefault = category.choices.single { it.selection == defaultSelection }
                        matchingDefault.selection shouldBe defaultSelection
                        category.choices.map { it.selection }.distinct().size shouldBe category.choices.size
                    }

                    category.choices.forEach { choice ->
                        val requestedOptions =
                            (inspection.defaultEffectiveOptions.filterNot {
                                it.startsWith("${category.heading}/")
                            } + choice.selection).sorted()
                        val compilation =
                            compilationHandler.compile(
                                CompileGameRequest(
                                    sourceContent = source,
                                    optionSettings = requestedOptions,
                                ),
                            )

                        if (
                            !compilation.successful ||
                            compilation.requestedOptions.toSet() != requestedOptions.toSet() ||
                            compilation.effectiveOptions.toSet() != requestedOptions.toSet() ||
                            compilation.diagnostics.isNotEmpty()
                        ) {
                            failures +=
                                "fixture=$fixtureName choice=${choice.selection}; " +
                                "requested=${compilation.requestedOptions}; " +
                                "effective=${compilation.effectiveOptions}; " +
                                "successful=${compilation.successful}; " +
                                "diagnostics=${compilation.diagnostics}"
                        }
                    }
                }

                // Also verify that independently selected values compose when multiple
                // categories are supplied together, rather than only working in isolation.
                val combinedSettings =
                    inspection.optionCategories.map { category ->
                        val defaultSetting =
                            inspection.defaultEffectiveOptions.singleOrNull {
                                it.startsWith("${category.heading}/")
                            }
                        category.choices.firstOrNull { it.selection != defaultSetting }?.selection
                            ?: requireNotNull(defaultSetting) {
                                "No default option was returned for ${category.heading} in $fixtureName."
                            }
                    }.sorted()
                val combinedCompilation =
                    compilationHandler.compile(
                        CompileGameRequest(sourceContent = source, optionSettings = combinedSettings),
                    )

                if (
                    !combinedCompilation.successful ||
                    combinedCompilation.effectiveOptions.toSet() != combinedSettings.toSet() ||
                    combinedCompilation.diagnostics.isNotEmpty()
                ) {
                    failures +=
                        "fixture=$fixtureName combined settings=$combinedSettings; " +
                        "effective=${combinedCompilation.effectiveOptions}; " +
                        "successful=${combinedCompilation.successful}; " +
                        "diagnostics=${combinedCompilation.diagnostics}"
                }
            }

            withClue("Ludii option-selection failures:\n${failures.joinToString("\n")}") {
                failures.shouldBeEmpty()
            }
        }

        test("Adugo exposes and applies both End Rules choices") {
            val source = fixtureSource("Adugo.lud")
            val loader = LudiiGameLoader()
            val inspection =
                GameInspectionHandler(loader, LudiiGameInspector()).inspect(InspectGameRequest(source))
            val endRules = inspection.optionCategories.single { it.heading == "End Rules" }
            val choices = endRules.choices.map { it.selection }

            choices.toSet() shouldBe
                setOf(
                    "End Rules/Capture all the dogs",
                    "End Rules/Capture at least five dogs",
                )

        }


        test("a partial option override leaves unrequested categories at their defaults") {
            val source = fixtureSource("Hex.lud")
            val loader = LudiiGameLoader()
            val inspection =
                GameInspectionHandler(loader, LudiiGameInspector()).inspect(InspectGameRequest(source))
            val requested = "End Rules/Misere"
            val expectedEffective =
                (inspection.defaultEffectiveOptions.filterNot { it.startsWith("End Rules/") } + requested).sorted()
            val compilation =
                GameCompilationHandler(loader, LudiiGameCompiler(loader)).compile(
                    CompileGameRequest(sourceContent = source, optionSettings = listOf(requested)),
                )

            compilation.successful shouldBe true
            compilation.effectiveOptions.sorted() shouldBe expectedEffective
            compilation.diagnostics.shouldBeEmpty()
        }

        test("an empty option list still compiles the default configuration") {
            val source = fixtureSource("Adugo.lud")
            val loader = LudiiGameLoader()
            val inspection =
                GameInspectionHandler(loader, LudiiGameInspector()).inspect(InspectGameRequest(source))
            val compilation =
                GameCompilationHandler(loader, LudiiGameCompiler(loader)).compile(
                    CompileGameRequest(sourceContent = source, optionSettings = emptyList()),
                )

            compilation.successful shouldBe true
            compilation.effectiveOptions.toSet() shouldBe inspection.defaultEffectiveOptions.toSet()
            compilation.diagnostics.shouldBeEmpty()
        }
    })
