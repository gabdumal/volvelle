package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.service.games.HandlerOfGameInspection
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.SelectionModeOfOriginDefinitionInLudiiInspection
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe

class TestOfLudiiOriginMapper :
    FunSpec({
        fun inspectFixture(name: String) =
            requireNotNull(javaClass.getResourceAsStream("/games/$name")) {
                "Missing Ludii fixture: $name"
            }.bufferedReader().use { source ->
                HandlerOfGameInspection(LoaderOfLudiiGame(), InspectorOfLudiiGame())
                    .inspect(RequestToInspectGame(source.readText()))
            }

        test("every Origin defines exactly one rule for every Option") {
            val inspection = inspectFixture("Gavalata.lud")
            val namesOfOptions = inspection.options.map { it.name }

            inspection.originDefinitions.forEach { origin ->
                origin.options.map { it.nameOfOption } shouldContainExactly namesOfOptions
            }
        }

        test("ruleset variations retain base Items and all allowed Items without expanding a product") {
            val inspection = inspectFixture("Gavalata.lud")
            inspection.originDefinitions.map { it.displayName }.first() shouldBe "Default game"
            val origin = inspection.originDefinitions.first { it.displayName != "Default game" }
            origin.options.map { it.nameOfOption } shouldContainExactly listOf("Players", "Start Rules", "Dice")
            val optionsByName = inspection.options.associateBy { it.name }

            origin.options.map { it.namesOfAllowedItems.size } shouldContainExactly listOf(2, 2, 2)
            origin.options.forEach { optionDefinition ->
                optionDefinition.selectionMode shouldBe
                    SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION
                (optionDefinition.nameOfBaseItem in optionDefinition.namesOfAllowedItems) shouldBe true
                val option = requireNotNull(optionsByName[optionDefinition.nameOfOption])
                optionDefinition.namesOfAllowedItems.all { allowedItem ->
                    option.items.any { item -> item.name == allowedItem }
                } shouldBe true
            }
        }

        test("Items expose only their names and descriptions") {
            val inspection = inspectFixture("Hex.lud")
            val boardSize = inspection.options.single { it.name == "Board Size" }
            val item = boardSize.items.single { it.name == "5x5" }

            item.description shouldBe "The game is played on a 5x5 board."
        }

        test("ruleset display names are not expanded with variation choices") {
            val inspection = inspectFixture("Chisolo.lud")
            inspection.originDefinitions.map { it.displayName }.shouldContainExactly(
                listOf(
                    "Default game",
                    "Natatu (Observed)",
                    "Nambidi (Observed)",
                    "Namudilakunze (Observed)",
                    "One counter (Observed)",
                ),
            )
        }

        test("ruleset definitions retain fixed Options and variable Options") {
            val inspection = inspectFixture("Bajr.lud")
            val ruleset = inspection.originDefinitions.first { it.displayName != "Default game" }
            ruleset.options.map { it.nameOfOption } shouldContainExactly listOf("Board", "Players")
            ruleset.options.first().selectionMode shouldBe
                SelectionModeOfOriginDefinitionInLudiiInspection.FIXED
            ruleset.options.last().selectionMode shouldBe
                SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION
            ruleset.options.first().namesOfAllowedItems shouldBe
                listOf(ruleset.options.first().nameOfBaseItem)
            (ruleset.options.last().nameOfBaseItem in ruleset.options.last().namesOfAllowedItems) shouldBe true
        }

        test("Default game defines a fixed base Item for every Option") {
            val inspection = inspectFixture("Hex.lud")
            val defaultGame = inspection.originDefinitions.single { it.displayName == "Default game" }

            defaultGame.options.map { it.nameOfOption } shouldContainExactly inspection.options.map { it.name }
            defaultGame.options.forEach { definition ->
                definition.selectionMode shouldBe SelectionModeOfOriginDefinitionInLudiiInspection.FIXED
                definition.namesOfAllowedItems shouldBe listOf(definition.nameOfBaseItem)
            }
        }
    })
