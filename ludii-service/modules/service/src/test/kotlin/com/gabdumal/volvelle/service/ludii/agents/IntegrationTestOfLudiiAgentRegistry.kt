package com.gabdumal.volvelle.service.ludii.agents

import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe

class IntegrationTestOfLudiiAgentRegistry :
    FunSpec({
        test("lists agents through Ludii's game-filtered registry") {
            val source = requireNotNull(javaClass.getResource("/games/Tic-Tac-Toe.lud")).readText()
            val result =
                ListerOfLudiiAgents(LoaderOfLudiiGame()).list(
                    RequestToInspectLudiiAgents(source, emptyList()),
                )
            val names = result.registeredAgentNames

            result.version shouldBe "1.3.14"
            result.nameOfGame shouldBe "Tic-Tac-Toe"
            result.isAlternating shouldBe true
            result.isSimultaneous shouldBe false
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
                    RequestToInspectLudiiAgents(source, selections),
                )

            result.nameOfGame shouldBe "Hex"
            result.registeredAgentNames shouldContain "Random"
        }

        test("filters registered agents for simultaneous games") {
            val source = requireNotNull(javaClass.getResource("/games/Rock-Paper-Scissors.lud")).readText()
            val result =
                ListerOfLudiiAgents(LoaderOfLudiiGame()).list(
                    RequestToInspectLudiiAgents(source, emptyList()),
                )
            val names = result.registeredAgentNames

            result.isSimultaneous shouldBe true
            names shouldContain "Random"
            names shouldContain "Flat MC"
            names shouldNotContain "UCT"
            names shouldNotContain "Alpha-Beta"
        }

        test("inspects only requested agents and caches their configuration") {
            val inspector = InspectorOfLudiiAgents()
            val request = RequestToInspectLudiiAgentConfigurations(listOf("Random", "Random"))
            val firstResult = inspector.inspect(request)
            val cachedResult = inspector.inspect(request)

            firstResult.size shouldBe 1
            firstResult.single().className shouldBe "utils.RandomAI"
            firstResult.single().seedability shouldBe "NOT_GUARANTEED"
            firstResult.single().error shouldBe null
            (firstResult.single() === cachedResult.single()) shouldBe true
        }
    })
