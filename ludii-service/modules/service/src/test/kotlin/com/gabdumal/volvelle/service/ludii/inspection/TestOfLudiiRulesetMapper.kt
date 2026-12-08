package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.service.games.HandlerOfGameInspection
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.SelectionModeOfOriginDefinitionInLudiiInspection
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe

class TestOfLudiiRulesetMapper :
    FunSpec({
        fun inspectFixture(name: String) =
            requireNotNull(javaClass.getResourceAsStream("/games/$name")) {
                "Missing Ludii fixture: $name"
            }.bufferedReader().use { source ->
                HandlerOfGameInspection(LoaderOfLudiiGame(), InspectorOfLudiiGame())
                    .inspect(RequestToInspectGame(source.readText()))
            }

        test("ruleset variations are captured as allowed choices without expanding a product") {
            val inspection = inspectFixture("Gavalata.lud")
            inspection.originDefinitions.map { it.displayName }.first() shouldBe "Default Game"
            val origin = inspection.originDefinitions.first { it.displayName != "Default Game" }
            origin.categories.map { it.headingOfOptionCategory } shouldContainExactly
                listOf("Players", "Start Rules", "Dice")
            val startRules = inspection.categoriesOfOptions.first { it.heading == "Start Rules" }
            val dice = inspection.categoriesOfOptions.first { it.heading == "Dice" }
            startRules.tag shouldBe "Num"
            dice.tag shouldBe "Num"
            startRules.heading shouldBe "Start Rules"
            dice.heading shouldBe "Dice"
            origin.categories.map { it.selections.size } shouldContainExactly listOf(2, 2, 2)
            origin.categories.forEach { category ->
                category.selectionMode shouldBe
                    SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION
                (category.selectionOfBase in category.selections) shouldBe true
            }
        }

        test("ruleset display names are not expanded with variation choices") {
            val inspection = inspectFixture("Chisolo.lud")
            inspection.originDefinitions.map { it.displayName }.shouldContainExactly(
                listOf(
                    "Default Game",
                    "Natatu (Observed)",
                    "Nambidi (Observed)",
                    "Namudilakunze (Observed)",
                    "One counter (Observed)",
                ),
            )
        }

        test("ruleset definitions retain fixed categories and declare only changed variation categories") {
            val inspection = inspectFixture("Bajr.lud")
            val ruleset = inspection.originDefinitions.first { it.displayName != "Default Game" }
            ruleset.categories.map { it.headingOfOptionCategory } shouldContainExactly listOf("Board", "Players")
            ruleset.categories.first().selectionMode shouldBe
                SelectionModeOfOriginDefinitionInLudiiInspection.FIXED
            ruleset.categories.last().selectionMode shouldBe
                SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION
        }
    })
