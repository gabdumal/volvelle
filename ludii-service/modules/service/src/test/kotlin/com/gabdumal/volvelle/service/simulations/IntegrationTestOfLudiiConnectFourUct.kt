package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import org.apache.commons.rng.core.source64.SplitMix64
import other.AI
import other.context.Context
import other.move.Move
import utils.AIRegistry
import java.util.Collections
import java.util.IdentityHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** One-slot correctness and MCTS ownership tests for the reviewed Ludii 1.3.14 Connect Four fixture. */
class IntegrationTestOfLudiiConnectFourUct :
    FunSpec({
        fun source(): String =
            requireNotNull(javaClass.getResourceAsStream("/games/Connect Four.lud")) {
                "Missing reviewed Ludii fixture: Connect Four.lud"
            }.bufferedReader().use { it.readText() }

        fun request(
            id: String,
            seed: Long,
            agents: List<String>,
        ): RequestToExecuteLudiiTrial {
            val mappings = listOf(MappingOfPlayerToAgent(1L, 1L), MappingOfPlayerToAgent(2L, 2L))
            return RequestToExecuteLudiiTrial(
                idOfSimulation = "connect-four-$id",
                idOfTrial = id,
                numberOfTrial = 1L,
                expectedLudiiVersion = "1.3.14",
                expectedJavaVersion = System.getProperty("java.version"),
                contentOfSource = source(),
                selections = listOf(SelectionOfOption("Modelisation", "2D")),
                seedOfGame = seed,
                maxTurnsPerPlayer = 21,
                mappingsOfPlayersToAgentsAtInitialization = mappings,
                assignments =
                    agents.mapIndexed { index, name ->
                        AgentForTrial(
                            numberOfPlayer = index + 1L,
                            slotOfAgent = index + 1L,
                            registeredAgentName = name,
                            configuration =
                                if (name == UCT_AGENT_NAME) {
                                    ConfigurationOfAgentForTrial(
                                        maxSecondsPerMove = UCT_MAX_SECONDS_PER_MOVE,
                                        maxIterationsPerMove = UCT_MAX_ITERATIONS_PER_MOVE,
                                        maxSearchDepthPerMove = null,
                                        leniency = null,
                                    )
                                } else {
                                    ConfigurationOfAgentForTrial(
                                        maxSecondsPerMove = null,
                                        maxIterationsPerMove = null,
                                        maxSearchDepthPerMove = null,
                                        leniency = null,
                                    )
                                },
                        )
                    },
            )
        }

        fun completed(
            executor: ExecutorOfLudiiTrial,
            request: RequestToExecuteLudiiTrial,
        ) = when (val outcome = executor.execute(request).outcome) {
            is OutcomeOfLudiiTrialExecution.Completed -> outcome.result
            else -> error("Expected a completed Connect Four Trial, got $outcome.")
        }

        test("completes one-slot UCT versus Random with the inspected 2D rules and limits") {
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame())
            val result = completed(executor, request("uct-vs-random", 6_202_612_14L, listOf("UCT", "Random")))

            result.terminationReason shouldBe TerminationReasonOfTrial.GAME_ENDED
            (result.countOfPlayoutMoves in 1L..42L) shouldBe true
            result.turnsOfPlayers.size shouldBe 2
            result.turnsOfPlayers.all { it.countOfTurns in 1L..21L } shouldBe true
            result.mappingsOfPlayersToAgentsAtInitialization shouldBe
                listOf(MappingOfPlayerToAgent(1L, 1L), MappingOfPlayerToAgent(2L, 2L))
        }

        test("isolates self-play MCTS agents, search trees, Trial state, and closes every pool") {
            val observations = ConcurrentLinkedQueue<ObservationOfConnectFourMcts>()
            val pools = ConcurrentLinkedQueue<ExecutorService>()
            val executor =
                ExecutorOfLudiiTrial(
                    loader = LoaderOfLudiiGame(),
                    resolveAgent = { registeredName ->
                        val delegate = AIRegistry.fromRegistry(registeredName)
                        if (registeredName == UCT_AGENT_NAME) {
                            RecordingOfConnectFourMctsAgent(
                                delegate = requireNotNull(delegate),
                                observations = observations,
                                pools = pools,
                            )
                        } else {
                            delegate
                        }
                    },
                )

            val firstResult =
                completed(executor, request("uct-self-play-first", 6_202_612_15L, listOf("UCT", "UCT")))
            firstResult.terminationReason shouldBe TerminationReasonOfTrial.GAME_ENDED
            (firstResult.countOfPlayoutMoves in 1L..42L) shouldBe true
            firstResult.turnsOfPlayers.all { it.countOfTurns in 1L..21L } shouldBe true

            val firstTrial = observations.toList()
            firstTrial.size shouldBe 2
            firstTrial.map(ObservationOfConnectFourMcts::numberOfInternalThreads).toSet() shouldBe setOf(1)
            identityCount(firstTrial.map(ObservationOfConnectFourMcts::agent)) shouldBe 2
            identityCount(firstTrial.map(ObservationOfConnectFourMcts::searchTree)) shouldBe 2
            identityCount(firstTrial.map(ObservationOfConnectFourMcts::contextRandom)) shouldBe 1
            firstTrial.first().firstContextRandomValue shouldBe SplitMix64(6_202_612_15L).next()
            pools.size shouldBe 2
            pools.forEach { pool -> pool.awaitTermination(5, TimeUnit.SECONDS) shouldBe true }

            observations.clear()
            val secondResult =
                completed(executor, request("uct-self-play-second", 6_202_612_16L, listOf("UCT", "UCT")))
            secondResult.terminationReason shouldBe TerminationReasonOfTrial.GAME_ENDED
            (secondResult.countOfPlayoutMoves in 1L..42L) shouldBe true
            secondResult.turnsOfPlayers.all { it.countOfTurns in 1L..21L } shouldBe true

            val secondTrial = observations.toList()
            secondTrial.size shouldBe 2
            identityCount(secondTrial.map(ObservationOfConnectFourMcts::agent)) shouldBe 2
            identityCount(secondTrial.map(ObservationOfConnectFourMcts::searchTree)) shouldBe 2
            identityCount(secondTrial.map(ObservationOfConnectFourMcts::contextRandom)) shouldBe 1
            secondTrial.first().firstContextRandomValue shouldBe SplitMix64(6_202_612_16L).next()
            (firstTrial.first().contextRandom !== secondTrial.first().contextRandom) shouldBe true
            (firstTrial.first().game !== secondTrial.first().game) shouldBe true
            (firstTrial.first().context !== secondTrial.first().context) shouldBe true
            (firstTrial.first().trial !== secondTrial.first().trial) shouldBe true
            (firstTrial.first().searchTree !== secondTrial.first().searchTree) shouldBe true
            pools.size shouldBe 4
            pools.forEach { pool -> pool.awaitTermination(5, TimeUnit.SECONDS) shouldBe true }
        }
    })

private data class ObservationOfConnectFourMcts(
    val game: game.Game,
    val context: Context,
    val trial: other.trial.Trial,
    val agent: AI,
    val searchTree: Any,
    val contextRandom: Any,
    val numberOfInternalThreads: Int,
    val firstContextRandomValue: Long,
)

private class RecordingOfConnectFourMctsAgent(
    private val delegate: AI,
    private val observations: MutableCollection<ObservationOfConnectFourMcts>,
    private val pools: MutableCollection<ExecutorService>,
) : AI() {
    private val hasRecordedFirstSelection = AtomicBoolean(false)
    private val isClosed = AtomicBoolean(false)

    override fun initAI(
        game: game.Game,
        playerID: Int,
    ) {
        delegate.initAI(game, playerID)
    }

    override fun selectAction(
        game: game.Game,
        context: Context,
        maxSeconds: Double,
        maxIterations: Int,
        maxDepth: Int,
    ): Move {
        val firstContextRandomValue =
            if (hasRecordedFirstSelection.compareAndSet(false, true)) {
                context.rng().next()
            } else {
                null
            }
        val move = delegate.selectAction(game, context, maxSeconds, maxIterations, maxDepth)
        if (firstContextRandomValue != null) {
            observations +=
                ObservationOfConnectFourMcts(
                    game = game,
                    context = context,
                    trial = context.trial(),
                    agent = delegate,
                    searchTree =
                        requireNotNull(MCTS_ROOT_NODE_FIELD.get(requireMctsDelegate())) {
                            "UCT did not create a search root."
                        },
                    contextRandom = context.rng(),
                    numberOfInternalThreads = MCTS_NUM_THREADS_FIELD.getInt(requireMctsDelegate()),
                    firstContextRandomValue = firstContextRandomValue,
                )
        }
        return move
    }

    override fun setWantsInterrupt(value: Boolean) {
        super.setWantsInterrupt(value)
        delegate.setWantsInterrupt(value)
    }

    override fun closeAI() {
        if (isClosed.compareAndSet(false, true)) {
            val threadPool = MCTS_THREAD_POOL_FIELD.get(requireMctsDelegate()) as? ExecutorService
            delegate.closeAI()
            if (threadPool != null) {
                pools += threadPool
            }
        }
    }

    private fun requireMctsDelegate(): AI {
        check(delegate.javaClass.name == MCTS_CLASS_NAME) {
            "The registered UCT agent must instantiate $MCTS_CLASS_NAME, got ${delegate.javaClass.name}."
        }
        return delegate
    }

    private companion object {
        const val MCTS_CLASS_NAME = "search.mcts.MCTS"

        val MCTS_ROOT_NODE_FIELD =
            Class.forName(MCTS_CLASS_NAME).getDeclaredField("rootNode").apply { isAccessible = true }
        val MCTS_NUM_THREADS_FIELD =
            Class.forName(MCTS_CLASS_NAME).getDeclaredField("numThreads").apply { isAccessible = true }
        val MCTS_THREAD_POOL_FIELD =
            Class.forName(MCTS_CLASS_NAME).getDeclaredField("threadPool").apply { isAccessible = true }
    }
}

private fun identityCount(values: List<Any>): Int {
    val unique = Collections.newSetFromMap(IdentityHashMap<Any, Boolean>())
    unique.addAll(values)
    return unique.size
}

private const val UCT_AGENT_NAME = "UCT"
private const val UCT_MAX_ITERATIONS_PER_MOVE = 128
private const val UCT_MAX_SECONDS_PER_MOVE = 30.0
