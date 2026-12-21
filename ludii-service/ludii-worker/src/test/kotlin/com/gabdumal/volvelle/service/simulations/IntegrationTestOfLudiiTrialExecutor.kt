package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.inspection.InspectorOfLudiiGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToParticipant
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.ParticipantForTrial
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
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

/** Exercises actual Ludii Trials through the executor composed by the unified runtime. */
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
            maxTurnsPerPlayer: Int? = null,
            executorOfTest: ExecutorOfLudiiTrial = executor,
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
            val registeredAgentStrategyName =
                AIRegistry.generateValidAgentNames(game).firstOrNull { it == "Random" }
                    ?: error("The Random agent is unavailable for $nameOfFixture.")
            executorOfTest.execute(
                RequestToExecuteLudiiTrial(
                    idOfSimulation = "00000000-0000-4000-8000-000000000001",
                    idOfTrial = "00000000-0000-4000-8000-000000000002",
                    numberOfTrial = 1L,
                    expectedLudiiVersion = main.Constants.LUDEME_VERSION,
                    expectedJavaVersion = System.getProperty("java.version"),
                    contentOfSource = loadSource(nameOfFixture),
                    selections = selections,
                    maxTurnsPerPlayer = maxTurnsPerPlayer,
                    participants =
                        (1..countOfPlayers).map { numberOfParticipant ->
                            ParticipantForTrial(
                                numberOfParticipant = numberOfParticipant.toLong(),
                                registeredAgentStrategyName = registeredAgentStrategyName,
                            )
                        },
                ),
            )
        }

        test("propagates cancellation instead of mapping it to a failed Trial") {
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
                    maxTurnsPerPlayer = null,
                    participants = emptyList(),
                )

            shouldThrow<CancellationException> {
                executor.execute(request, checkpoint = { throw cancellation })
            } shouldBe cancellation
        }

        test("executes an alternating deterministic game and preserves its full trial result") {
            val result = completedResult(execute("Tic-Tac-Toe.lud").outcome)

            result.ranking.size shouldBe 2
            result.serializedMoves.isNotEmpty() shouldBe true
            result.timingsOfParticipants.map { it.numberOfParticipant } shouldBe listOf(1L, 2L)
            result.decisionsOfParticipants.isNotEmpty() shouldBe true
            result.timingsOfParticipants.all { it.countOfDecisions > 0L } shouldBe true
            result.turnsOfPlayers.map { it.numberOfPlayer } shouldBe listOf(1L, 2L)
            result.turnsOfPlayers.all { it.countOfTurns > 0L } shouldBe true
            result.mappingsOfPlayersToParticipantsAtInitialization shouldBe
                listOf(
                    MappingOfPlayerToParticipant(1L, 1L),
                    MappingOfPlayerToParticipant(2L, 2L),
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
            result.timingsOfParticipants.size shouldBe 2
        }

        test("records a maximum-turn stop as truncated without a game ranking") {
            val result = truncatedResult(execute("Gavalata.lud", maxTurnsPerPlayer = 1).outcome)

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

        test("preserves Participant identity when Ludii changes the Player-to-Participant mapping") {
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
                        maxTurnsPerPlayer = 100,
                        executorOfTest = executorThatForcesSwap,
                    ).outcome,
                )

            result.serializedMoves.any { it.contains("Swap:") } shouldBe true
            result.mappingsOfPlayersToParticipantsAtInitialization shouldBe
                listOf(
                    MappingOfPlayerToParticipant(1L, 1L),
                    MappingOfPlayerToParticipant(2L, 2L),
                )
            result.mappingsOfPlayersToParticipantsAtCompletion shouldBe
                listOf(
                    MappingOfPlayerToParticipant(1L, 2L),
                    MappingOfPlayerToParticipant(2L, 1L),
                )
            result.decisionsOfParticipants.any {
                it.numberOfParticipant == 1L && it.numberOfPlayer == 2L
            } shouldBe
                true
            result.decisionsOfParticipants.any {
                it.numberOfParticipant == 2L && it.numberOfPlayer == 1L
            } shouldBe
                true
            result.numberOfWinningParticipant shouldBe
                result.numberOfWinningPlayer?.let { winner ->
                    result.mappingsOfPlayersToParticipantsAtCompletion
                        .single { it.numberOfPlayer == winner }
                        .numberOfParticipant
                }
        }

        test("rejects a non-positive per-player turn limit") {
            shouldBeFailed(execute("Tic-Tac-Toe.lud", maxTurnsPerPlayer = 0).outcome)
        }

        test("rejects a worker running a different Ludii version") {
            val request =
                loader.withMaterializedSource(loadSource("Tic-Tac-Toe.lud")) { file ->
                    val game = loader.loadDefault(file)
                    val countOfPlayers = game.players().count()
                    val registeredAgentStrategyName = AIRegistry.generateValidAgentNames(game).first { it == "Random" }
                    RequestToExecuteLudiiTrial(
                        idOfSimulation = "00000000-0000-4000-8000-000000000001",
                        idOfTrial = "00000000-0000-4000-8000-000000000002",
                        numberOfTrial = 1L,
                        expectedLudiiVersion = "0.0.0",
                        expectedJavaVersion = System.getProperty("java.version"),
                        contentOfSource = loadSource("Tic-Tac-Toe.lud"),
                        selections = emptyList(),
                        maxTurnsPerPlayer = null,
                        participants =
                            (1..countOfPlayers).map { numberOfParticipant ->
                                ParticipantForTrial(numberOfParticipant.toLong(), registeredAgentStrategyName)
                            },
                    )
                }

            shouldBeFailed(executor.execute(request).outcome)
        }
    })

private class TrackingAgent(
    private val onInitialize: (Int) -> Unit = {},
    private val onSelectAction: () -> Unit = {},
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
