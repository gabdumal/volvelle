package com.gabdumal.volvelle.service.ludii.inspection

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainExactly

class TestOfMapperOfLudiiRulesets :
    FunSpec({
        val mapper = MapperOfLudiiRulesets()

        test("variation settings replace varying categories and retain fixed settings") {
            mapper.completeRulesetSettings(
                primarySettings =
                    listOf(
                        "Board Size/9x9",
                        "Start Rules/Classic",
                        "Capture Rules/On",
                    ),
                variationSettings = listOf("Board Size/11x11"),
                varyingCategories = setOf("Board Size"),
            ) shouldContainExactly
                listOf(
                    "Start Rules/Classic",
                    "Capture Rules/On",
                    "Board Size/11x11",
                )
        }

        test("multiple variation categories are merged in Ludii's enumerated order") {
            mapper.completeRulesetSettings(
                primarySettings =
                    listOf(
                        "Players/2",
                        "Start Rules/Classic",
                        "Dice/4",
                    ),
                variationSettings = listOf("Players/4", "Dice/6"),
                varyingCategories = setOf("Players", "Dice"),
            ) shouldContainExactly listOf("Start Rules/Classic", "Players/4", "Dice/6")
        }

        test("empty configurations remain empty") {
            mapper.completeRulesetSettings(
                primarySettings = emptyList(),
                variationSettings = emptyList(),
                varyingCategories = emptySet(),
            ) shouldContainExactly emptyList()
        }

        test("last setting for a category wins without duplicating the category") {
            mapper.completeRulesetSettings(
                primarySettings = listOf("Players/2"),
                variationSettings = listOf("Players/3", "Players/4"),
                varyingCategories = setOf("Players"),
            ) shouldContainExactly listOf("Players/4")
        }
    })
