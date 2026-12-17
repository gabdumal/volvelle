package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import com.google.gson.JsonParser
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import other.AI
import other.context.Context
import other.move.Move
import utils.AIRegistry
import java.nio.file.Files
import java.nio.file.Path
import java.util.Collections
import java.util.IdentityHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

internal val CERTIFICATION_TRIAL_SLOT_COUNTS = listOf(4, 8, 12, 16)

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

/** Exercises the real production Trial executor at a generic certified concurrency count. */
internal suspend fun verifyIndependentRealWorkloadTrialsAtCapacity(
    profile: ProfileOfLudiiWorkload,
    profileIndex: Int,
    countOfConcurrentTrials: Int,
) {
    require(countOfConcurrentTrials in 1..profile.certificationMaximumConcurrentTrials) {
        "The requested certification capacity exceeds the workload candidate ceiling."
    }
    val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
    val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
    val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
    val pools = ConcurrentLinkedQueue<ExecutorService>()
    val createdAgents = ConcurrentLinkedQueue<WorkloadProbeAgent>()
    val allConcurrentTrialsEnteredAgents = CountDownLatch(countOfConcurrentTrials)
    val releaseTrials = CountDownLatch(1)
    val traceDirectory = Files.createTempDirectory("volvelle-workload-$countOfConcurrentTrials-")
    val tracer = TracerOfLudiiRuntime(traceDirectory)
    val executor =
        ExecutorOfLudiiTrial(
            loader = LoaderOfLudiiGame(),
            allowSameJvmConcurrentTrials = true,
            resolveAgent = { registeredName ->
                WorkloadProbeAgent(
                    registeredName = registeredName,
                    delegate = requireNotNull(AIRegistry.fromRegistry(registeredName)),
                    observedGames = observedGames,
                    observations = observations,
                    mctsObservations = mctsObservations,
                    pools = pools,
                    allConcurrentTrialsEnteredAgents = allConcurrentTrialsEnteredAgents,
                    releaseTrials = releaseTrials,
                ).also(createdAgents::add)
            },
        )
    val service =
        ImplementationOfLudiiSimulationService(
            executorOfTrial = executor,
            resourceAdmittedParallelism = countOfConcurrentTrials,
            tracerForTesting = tracer,
        )
    val acceptedRequestIds = mutableListOf<String>()
    try {
        val responses =
            (0 until countOfConcurrentTrials).map { trialIndex ->
                val requestId = "${profile.id}-capacity-$countOfConcurrentTrials-trial-$trialIndex"
                val request =
                    requestForWorkloadProfile(
                        profile,
                        requestId,
                        6_202_616_00L + profileIndex * 10_000L + countOfConcurrentTrials * 100L + trialIndex,
                    )
                executor.supportsSameJvmConcurrency() shouldBe true
                acceptedRequestIds += requestId
                service.executeLudiiTrial(request)
            }

        check(allConcurrentTrialsEnteredAgents.await(60, TimeUnit.SECONDS)) {
            "${profile.id}: all $countOfConcurrentTrials real Trials did not overlap in one JVM."
        }
        service.snapshot().activeSlotCount shouldBe countOfConcurrentTrials
        service.snapshot().capacity shouldBe countOfConcurrentTrials

        val overCapacityId = "${profile.id}-capacity-$countOfConcurrentTrials-over-capacity"
        service
            .executeLudiiTrial(
                requestForWorkloadProfile(
                    profile,
                    overCapacityId,
                    6_202_616_99L + profileIndex,
                ),
            ).isCompletedExceptionally shouldBe true

        releaseTrials.countDown()
        responses.forEachIndexed { trialIndex, response ->
            response
                .get(180, TimeUnit.SECONDS)
                .outcome
                .requireUsableResult(profile.id, "$countOfConcurrentTrials-way Trial $trialIndex")
        }
        service.snapshot().activeSlotCount shouldBe 0

        val observedTrials = observations.toList()
        observedTrials shouldHaveSize countOfConcurrentTrials
        identityCount(observedTrials.map(ObservationOfWorkloadTrial::game)) shouldBe countOfConcurrentTrials
        identityCount(observedTrials.map(ObservationOfWorkloadTrial::context)) shouldBe countOfConcurrentTrials
        identityCount(observedTrials.map(ObservationOfWorkloadTrial::trial)) shouldBe countOfConcurrentTrials
        identityCount(observedTrials.map(ObservationOfWorkloadTrial::contextRandom)) shouldBe countOfConcurrentTrials
        observedTrials.map(ObservationOfWorkloadTrial::firstValueFromSeededGameRng).toSet().size shouldBe
            countOfConcurrentTrials
        identityCount(observedTrials.map(ObservationOfWorkloadTrial::executionThread)) shouldBe countOfConcurrentTrials
        createdAgents shouldHaveSize countOfConcurrentTrials * 2
        identityCount(createdAgents.toList()) shouldBe countOfConcurrentTrials * 2
        identityCount(createdAgents.map(WorkloadProbeAgent::delegate)) shouldBe countOfConcurrentTrials * 2

        val expectedUctAgents = profile.agentNamesByPlayer.count { it == "UCT" } * countOfConcurrentTrials
        mctsObservations.size shouldBe expectedUctAgents
        identityCount(mctsObservations.map(ObservationOfMctsAgent::agent)) shouldBe mctsObservations.size
        identityCount(mctsObservations.map(ObservationOfMctsAgent::searchTree)) shouldBe mctsObservations.size
        mctsObservations.all(ObservationOfMctsAgent::usesSeededContextCopies) shouldBe true
        if (expectedUctAgents > 0) {
            mctsObservations.map(ObservationOfMctsAgent::numberOfInternalThreads).toSet() shouldBe setOf(1)
        }
        pools shouldHaveSize expectedUctAgents
        pools.forEach { pool -> pool.awaitTermination(10, TimeUnit.SECONDS) shouldBe true }

        val slotReuseId = "${profile.id}-capacity-$countOfConcurrentTrials-slot-reuse"
        service
            .executeLudiiTrial(
                requestForWorkloadProfile(
                    profile,
                    slotReuseId,
                    6_202_616_98L + profileIndex,
                ),
            ).get(180, TimeUnit.SECONDS)
            .outcome
            .requireUsableResult(profile.id, "reused slot after $countOfConcurrentTrials-way execution")
        acceptedRequestIds += slotReuseId
        service.snapshot().activeSlotCount shouldBe 0
    } finally {
        releaseTrials.countDown()
        service.shutdown() shouldBe true
    }

    assertExactlyOneSlotRelease(traceDirectory, acceptedRequestIds)
    observations.map(ObservationOfWorkloadTrial::executionThread).distinct().forEach { thread ->
        thread.join(5_000)
    }
    observations.map(ObservationOfWorkloadTrial::executionThread).all { thread -> !thread.isAlive } shouldBe true
}

/** Confirms each admitted request has exactly one terminal slot-release trace event. */
internal fun assertExactlyOneSlotRelease(
    traceDirectory: Path,
    acceptedRequestIds: Collection<String>,
) {
    val tracePath =
        Files.list(traceDirectory).use { paths ->
            paths
                .filter { path -> path.fileName.toString().endsWith(".jsonl") }
                .findFirst()
                .orElseThrow { IllegalStateException("The runtime did not produce its test trace.") }
        }
    val events =
        Files.readAllLines(tracePath).map { line ->
            JsonParser.parseString(line).asJsonObject
        }
    val occupiedSlots = mutableMapOf<Int, String>()
    events.forEach { event ->
        when (event.get("eventType").asString) {
            "admission_accepted" -> {
                val slotIndex = event.get("slotIndex").asInt
                val requestId = event.get("requestId").asString
                val previousRequestId = occupiedSlots.putIfAbsent(slotIndex, requestId)
                previousRequestId shouldBe null
            }
            "slot_released" -> {
                val slotIndex = event.get("slotIndex").asInt
                val requestId = event.get("requestId").asString
                occupiedSlots.remove(slotIndex) shouldBe requestId
            }
        }
    }
    occupiedSlots.isEmpty() shouldBe true

    val releaseCounts =
        events
            .mapNotNull { event ->
                if (event.get("eventType").asString != "slot_released") {
                    null
                } else {
                    event.get("requestId").asString
                }
            }.groupingBy { requestId -> requestId }
            .eachCount()

    acceptedRequestIds.forEach { requestId ->
        releaseCounts[requestId] shouldBe 1
    }
    releaseCounts.keys shouldBe acceptedRequestIds.toSet()

    Files.deleteIfExists(tracePath)
    Files.deleteIfExists(traceDirectory)
}
