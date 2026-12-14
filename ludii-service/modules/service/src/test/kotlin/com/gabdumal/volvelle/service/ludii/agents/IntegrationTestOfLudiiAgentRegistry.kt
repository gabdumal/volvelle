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
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit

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

        test("discovers and inspects Connect Four agents through the existing RPC service methods") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Connect Four.lud")) {
                    "Missing reviewed Ludii fixture: Connect Four.lud"
                }.bufferedReader().use { it.readText() }
            val service =
                ImplementationOfLudiiAgentsService(
                    lister = ListerOfLudiiAgents(LoaderOfLudiiGame()),
                    inspector = InspectorOfLudiiAgents(),
                    executor = Executor { command -> command.run() },
                )
            val selection = listOf(SelectionOfOption("Modelisation", "2D"))
            val discovery =
                service
                    .listLudiiAgentsForGame(RequestToInspectLudiiAgents(source, selection))
                    .get(10, TimeUnit.SECONDS)

            discovery.version shouldBe "1.3.14"
            discovery.nameOfGame shouldBe "Connect Four"
            discovery.countOfPlayers shouldBe 2
            discovery.isAlternating shouldBe true
            discovery.isSimultaneous shouldBe false
            discovery.isStochastic shouldBe false
            discovery.gameRandomnessSeedability shouldBe "GUARANTEED"
            discovery.registeredAgentNames shouldContain "UCT"
            discovery.registeredAgentNames shouldContain "UCT (Uncapped)"
            discovery.registeredAgentNames shouldContain "Random"

            val inspected =
                service
                    .inspectLudiiAgents(
                        RequestToInspectLudiiAgentConfigurations(
                            listOf("UCT", "UCT (Uncapped)", "Random"),
                        ),
                    ).get(10, TimeUnit.SECONDS)
            val uct = inspected.single { it.registeredName == "UCT" }
            val uncappedUct = inspected.single { it.registeredName == "UCT (Uncapped)" }
            val random = inspected.single { it.registeredName == "Random" }

            uct.className shouldBe "search.mcts.MCTS"
            uct.friendlyName shouldBe "UCT"
            uct.defaultMaxSecondsPerMove shouldBe 1.0
            uct.defaultMaxIterationsPerMove shouldBe -1
            uct.defaultMaxSearchDepthPerMove shouldBe -1
            uct.defaultLeniency shouldBe 0.0
            uct.seedability shouldBe "NOT_GUARANTEED"
            uct.seedabilityDetails.contains("ThreadLocalRandom") shouldBe true
            uct.error shouldBe null

            uncappedUct.className shouldBe "search.mcts.MCTS"
            uncappedUct.friendlyName shouldBe "UCT (Uncapped)"
            uncappedUct.error shouldBe null

            random.className shouldBe "utils.RandomAI"
            random.defaultMaxSecondsPerMove shouldBe 1.0
            random.defaultMaxIterationsPerMove shouldBe -1
            random.defaultMaxSearchDepthPerMove shouldBe -1
            random.defaultLeniency shouldBe 0.0
            random.seedability shouldBe "NOT_GUARANTEED"
            random.error shouldBe null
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
