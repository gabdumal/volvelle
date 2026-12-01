package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import other.AI
import other.context.Context
import other.move.Move
import utils.AIRegistry

/** Executes actual Ludii trials through the same executor exposed by the sidecar RPC. */
class IntegrationTestOfLudiiTrialExecutor :
    FunSpec({
        val loader = LoaderOfLudiiGame()
        val executor = ExecutorOfLudiiTrial(loader)

        fun loadSource(nameOfFixture: String): String =
            requireNotNull(javaClass.getResourceAsStream("/games/$nameOfFixture")) {
                "Missing Ludii trial fixture: $nameOfFixture"
            }.bufferedReader().use { it.readText() }

        fun execute(
            nameOfFixture: String,
            maxTurnsPerPlayer: Int? = null,
            executorOfTest: ExecutorOfLudiiTrial = executor,
            configurationOfAgent: ConfigurationOfAgentForTrial =
                ConfigurationOfAgentForTrial(
                    maxSecondsPerMove = 1.0,
                    maxIterationsPerMove = 100,
                    maxSearchDepthPerMove = 10,
                    leniency = null,
                ),
        ) = loader.withMaterializedSource(loadSource(nameOfFixture)) { file ->
            val game = loader.loadDefault(file)
            val countOfPlayers = game.players().count()
            val agentName =
                AIRegistry.generateValidAgentNames(game).firstOrNull { it == "Random" }
                    ?: error("The Random agent is unavailable for $nameOfFixture.")
            val mapping = (1..countOfPlayers).map { player -> MappingOfPlayerToAgent(player, player) }
            executorOfTest.execute(
                RequestToExecuteLudiiTrial(
                    idOfSimulation = "00000000-0000-4000-8000-000000000001",
                    idOfTrial = "00000000-0000-4000-8000-000000000002",
                    numberOfTrial = 1,
                    expectedLudiiVersion = main.Constants.LUDEME_VERSION,
                    expectedJavaVersion = System.getProperty("java.version"),
                    contentOfSource = loadSource(nameOfFixture),
                    settingsOfOptions = emptyList(),
                    seedOfGame = 1234L,
                    seedOfPlayout = 5678L,
                    maxTurnsPerPlayer = maxTurnsPerPlayer,
                    rotateStartingPlayer = false,
                    mappingsOfPlayersToAgentsAtInitialization = mapping,
                    assignments =
                        mapping.map { entry ->
                            AgentForTrial(
                                numberOfPlayer = entry.numberOfPlayer,
                                slotOfAgent = entry.slotOfAgent,
                                registeredAgentName = agentName,
                                configuration = configurationOfAgent,
                                seed = 1000L + entry.slotOfAgent,
                            )
                        },
                ),
            )
        }

        test("executes an alternating deterministic game and preserves its full trial result") {
            val outcome = execute("Tic-Tac-Toe.lud").outcome

            outcome.status shouldBe "completed"
            outcome.result!!.ranking.size shouldBe 2
            outcome.result!!.serializedMoves.isNotEmpty() shouldBe true
            outcome.result!!.mappingsOfPlayersToAgentsAtInitialization shouldBe
                listOf(
                    MappingOfPlayerToAgent(1, 1),
                    MappingOfPlayerToAgent(2, 2),
                )
        }

        test("executes simultaneous decisions") {
            val outcome = execute("Rock-Paper-Scissors.lud").outcome

            outcome.status shouldBe "completed"
            outcome.result!!.ranking.size shouldBe 2
            outcome.result!!.timingsOfAgents.size shouldBe 2
        }

        test("records a maximum-turn stop as truncated without a game ranking") {
            val outcome = execute("Gavalata.lud", maxTurnsPerPlayer = 1).outcome

            outcome.status shouldBe "truncated"
            outcome.result!!.terminationReason shouldBe "maxTurnLimitReached"
            outcome.result!!.ranking.shouldBeEmpty()
            outcome.result!!.numberOfWinningPlayer shouldBe null
        }

        test("normalizes Ludii's uninitialized rank slot for a completed single-player game") {
            val outcome = execute("Minesweeper.lud").outcome

            outcome.status shouldBe "completed"
            outcome.result!!.ranking shouldBe
                listOf(
                    com.gabdumal.volvelle.transport.simulations.dto
                        .RankOfPlayer(1, 1.0),
                )
        }

        test("preserves agent identity when Ludii swaps player-to-agent mapping") {
            val executorThatForcesSwap =
                ExecutorOfLudiiTrial(loader) { _ ->
                    object : AI() {
                        override fun selectAction(
                            game: game.Game,
                            context: Context,
                            maxSeconds: Double,
                            maxIterations: Int,
                            maxDepth: Int,
                        ): Move {
                            val legalMoves = game.moves(context).moves()
                            return legalMoves.firstOrNull(Move::isSwap) ?: legalMoves.first()
                        }
                    }
                }
            val outcome =
                execute(
                    "Broken Line.lud",
                    maxTurnsPerPlayer = 100,
                    executorOfTest = executorThatForcesSwap,
                ).outcome

            outcome.status shouldBe "completed"
            outcome.result!!.serializedMoves.any { it.contains("Swap:") } shouldBe true
            outcome.result!!.mappingsOfPlayersToAgentsAtInitialization shouldBe
                listOf(
                    MappingOfPlayerToAgent(1, 1),
                    MappingOfPlayerToAgent(2, 2),
                )
            outcome.result!!.mappingsOfPlayersToAgentsAtCompletion shouldBe
                listOf(
                    MappingOfPlayerToAgent(1, 2),
                    MappingOfPlayerToAgent(2, 1),
                )
        }

        test("rejects a non-positive per-player turn limit") {
            execute("Tic-Tac-Toe.lud", maxTurnsPerPlayer = 0).outcome.status shouldBe "failed"
        }

        test("rejects non-finite per-agent thinking-time limits") {
            val invalidConfiguration =
                ConfigurationOfAgentForTrial(
                    maxSecondsPerMove = Double.NaN,
                    maxIterationsPerMove = null,
                    maxSearchDepthPerMove = null,
                    leniency = null,
                )

            execute(
                "Tic-Tac-Toe.lud",
                configurationOfAgent = invalidConfiguration,
            ).outcome.status shouldBe "failed"
        }

        test("rejects a worker running a different Ludii version") {
            val request =
                loader.withMaterializedSource(loadSource("Tic-Tac-Toe.lud")) { file ->
                    val game = loader.loadDefault(file)
                    val count = game.players().count()
                    val mapping = (1..count).map { MappingOfPlayerToAgent(it, it) }
                    val agentName = AIRegistry.generateValidAgentNames(game).first { it == "Random" }
                    RequestToExecuteLudiiTrial(
                        idOfSimulation = "00000000-0000-4000-8000-000000000001",
                        idOfTrial = "00000000-0000-4000-8000-000000000002",
                        numberOfTrial = 1,
                        expectedLudiiVersion = "0.0.0",
                        expectedJavaVersion = System.getProperty("java.version"),
                        contentOfSource = loadSource("Tic-Tac-Toe.lud"),
                        settingsOfOptions = emptyList(),
                        seedOfGame = 1234L,
                        seedOfPlayout = 5678L,
                        maxTurnsPerPlayer = null,
                        rotateStartingPlayer = false,
                        mappingsOfPlayersToAgentsAtInitialization = mapping,
                        assignments =
                            mapping.map { entry ->
                                AgentForTrial(
                                    entry.numberOfPlayer,
                                    entry.slotOfAgent,
                                    agentName,
                                    ConfigurationOfAgentForTrial(null, null, null, null),
                                    1000L + entry.slotOfAgent,
                                )
                            },
                    )
                }

            executor.execute(request).outcome.status shouldBe "failed"
        }
    })
