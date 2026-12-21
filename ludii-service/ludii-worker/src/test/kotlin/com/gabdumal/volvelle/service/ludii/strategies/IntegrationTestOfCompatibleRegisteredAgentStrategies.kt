package com.gabdumal.volvelle.service.ludii.strategies

import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.ludii.dto.RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe

class IntegrationTestOfCompatibleRegisteredAgentStrategies :
    FunSpec({
        test("discovers strategies through Ludii's game-filtered registry") {
            val contentOfSource = requireNotNull(javaClass.getResource("/games/Tic-Tac-Toe.lud")).readText()
            val result =
                DiscovererOfCompatibleRegisteredAgentStrategiesForLudiiGame(LoaderOfLudiiGame())
                    .discoverCompatibleRegisteredAgentStrategiesForLudiiGame(
                        RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame(contentOfSource, emptyList()),
                    )
            val registeredAgentStrategyNames = result.registeredAgentStrategyNames

            result.versionOfLudii shouldBe "1.3.14"
            result.nameOfLudiiGame shouldBe "Tic-Tac-Toe"
            registeredAgentStrategyNames shouldContain "Random"
            registeredAgentStrategyNames shouldContain "UCT"
            registeredAgentStrategyNames shouldContain "Alpha-Beta"
        }

        test("loads a complete Option–Item selection before discovering compatible strategies") {
            val contentOfSource = requireNotNull(javaClass.getResource("/games/Hex.lud")).readText()
            val loaderOfLudiiGame = LoaderOfLudiiGame()
            val gameOfLudii = loaderOfLudiiGame.withMaterializedSource(contentOfSource, loaderOfLudiiGame::loadDefault)
            val selections =
                InspectorOfLudiiGame()
                    .inspect(gameOfLudii)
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
                DiscovererOfCompatibleRegisteredAgentStrategiesForLudiiGame(loaderOfLudiiGame)
                    .discoverCompatibleRegisteredAgentStrategiesForLudiiGame(
                        RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame(contentOfSource, selections),
                    )

            result.nameOfLudiiGame shouldBe "Hex"
            result.registeredAgentStrategyNames shouldContain "Random"
        }

        test("filters registered strategies for simultaneous games") {
            val contentOfSource = requireNotNull(javaClass.getResource("/games/Rock-Paper-Scissors.lud")).readText()
            val result =
                DiscovererOfCompatibleRegisteredAgentStrategiesForLudiiGame(LoaderOfLudiiGame())
                    .discoverCompatibleRegisteredAgentStrategiesForLudiiGame(
                        RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame(contentOfSource, emptyList()),
                    )

            result.registeredAgentStrategyNames shouldContain "Random"
            result.registeredAgentStrategyNames shouldContain "Flat MC"
        }

        test("discovers compatible Connect Four strategies through the Ludii adapter") {
            val contentOfSource =
                requireNotNull(javaClass.getResourceAsStream("/games/Connect Four.lud")) {
                    "Missing reviewed Ludii fixture: Connect Four.lud"
                }.bufferedReader().use { it.readText() }
            val selections = listOf(SelectionOfOption("Modelisation", "1D"))
            val discovery =
                DiscovererOfCompatibleRegisteredAgentStrategiesForLudiiGame(LoaderOfLudiiGame())
                    .discoverCompatibleRegisteredAgentStrategiesForLudiiGame(
                        RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame(contentOfSource, selections),
                    )

            discovery.versionOfLudii shouldBe "1.3.14"
            discovery.nameOfLudiiGame shouldBe "Connect Four"
            discovery.countOfPlayers shouldBe 2
            discovery.registeredAgentStrategyNames shouldContain "UCT"
            discovery.registeredAgentStrategyNames shouldContain "UCT (Uncapped)"
            discovery.registeredAgentStrategyNames shouldContain "Random"
        }
    })
