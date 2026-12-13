package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.google.gson.JsonObject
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
            val lock = Any()
            val bothTrialsEnteredAgentExecution = CountDownLatch(2)
            val releaseTrials = CountDownLatch(1)

            val executor =
                ExecutorOfLudiiTrial(
                    loader = LoaderOfLudiiGame(),
                    allowExperimentalConcurrentWorkloads = true,
                    resolveAgent = {
                        BlockingAgent { game, context ->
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
            } finally {
                releaseTrials.countDown()
                service.shutdown()
            }
        }

        test("requires the workload allowlist before composing a two-slot service") {
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame())

            shouldThrow<IllegalArgumentException> {
                ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)
            }
        }

        test("rejects modified source even when it retains the allowlisted game name") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Tic-Tac-Toe.lud")) {
                    "Missing Ludii trial fixture: Tic-Tac-Toe.lud"
                }.bufferedReader().use { it.readText() }
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame(), allowExperimentalConcurrentWorkloads = true)

            val response = executor.execute(request(source + "\n", "modified-source", 43L))

            (response.outcome is OutcomeOfLudiiTrialExecution.Failed) shouldBe true
        }

        test("rejects search agents from the experimental two-slot workload allowlist") {
            val source =
                requireNotNull(javaClass.getResourceAsStream("/games/Tic-Tac-Toe.lud")) {
                    "Missing Ludii trial fixture: Tic-Tac-Toe.lud"
                }.bufferedReader().use { it.readText() }
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame(), allowExperimentalConcurrentWorkloads = true)

            val uctRequest = request(source, "uct-trial", 43L)
            val response =
                executor.execute(
                    uctRequest.copy(
                        assignments =
                            uctRequest.assignments.map { assignment ->
                                assignment.copy(registeredAgentName = "UCT")
                            },
                    ),
                )

            (response.outcome is OutcomeOfLudiiTrialExecution.Failed) shouldBe true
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
    val configuration = ConfigurationOfAgentForTrial(null, null, null, null, JsonObject())
    return RequestToExecuteLudiiTrial(
        idOfSimulation = "simulation-$id",
        idOfTrial = id,
        numberOfTrial = 1L,
        expectedLudiiVersion = main.Constants.LUDEME_VERSION,
        expectedJavaVersion = System.getProperty("java.version"),
        contentOfSource = source,
        selections = emptyList(),
        seedOfGame = seed,
        seedOfPlayout = seed + 100L,
        maxTurnsPerPlayer = 100L,
        mappingsOfPlayersToAgentsAtInitialization = mappings,
        assignments =
            mappings.map { mapping ->
                AgentForTrial(
                    numberOfPlayer = mapping.numberOfPlayer,
                    slotOfAgent = mapping.slotOfAgent,
                    registeredAgentName = "Random",
                    configuration = configuration,
                    seed = seed + mapping.slotOfAgent,
                )
            },
    )
}
