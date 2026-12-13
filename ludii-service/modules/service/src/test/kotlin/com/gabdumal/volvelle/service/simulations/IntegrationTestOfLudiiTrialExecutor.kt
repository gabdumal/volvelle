package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.google.gson.JsonObject
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import other.AI
import other.context.Context
import other.move.Move
import utils.AIRegistry
import java.util.concurrent.CancellationException
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/** Executes actual Ludii trials through the same executor exposed by the sidecar RPC. */
class IntegrationTestOfLudiiTrialExecutor :
    FunSpec({
        val loader = LoaderOfLudiiGame()
        val executor = ExecutorOfLudiiTrial(loader)

        fun loadSource(nameOfFixture: String): String =
            requireNotNull(javaClass.getResourceAsStream("/games/$nameOfFixture")) {
                "Missing Ludii trial fixture: $nameOfFixture"
            }.bufferedReader().use { it.readText() }

        fun completedResult(outcome: OutcomeOfLudiiTrialExecution): ResultOfLudiiTrial =
            when (outcome) {
                is OutcomeOfLudiiTrialExecution.Completed -> outcome.result
                else -> error("Expected a completed trial, got $outcome.")
            }

        fun truncatedResult(outcome: OutcomeOfLudiiTrialExecution): ResultOfLudiiTrial =
            when (outcome) {
                is OutcomeOfLudiiTrialExecution.Truncated -> outcome.result
                else -> error("Expected a truncated trial, got $outcome.")
            }

        fun shouldBeFailed(outcome: OutcomeOfLudiiTrialExecution) {
            check(outcome is OutcomeOfLudiiTrialExecution.Failed) {
                "Expected a failed trial, got $outcome."
            }
        }

        fun execute(
            nameOfFixture: String,
            maxTurnsPerPlayer: Long? = null,
            executorOfTest: ExecutorOfLudiiTrial = executor,
            configurationOfAgent: ConfigurationOfAgentForTrial =
                ConfigurationOfAgentForTrial(
                    maxSecondsPerMove = 1.0,
                    maxIterationsPerMove = 100L,
                    maxSearchDepthPerMove = 10L,
                    leniency = null,
                    parameters = JsonObject(),
                ),
        ) = loader.withMaterializedSource(loadSource(nameOfFixture)) { file ->
            val game = loader.loadDefault(file)
            val countOfPlayers = game.players().count()
            val selections =
                InspectorOfLudiiGame()
                    .inspect(game)
                    .originDefinitions
                    .single { it.kind == KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME }
                    .options
                    .map { option -> SelectionOfOption(option.nameOfOption, option.nameOfBaseItem) }
            val agentName =
                AIRegistry.generateValidAgentNames(game).firstOrNull { it == "Random" }
                    ?: error("The Random agent is unavailable for $nameOfFixture.")
            val mapping =
                (1..countOfPlayers).map { player ->
                    MappingOfPlayerToAgent(player.toLong(), player.toLong())
                }
            executorOfTest.execute(
                RequestToExecuteLudiiTrial(
                    idOfSimulation = "00000000-0000-4000-8000-000000000001",
                    idOfTrial = "00000000-0000-4000-8000-000000000002",
                    numberOfTrial = 1L,
                    expectedLudiiVersion = main.Constants.LUDEME_VERSION,
                    expectedJavaVersion = System.getProperty("java.version"),
                    contentOfSource = loadSource(nameOfFixture),
                    selections = selections,
                    seedOfGame = 1234L,
                    seedOfPlayout = 5678L,
                    maxTurnsPerPlayer = maxTurnsPerPlayer,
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

        test("propagates coroutine cancellation instead of mapping it to a failed Trial") {
            val cancellation = CancellationException("The worker is shutting down.")
            val request =
                RequestToExecuteLudiiTrial(
                    idOfSimulation = "simulation-cancelled",
                    idOfTrial = "trial-cancelled",
                    numberOfTrial = 1L,
                    expectedLudiiVersion = main.Constants.LUDEME_VERSION,
                    expectedJavaVersion = System.getProperty("java.version"),
                    contentOfSource = "",
                    selections = emptyList(),
                    seedOfGame = 1L,
                    seedOfPlayout = 2L,
                    maxTurnsPerPlayer = null,
                    mappingsOfPlayersToAgentsAtInitialization = emptyList(),
                    assignments = emptyList(),
                )

            shouldThrow<CancellationException> {
                executor.execute(request, checkpoint = { throw cancellation })
            } shouldBe cancellation
        }

        test("records execution phase durations through the named observer parameter") {
            val recordedDurations = mutableMapOf<PhaseOfLudiiTrialExecution, Long>()
            val executorOfTest =
                ExecutorOfLudiiTrial(
                    loader = loader,
                    observer =
                        ObserverOfLudiiTrialExecution { phase, durationNanoseconds ->
                            recordedDurations[phase] = durationNanoseconds
                        },
                )

            completedResult(execute("Tic-Tac-Toe.lud", executorOfTest = executorOfTest).outcome)

            recordedDurations.keys shouldBe PhaseOfLudiiTrialExecution.values().toSet()
            recordedDurations.values.all { duration -> duration >= 0L } shouldBe true
        }

        test("executes an alternating deterministic game and preserves its full trial result") {
            val result = completedResult(execute("Tic-Tac-Toe.lud").outcome)

            result.ranking.size shouldBe 2
            result.serializedMoves.isNotEmpty() shouldBe true
            result.timingsOfAgents.map { it.slotOfAgent } shouldBe listOf(1L, 2L)
            result.timingsOfAgents.all { it.countOfDecisions > 0L } shouldBe true
            result.turnsOfPlayers.map { it.numberOfPlayer } shouldBe listOf(1L, 2L)
            result.turnsOfPlayers.all { it.countOfTurns > 0L } shouldBe true
            result.mappingsOfPlayersToAgentsAtInitialization shouldBe
                listOf(
                    MappingOfPlayerToAgent(1L, 1L),
                    MappingOfPlayerToAgent(2L, 2L),
                )
        }

        test("closes every agent after a successful trial") {
            val agents = mutableListOf<TrackingAgent>()
            val executorOfTest =
                ExecutorOfLudiiTrial(loader) { _ ->
                    TrackingAgent().also(agents::add)
                }

            completedResult(execute("Tic-Tac-Toe.lud", executorOfTest = executorOfTest).outcome)

            agents.size shouldBe 2
            agents.forEach { agent ->
                agent.countOfInitializations.get() shouldBe 1
                agent.countOfCloses.get() shouldBe 1
                agent.countOfInterruptRequests.get() shouldBe 0
            }
        }

        test("closes initialized agents in reverse assignment order") {
            val agents = mutableListOf<TrackingAgent>()
            val orderOfCleanup = mutableListOf<Int>()
            val executorOfTest =
                ExecutorOfLudiiTrial(loader) { _ ->
                    val slot = agents.size + 1
                    TrackingAgent(onClose = { orderOfCleanup += slot }).also(agents::add)
                }

            completedResult(execute("Tic-Tac-Toe.lud", executorOfTest = executorOfTest).outcome)

            orderOfCleanup shouldBe listOf(2, 1)
        }

        test("closes every initialized agent after a failed trial") {
            val agents = mutableListOf<TrackingAgent>()
            val executorOfTest =
                ExecutorOfLudiiTrial(loader) { _ ->
                    TrackingAgent(
                        onSelectAction = { throw IllegalStateException("The test agent failed.") },
                    ).also(agents::add)
                }

            shouldBeFailed(execute("Tic-Tac-Toe.lud", executorOfTest = executorOfTest).outcome)

            agents.size shouldBe 2
            agents.forEach { agent ->
                agent.countOfInitializations.get() shouldBe 1
                agent.countOfCloses.get() shouldBe 1
            }
        }

        test("closes every agent even when one agent cleanup fails") {
            val agents = mutableListOf<TrackingAgent>()
            val executorOfTest =
                ExecutorOfLudiiTrial(loader) { _ ->
                    val slot = agents.size + 1
                    TrackingAgent(
                        onClose = {
                            if (slot == 2) {
                                throw IllegalStateException("The test agent cleanup failed.")
                            }
                        },
                    ).also(agents::add)
                }

            shouldBeFailed(execute("Tic-Tac-Toe.lud", executorOfTest = executorOfTest).outcome)

            agents.size shouldBe 2
            agents.forEach { agent ->
                agent.countOfInitializations.get() shouldBe 1
                agent.countOfCloses.get() shouldBe 1
            }
        }

        test("closes an agent when applying its configuration fails") {
            val agents = mutableListOf<TrackingAgent>()
            val executorOfTest =
                ExecutorOfLudiiTrial(loader) { _ ->
                    TrackingAgent(
                        onSetLeniency = { throw IllegalStateException("The agent rejected its leniency.") },
                    ).also(agents::add)
                }
            val configurationWithLeniency =
                ConfigurationOfAgentForTrial(
                    maxSecondsPerMove = 1.0,
                    maxIterationsPerMove = 100L,
                    maxSearchDepthPerMove = 10L,
                    leniency = 0.5,
                    parameters = JsonObject(),
                )

            shouldBeFailed(
                execute(
                    "Tic-Tac-Toe.lud",
                    executorOfTest = executorOfTest,
                    configurationOfAgent = configurationWithLeniency,
                ).outcome,
            )

            agents.size shouldBe 1
            agents.forEach { agent ->
                agent.countOfInitializations.get() shouldBe 0
                agent.countOfCloses.get() shouldBe 1
            }
        }

        test("closes agents created before a later agent fails initialization") {
            val agents = mutableListOf<TrackingAgent>()
            val executorOfTest =
                ExecutorOfLudiiTrial(loader) { _ ->
                    TrackingAgent(
                        onInitialize = { playerID ->
                            if (playerID == 2) {
                                throw IllegalStateException("The second agent failed to initialize.")
                            }
                        },
                    ).also(agents::add)
                }

            shouldBeFailed(execute("Tic-Tac-Toe.lud", executorOfTest = executorOfTest).outcome)

            agents.size shouldBe 2
            agents.forEach { agent ->
                agent.countOfInitializations.get() shouldBe 1
                agent.countOfCloses.get() shouldBe 1
            }
        }

        test("keeps agents alive until an in-flight trial returns without interrupting them") {
            val actionStarted = CountDownLatch(1)
            val allowTrialToContinue = CountDownLatch(1)
            val agents = mutableListOf<TrackingAgent>()
            val executorOfTest =
                ExecutorOfLudiiTrial(loader) { _ ->
                    TrackingAgent(
                        onSelectAction = {
                            actionStarted.countDown()
                            check(allowTrialToContinue.await(TIMEOUT_IN_SECONDS, TimeUnit.SECONDS)) {
                                "The test did not release the running Ludii action."
                            }
                        },
                    ).also(agents::add)
                }
            val execution =
                CompletableFuture.supplyAsync {
                    execute("Tic-Tac-Toe.lud", executorOfTest = executorOfTest).outcome
                }

            try {
                check(actionStarted.await(TIMEOUT_IN_SECONDS, TimeUnit.SECONDS)) {
                    "The test agent did not start its Ludii action."
                }
                agents.size shouldBe 2
                agents.forEach { agent ->
                    agent.countOfCloses.get() shouldBe 0
                    agent.countOfInterruptRequests.get() shouldBe 0
                }
            } finally {
                allowTrialToContinue.countDown()
            }

            completedResult(execution.get(TIMEOUT_IN_SECONDS, TimeUnit.SECONDS))
            agents.forEach { agent ->
                agent.countOfCloses.get() shouldBe 1
                agent.countOfInterruptRequests.get() shouldBe 0
            }
        }

        test("executes simultaneous decisions") {
            val result = completedResult(execute("Rock-Paper-Scissors.lud").outcome)

            result.ranking.size shouldBe 2
            result.timingsOfAgents.size shouldBe 2
        }

        test("records a maximum-turn stop as truncated without a game ranking") {
            val result = truncatedResult(execute("Gavalata.lud", maxTurnsPerPlayer = 1L).outcome)

            result.terminationReason shouldBe TerminationReasonOfTrial.MAX_TURN_LIMIT_REACHED
            result.ranking.shouldBeEmpty()
            result.numberOfWinningPlayer shouldBe null
        }

        test("normalizes Ludii's uninitialized rank slot for a completed single-player game") {
            val result = completedResult(execute("Minesweeper.lud").outcome)

            result.ranking shouldBe
                listOf(
                    com.gabdumal.volvelle.transport.simulations.dto
                        .RankOfPlayer(1L, 1.0),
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
            val result =
                completedResult(
                    execute(
                        "Broken Line.lud",
                        maxTurnsPerPlayer = 100L,
                        executorOfTest = executorThatForcesSwap,
                    ).outcome,
                )

            result.serializedMoves.any { it.contains("Swap:") } shouldBe true
            result.mappingsOfPlayersToAgentsAtInitialization shouldBe
                listOf(
                    MappingOfPlayerToAgent(1L, 1L),
                    MappingOfPlayerToAgent(2L, 2L),
                )
            result.mappingsOfPlayersToAgentsAtCompletion shouldBe
                listOf(
                    MappingOfPlayerToAgent(1L, 2L),
                    MappingOfPlayerToAgent(2L, 1L),
                )
        }

        test("rejects a non-positive per-player turn limit") {
            shouldBeFailed(execute("Tic-Tac-Toe.lud", maxTurnsPerPlayer = 0L).outcome)
        }

        test("rejects non-finite per-agent thinking-time limits") {
            val invalidConfiguration =
                ConfigurationOfAgentForTrial(
                    maxSecondsPerMove = Double.NaN,
                    maxIterationsPerMove = null,
                    maxSearchDepthPerMove = null,
                    leniency = null,
                    parameters = JsonObject(),
                )

            shouldBeFailed(
                execute(
                    "Tic-Tac-Toe.lud",
                    configurationOfAgent = invalidConfiguration,
                ).outcome,
            )
        }

        test("rejects per-player turn limits outside Ludii's signed 32-bit range") {
            shouldBeFailed(
                execute(
                    "Tic-Tac-Toe.lud",
                    maxTurnsPerPlayer = Int.MAX_VALUE.toLong() + 1L,
                ).outcome,
            )
        }

        test("rejects per-agent iteration and search-depth limits outside Ludii's signed 32-bit range") {
            val invalidIterationLimit =
                ConfigurationOfAgentForTrial(
                    maxSecondsPerMove = null,
                    maxIterationsPerMove = Int.MAX_VALUE.toLong() + 1L,
                    maxSearchDepthPerMove = null,
                    leniency = null,
                    parameters = JsonObject(),
                )
            val invalidSearchDepthLimit =
                invalidIterationLimit.copy(
                    maxIterationsPerMove = null,
                    maxSearchDepthPerMove = Int.MAX_VALUE.toLong() + 1L,
                )

            shouldBeFailed(
                execute("Tic-Tac-Toe.lud", configurationOfAgent = invalidIterationLimit).outcome,
            )
            shouldBeFailed(
                execute("Tic-Tac-Toe.lud", configurationOfAgent = invalidSearchDepthLimit).outcome,
            )
        }

        test("rejects a worker running a different Ludii version") {
            val request =
                loader.withMaterializedSource(loadSource("Tic-Tac-Toe.lud")) { file ->
                    val game = loader.loadDefault(file)
                    val count = game.players().count()
                    val mapping =
                        (1..count).map { player ->
                            MappingOfPlayerToAgent(player.toLong(), player.toLong())
                        }
                    val agentName = AIRegistry.generateValidAgentNames(game).first { it == "Random" }
                    RequestToExecuteLudiiTrial(
                        idOfSimulation = "00000000-0000-4000-8000-000000000001",
                        idOfTrial = "00000000-0000-4000-8000-000000000002",
                        numberOfTrial = 1L,
                        expectedLudiiVersion = "0.0.0",
                        expectedJavaVersion = System.getProperty("java.version"),
                        contentOfSource = loadSource("Tic-Tac-Toe.lud"),
                        selections = emptyList(),
                        seedOfGame = 1234L,
                        seedOfPlayout = 5678L,
                        maxTurnsPerPlayer = null,
                        mappingsOfPlayersToAgentsAtInitialization = mapping,
                        assignments =
                            mapping.map { entry ->
                                AgentForTrial(
                                    entry.numberOfPlayer,
                                    entry.slotOfAgent,
                                    agentName,
                                    ConfigurationOfAgentForTrial(null, null, null, null, JsonObject()),
                                    1000L + entry.slotOfAgent,
                                )
                            },
                    )
                }

            shouldBeFailed(executor.execute(request).outcome)
        }
    })

private class TrackingAgent(
    private val onInitialize: (Int) -> Unit = {},
    private val onSelectAction: () -> Unit = {},
    private val onSetLeniency: (Double) -> Unit = {},
    private val onClose: () -> Unit = {},
) : AI() {
    val countOfInitializations = AtomicInteger(0)
    val countOfCloses = AtomicInteger(0)
    val countOfInterruptRequests = AtomicInteger(0)

    override fun initAI(
        game: game.Game,
        playerID: Int,
    ) {
        countOfInitializations.incrementAndGet()
        onInitialize(playerID)
    }

    override fun setLeniency(value: Double) {
        onSetLeniency(value)
        super.setLeniency(value)
    }

    override fun selectAction(
        game: game.Game,
        context: Context,
        maxSeconds: Double,
        maxIterations: Int,
        maxDepth: Int,
    ): Move {
        onSelectAction()
        return game.moves(context).moves().first()
    }

    override fun setWantsInterrupt(value: Boolean) {
        if (value) {
            countOfInterruptRequests.incrementAndGet()
        }
        super.setWantsInterrupt(value)
    }

    override fun closeAI() {
        countOfCloses.incrementAndGet()
        onClose()
    }
}

private const val TIMEOUT_IN_SECONDS = 10L
