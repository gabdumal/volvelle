package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import io.kotest.matchers.shouldBe
import other.AI
import other.context.Context
import other.move.Move
import java.util.Collections
import java.util.IdentityHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** Shared fixture and observer support for the workload-matrix integration specifications. */
internal fun sourceForWorkloadProfile(profile: ProfileOfLudiiWorkload): String =
    requireNotNull(ProfileOfLudiiWorkload::class.java.getResourceAsStream(profile.fixtureResource)) {
        "Missing reviewed Ludii fixture: ${profile.fixtureResource}"
    }.bufferedReader().use { it.readText() }

internal fun requestForWorkloadProfile(
    profile: ProfileOfLudiiWorkload,
    id: String,
    seed: Long,
): RequestToExecuteLudiiTrial {
    val mappings =
        profile.assignments.map { assignment ->
            MappingOfPlayerToAgent(assignment.numberOfPlayer, assignment.numberOfPlayer)
        }
    return RequestToExecuteLudiiTrial(
        idOfSimulation = "${profile.id}-$id",
        idOfTrial = id,
        numberOfTrial = 1L,
        expectedLudiiVersion = profile.ludiiVersion,
        expectedJavaVersion = System.getProperty("java.version"),
        contentOfSource = sourceForWorkloadProfile(profile),
        selections = profile.selections,
        seedOfGame = seed,
        maxTurnsPerPlayer = profile.maxTurnsPerPlayer,
        mappingsOfPlayersToAgentsAtInitialization = mappings,
        assignments =
            profile.assignments.map { assignment ->
                AgentForTrial(
                    numberOfPlayer = assignment.numberOfPlayer,
                    slotOfAgent = assignment.numberOfPlayer,
                    registeredAgentName = assignment.registeredAgentName,
                    configuration = assignment.configuration,
                )
            },
    )
}

/**
 * A bounded workload can either finish naturally or reach its configured per-player turn cap.
 * Both are valid Trial executions; only an execution failure is an isolation failure.
 */
internal fun OutcomeOfLudiiTrialExecution.requireUsableResult(
    profileId: String,
    trialDescription: String,
): ResultOfLudiiTrial =
    when (this) {
        is OutcomeOfLudiiTrialExecution.Completed -> {
            result.terminationReason shouldBe TerminationReasonOfTrial.GAME_ENDED
            result
        }
        is OutcomeOfLudiiTrialExecution.Truncated -> {
            result.terminationReason shouldBe TerminationReasonOfTrial.MAX_TURN_LIMIT_REACHED
            result
        }
        is OutcomeOfLudiiTrialExecution.Failed ->
            error("$profileId $trialDescription failed: $messageOfFailure")
    }

internal data class ObservationOfWorkloadTrial(
    val game: game.Game,
    val context: Context,
    val trial: other.trial.Trial,
    val contextRandom: Any,
    val firstValueFromSeededGameRng: Long,
    val executionThread: Thread,
)

internal data class ObservationOfMctsAgent(
    val agent: AI,
    val searchTree: Any,
    val threadPool: ExecutorService,
    val numberOfInternalThreads: Int,
    val usesSeededContextCopies: Boolean,
)

internal class WorkloadProbeAgent(
    private val registeredName: String,
    val delegate: AI,
    private val observedGames: MutableSet<game.Game>,
    private val observations: MutableCollection<ObservationOfWorkloadTrial>,
    private val mctsObservations: MutableCollection<ObservationOfMctsAgent>,
    private val pools: MutableCollection<ExecutorService>,
    private val allConcurrentTrialsEnteredAgents: CountDownLatch,
    private val releaseTrials: CountDownLatch,
    private val failingAgentName: String? = null,
    private val gameToFail: AtomicReference<game.Game?>? = null,
    private val failureTriggered: AtomicBoolean? = null,
    private val failedGames: MutableSet<game.Game>? = null,
    private val maximumFailureCount: Int? = null,
) : AI() {
    private val hasRecordedMcts = AtomicBoolean(false)
    private val isClosed = AtomicBoolean(false)

    override fun initAI(
        game: game.Game,
        playerID: Int,
    ) = delegate.initAI(game, playerID)

    override fun selectAction(
        game: game.Game,
        context: Context,
        maxSeconds: Double,
        maxIterations: Int,
        maxDepth: Int,
    ): Move {
        val isFirstDecisionForGame = synchronized(observedGames) { observedGames.add(game) }
        if (isFirstDecisionForGame) {
            observations +=
                ObservationOfWorkloadTrial(
                    game = game,
                    context = context,
                    trial = context.trial(),
                    contextRandom = context.rng(),
                    firstValueFromSeededGameRng = context.rng().next(),
                    executionThread = Thread.currentThread(),
                )
            allConcurrentTrialsEnteredAgents.countDown()
            check(releaseTrials.await(20, TimeUnit.SECONDS)) {
                "The concurrent Trial executions did not reach the same-JVM overlap barrier."
            }
        }

        val move = delegate.selectAction(game, context, maxSeconds, maxIterations, maxDepth)
        if (registeredName == "UCT" && hasRecordedMcts.compareAndSet(false, true)) {
            val mcts = requireMctsDelegate()
            mctsObservations +=
                ObservationOfMctsAgent(
                    agent = mcts,
                    searchTree =
                        requireNotNull(MCTS_ROOT_NODE_FIELD.get(mcts)) {
                            "UCT did not create a search root."
                        },
                    threadPool =
                        requireNotNull(mctsThreadPool(mcts)) {
                            "UCT did not create its internal executor."
                        },
                    numberOfInternalThreads = MCTS_NUM_THREADS_FIELD.getInt(mcts),
                    usesSeededContextCopies = mcts.wantsCheatRNG(),
                )
        }
        if (shouldInjectFailureFor(game)) {
            throw IllegalStateException("Injected workload failure after a real agent decision.")
        }
        return move
    }

    private fun shouldInjectFailureFor(game: game.Game): Boolean {
        if (registeredName != failingAgentName) return false
        val boundedFailureGames = failedGames
        val failureLimit = maximumFailureCount
        if (boundedFailureGames != null && failureLimit != null) {
            return synchronized(boundedFailureGames) {
                when {
                    game in boundedFailureGames -> false
                    boundedFailureGames.size >= failureLimit -> false
                    else -> boundedFailureGames.add(game)
                }
            }
        }
        val selectedGame = gameToFail ?: return false
        val didTriggerFailure = failureTriggered ?: return false
        if (!selectedGame.compareAndSet(null, game) && selectedGame.get() !== game) return false
        return didTriggerFailure.compareAndSet(false, true)
    }

    override fun setWantsCheatRNG(value: Boolean) {
        super.setWantsCheatRNG(value)
        delegate.setWantsCheatRNG(value)
    }

    override fun setWantsInterrupt(value: Boolean) {
        super.setWantsInterrupt(value)
        delegate.setWantsInterrupt(value)
    }

    override fun closeAI() {
        if (isClosed.compareAndSet(false, true)) {
            val pool = if (registeredName == "UCT") mctsThreadPool(requireMctsDelegate()) else null
            delegate.closeAI()
            if (pool != null) pools += pool
        }
    }

    private fun mctsThreadPool(agent: AI): ExecutorService? = MCTS_THREAD_POOL_FIELD.get(agent) as? ExecutorService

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

internal fun identityCount(values: List<Any>): Int {
    val unique = Collections.newSetFromMap(IdentityHashMap<Any, Boolean>())
    unique.addAll(values)
    return unique.size
}
