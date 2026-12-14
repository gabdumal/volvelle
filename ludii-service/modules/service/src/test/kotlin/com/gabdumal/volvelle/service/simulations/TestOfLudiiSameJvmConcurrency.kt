package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import org.apache.commons.rng.core.source64.SplitMix64
import other.AI
import other.context.Context
import other.move.Move
import java.util.Collections
import java.util.IdentityHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Proves actual overlap through the real Ludii executor, not only through a fake suspend block. */
class TestOfLudiiSameJvmConcurrency :
    FunSpec({
        test("overlaps two allowlisted Trials in one JVM with independent Ludii state and game seeds") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Tic-Tac-Toe.lud")) {
                    "Missing Ludii trial fixture: Tic-Tac-Toe.lud"
                }.bufferedReader().use { it.readText() }
            val firstGameEntries = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
            val observations = ConcurrentLinkedQueue<ObservationOfConcurrentTrial>()
            val agents = ConcurrentLinkedQueue<BlockingAgent>()
            val executionThreads = ConcurrentLinkedQueue<Thread>()
            val lock = Any()
            val bothTrialsEnteredAgentExecution = CountDownLatch(2)
            val releaseTrials = CountDownLatch(1)

            val executor =
                ExecutorOfLudiiTrial(
                    loader = LoaderOfLudiiGame(),
                    allowExperimentalConcurrentWorkloads = true,
                    resolveAgent = {
                        BlockingAgent { game, context ->
                            executionThreads += Thread.currentThread()
                            val isFirstActionForGame =
                                synchronized(lock) {
                                    firstGameEntries.add(game)
                                }
                            if (isFirstActionForGame) {
                                observations +=
                                    ObservationOfConcurrentTrial(
                                        game = game,
                                        context = context,
                                        trial = context.trial(),
                                        rng = context.rng(),
                                        firstValueFromSeededGameRng = context.rng().next(),
                                    )
                                bothTrialsEnteredAgentExecution.countDown()
                                check(releaseTrials.await(10, TimeUnit.SECONDS)) {
                                    "Both same-JVM Trials did not reach the concurrency barrier."
                                }
                            }
                        }.also(agents::add)
                    },
                )
            val service = ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)

            val firstResponse = service.executeLudiiTrial(request(source, "trial-one", 41L))
            val secondResponse = service.executeLudiiTrial(request(source, "trial-two", 42L))

            try {
                check(bothTrialsEnteredAgentExecution.await(10, TimeUnit.SECONDS)) {
                    "Two independent Ludii Trials did not execute at the same time in one JVM."
                }
                service.snapshot().activeSlotCount shouldBe 2
                service.snapshot().capacity shouldBe 2
                service.executeLudiiTrial(request(source, "trial-three", 43L)).isCompletedExceptionally shouldBe true

                releaseTrials.countDown()
                firstResponse.get(30, TimeUnit.SECONDS).outcome.let { outcome ->
                    (outcome is OutcomeOfLudiiTrialExecution.Completed) shouldBe true
                }
                secondResponse.get(30, TimeUnit.SECONDS).outcome.let { outcome ->
                    (outcome is OutcomeOfLudiiTrialExecution.Completed) shouldBe true
                }

                val observedTrials = observations.toList()
                observedTrials.size shouldBe 2
                (observedTrials[0].game !== observedTrials[1].game) shouldBe true
                (observedTrials[0].context !== observedTrials[1].context) shouldBe true
                (observedTrials[0].trial !== observedTrials[1].trial) shouldBe true
                (observedTrials[0].rng !== observedTrials[1].rng) shouldBe true
                observedTrials.map(ObservationOfConcurrentTrial::firstValueFromSeededGameRng).toSet() shouldBe
                    setOf(SplitMix64(41L).next(), SplitMix64(42L).next())

                // Each of the two player assignments in each Trial receives a fresh delegate AI.
                val distinctAgents = Collections.newSetFromMap(IdentityHashMap<BlockingAgent, Boolean>())
                distinctAgents.addAll(agents)
                distinctAgents.size shouldBe 4

                // Requests outside the allowlist remain valid but run exclusively in this JVM.
                val fallbackResponse =
                    service.executeLudiiTrial(request(source + "\n", "exclusive-fallback", 44L))
                val isFallbackCompleted =
                    fallbackResponse.get(30, TimeUnit.SECONDS).outcome is OutcomeOfLudiiTrialExecution.Completed
                isFallbackCompleted shouldBe true
            } finally {
                releaseTrials.countDown()
                service.shutdown()
            }

            val executionThreadsUsed = executionThreads.toSet()
            executionThreadsUsed.size shouldBe 2
            executionThreadsUsed.all { thread -> thread.name.startsWith("ludii-trial-") } shouldBe true
            executionThreadsUsed.forEach { thread -> thread.join(WORKER_SHUTDOWN_TIMEOUT_MILLISECONDS) }
            executionThreadsUsed.none { thread -> thread.isAlive } shouldBe true
        }

        test("admits only one Connect Four UCT Trial at a time on the shared runtime") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Connect Four.lud")) {
                    "Missing reviewed Ludii fixture: Connect Four.lud"
                }.bufferedReader().use { it.readText() }
            val firstTrialEnteredAgent = CountDownLatch(1)
            val releaseFirstTrial = CountDownLatch(1)
            val executor =
                ExecutorOfLudiiTrial(
                    loader = LoaderOfLudiiGame(),
                    allowExperimentalConcurrentWorkloads = true,
                    resolveAgent = {
                        BlockingAgent { _, _ ->
                            firstTrialEnteredAgent.countDown()
                            check(releaseFirstTrial.await(10, TimeUnit.SECONDS)) {
                                "The exclusive Connect Four Trial was not released."
                            }
                        }
                    },
                )
            val service = ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)
            val baseRequest = request(source, "connect-four-exclusive-first", 48L)
            val template =
                baseRequest.copy(
                    selections = listOf(SelectionOfOption("Modelisation", "2D")),
                    maxTurnsPerPlayer = 21,
                    assignments =
                        baseRequest.assignments.map { assignment ->
                            assignment.copy(registeredAgentName = "UCT")
                        },
                )

            val firstResponse = service.executeLudiiTrial(template)
            try {
                check(firstTrialEnteredAgent.await(10, TimeUnit.SECONDS)) {
                    "The first Connect Four Trial did not enter agent execution."
                }
                service.snapshot().activeSlotCount shouldBe 1

                val secondResponse =
                    service.executeLudiiTrial(
                        template.copy(
                            idOfTrial = "connect-four-exclusive-second",
                            idOfSimulation = "connect-four-exclusive-second",
                        ),
                    )
                secondResponse.isCompletedExceptionally shouldBe true
                service.snapshot().activeSlotCount shouldBe 1

                releaseFirstTrial.countDown()
                val firstOutcome = firstResponse.get(30, TimeUnit.SECONDS).outcome
                (
                    firstOutcome is OutcomeOfLudiiTrialExecution.Completed ||
                        firstOutcome is OutcomeOfLudiiTrialExecution.Truncated
                ) shouldBe true
            } finally {
                releaseFirstTrial.countDown()
                service.shutdown()
            }
        }

        test("keeps Connect Four UCT outside the same-JVM concurrent workload allowlist") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Connect Four.lud")) {
                    "Missing reviewed Ludii fixture: Connect Four.lud"
                }.bufferedReader().use { it.readText() }
            val executor =
                ExecutorOfLudiiTrial(
                    LoaderOfLudiiGame(),
                    allowExperimentalConcurrentWorkloads = true,
                )
            val randomRequest = request(source, "connect-four-uct", 47L)
            val uctAssignments =
                randomRequest.assignments.map { assignment ->
                    assignment.copy(registeredAgentName = "UCT")
                }
            val configuredUctRequest =
                randomRequest.copy(
                    selections = listOf(SelectionOfOption("Modelisation", "2D")),
                    maxTurnsPerPlayer = 21,
                    assignments = uctAssignments,
                )
            val unconfiguredUctRequest =
                randomRequest.copy(
                    maxTurnsPerPlayer = 21,
                    assignments = uctAssignments,
                )

            executor.isEligibleForSameJvmConcurrency(configuredUctRequest) shouldBe false
            executor.isEligibleForSameJvmConcurrency(unconfiguredUctRequest) shouldBe false
        }

        test("requires the workload allowlist before composing a two-slot service") {
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame())

            shouldThrow<IllegalArgumentException> {
                ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)
            }
        }

        test("routes modified source through ordinary exclusive execution") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Tic-Tac-Toe.lud")) {
                    "Missing Ludii trial fixture: Tic-Tac-Toe.lud"
                }.bufferedReader().use { it.readText() }
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame(), allowExperimentalConcurrentWorkloads = true)

            val modifiedSourceRequest = request(source + "\n", "modified-source", 43L)

            executor.isEligibleForSameJvmConcurrency(modifiedSourceRequest) shouldBe false
            (executor.execute(modifiedSourceRequest).outcome is OutcomeOfLudiiTrialExecution.Completed) shouldBe true
        }

        test("keeps search agents outside the same-JVM sharing allowlist") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Tic-Tac-Toe.lud")) {
                    "Missing Ludii trial fixture: Tic-Tac-Toe.lud"
                }.bufferedReader().use { it.readText() }
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame(), allowExperimentalConcurrentWorkloads = true)

            val randomRequest = request(source, "uct-trial", 43L)
            val uctRequest =
                randomRequest.copy(
                    assignments =
                        randomRequest.assignments.map { assignment ->
                            assignment.copy(registeredAgentName = "UCT")
                        },
                )

            executor.isEligibleForSameJvmConcurrency(uctRequest) shouldBe false
        }
    })

private data class ObservationOfConcurrentTrial(
    val game: game.Game,
    val context: Context,
    val trial: other.trial.Trial,
    val rng: org.apache.commons.rng.core.source64.SplitMix64,
    val firstValueFromSeededGameRng: Long,
)

private class BlockingAgent(
    private val onSelectAction: (game.Game, Context) -> Unit,
) : AI() {
    override fun initAI(
        game: game.Game,
        playerID: Int,
    ) = Unit

    override fun selectAction(
        game: game.Game,
        context: Context,
        maxSeconds: Double,
        maxIterations: Int,
        maxDepth: Int,
    ): Move {
        onSelectAction(game, context)
        return game.moves(context).moves().first()
    }
}

private fun request(
    source: String,
    id: String,
    seed: Long,
): RequestToExecuteLudiiTrial {
    val mappings =
        listOf(
            MappingOfPlayerToAgent(1L, 1L),
            MappingOfPlayerToAgent(2L, 2L),
        )
    val configuration = ConfigurationOfAgentForTrial(null, null, null, null)
    return RequestToExecuteLudiiTrial(
        idOfSimulation = "simulation-$id",
        idOfTrial = id,
        numberOfTrial = 1L,
        expectedLudiiVersion = main.Constants.LUDEME_VERSION,
        expectedJavaVersion = System.getProperty("java.version"),
        contentOfSource = source,
        selections = emptyList(),
        seedOfGame = seed,
        maxTurnsPerPlayer = 100,
        mappingsOfPlayersToAgentsAtInitialization = mappings,
        assignments =
            mappings.map { mapping ->
                AgentForTrial(
                    numberOfPlayer = mapping.numberOfPlayer,
                    slotOfAgent = mapping.slotOfAgent,
                    registeredAgentName = "Random",
                    configuration = configuration,
                )
            },
    )
}

private const val WORKER_SHUTDOWN_TIMEOUT_MILLISECONDS = 5_000L
