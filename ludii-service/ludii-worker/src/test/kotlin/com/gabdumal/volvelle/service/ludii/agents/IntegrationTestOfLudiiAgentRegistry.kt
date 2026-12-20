package com.gabdumal.volvelle.service.ludii.agents

import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.ludii.dto.RequestToListLudiiAgentsForGame
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe

class IntegrationTestOfLudiiAgentRegistry :
    FunSpec({
        test("lists agents through Ludii's game-filtered registry") {
            val source = requireNotNull(javaClass.getResource("/games/Tic-Tac-Toe.lud")).readText()
            val result =
                ListerOfLudiiAgents(LoaderOfLudiiGame()).list(
                    RequestToListLudiiAgentsForGame(source, emptyList()),
                )
            val names = result.registeredAgentNames

            result.version shouldBe "1.3.14"
            result.nameOfGame shouldBe "Tic-Tac-Toe"
            names shouldContain "Random"
            names shouldContain "UCT"
            names shouldContain "Alpha-Beta"
        }

        test("loads a complete Option–Item selection before discovering compatible agents") {
            val source = requireNotNull(javaClass.getResource("/games/Hex.lud")).readText()
            val loader = LoaderOfLudiiGame()
            val game = loader.withMaterializedSource(source, loader::loadDefault)
            val selections =
                InspectorOfLudiiGame()
                    .inspect(game)
                    .originDefinitions
                    .single { it.kind == KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME }
                    .options
                    .map { option ->
                        SelectionOfOption(
                            nameOfOption = option.nameOfOption,
                            nameOfItem = if (option.nameOfOption == "Board Size") "5x5" else option.nameOfBaseItem,
                        )
                    }
            val result =
                ListerOfLudiiAgents(loader).list(
                    RequestToListLudiiAgentsForGame(source, selections),
                )

            result.nameOfGame shouldBe "Hex"
            result.registeredAgentNames shouldContain "Random"
        }

        test("filters registered agents for simultaneous games") {
            val source = requireNotNull(javaClass.getResource("/games/Rock-Paper-Scissors.lud")).readText()
            val result =
                ListerOfLudiiAgents(LoaderOfLudiiGame()).list(
                    RequestToListLudiiAgentsForGame(source, emptyList()),
                )
            val names = result.registeredAgentNames

            names shouldContain "Random"
            names shouldContain "Flat MC"
        }

        test("discovers compatible Connect Four agents through the Ludii adapter") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Connect Four.lud")) {
                    "Missing reviewed Ludii fixture: Connect Four.lud"
                }.bufferedReader().use { it.readText() }
            val selection = listOf(SelectionOfOption("Modelisation", "1D"))
            val discovery =
                ListerOfLudiiAgents(LoaderOfLudiiGame())
                    .list(RequestToListLudiiAgentsForGame(source, selection))

            discovery.version shouldBe "1.3.14"
            discovery.nameOfGame shouldBe "Connect Four"
            discovery.countOfPlayers shouldBe 2
            discovery.registeredAgentNames shouldContain "UCT"
            discovery.registeredAgentNames shouldContain "UCT (Uncapped)"
            discovery.registeredAgentNames shouldContain "Random"
        }
    })
