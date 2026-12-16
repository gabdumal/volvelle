package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResultOfLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.TerminationReasonOfTrial
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import other.AI
import other.context.Context
import other.move.Move
import utils.AIRegistry
import java.util.Collections
import java.util.IdentityHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** Data-driven production-executor acceptance for the two-game Random/UCT workload matrix. */
class IntegrationTestOfLudiiWorkloadMatrix :
    FunSpec({
        fun sourceFor(profile: ProfileOfLudiiWorkload): String =
            requireNotNull(javaClass.getResourceAsStream(profile.fixtureResource)) {
                "Missing reviewed Ludii fixture: ${profile.fixtureResource}"
            }.bufferedReader().use { it.readText() }

        fun request(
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
                contentOfSource = sourceFor(profile),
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

        test("catalogue covers both games and all ordered Random/UCT seatings") {
            ProfilesOfLudiiWorkloads.all shouldHaveSize 8
            ProfilesOfLudiiWorkloads.all
                .map(ProfileOfLudiiWorkload::maximumConcurrentTrials) shouldBe
                listOf(8, 2, 2, 2, 2, 2, 2, 2)
            val expectedPairs =
                setOf(
                    listOf("Random", "Random"),
                    listOf("Random", "UCT"),
                    listOf("UCT", "Random"),
                    listOf("UCT", "UCT"),
                )
            val profilesByGame = ProfilesOfLudiiWorkloads.all.groupBy(ProfileOfLudiiWorkload::gameName)
            profilesByGame.keys shouldBe setOf("Tic-Tac-Toe", "Connect Four")
            profilesByGame.values.forEach { profiles ->
                profiles shouldHaveSize 4
                profiles.map(ProfileOfLudiiWorkload::agentNamesByPlayer).toSet() shouldBe expectedPairs
            }
            ProfilesOfLudiiWorkloads.all.filter { it.gameName == "Tic-Tac-Toe" }.forEach { profile ->
                profile.selections shouldBe emptyList()
                profile.maxTurnsPerPlayer shouldBe 5
                profile.maxPossibleMoves shouldBe 10L
            }
            ProfilesOfLudiiWorkloads.all.filter { it.gameName == "Connect Four" }.forEach { profile ->
                profile.selections.map { it.nameOfOption to it.nameOfItem } shouldBe listOf("Modelisation" to "1D")
                profile.maxPossibleMoves shouldBe 42L
            }
        }

        test("executes every workload profile through the production Trial executor") {
            ProfilesOfLudiiWorkloads.all.forEachIndexed { index, profile ->
                val outcome =
                    ExecutorOfLudiiTrial(LoaderOfLudiiGame())
                        .execute(
                            request(profile, "single-${profile.id}", 6_202_612_15L + index),
                        ).outcome
                val result = outcome.requireUsableResult(profile.id, "single Trial")
                result.turnsOfPlayers shouldHaveSize 2
                result.turnsOfPlayers.all { it.countOfTurns in 1L..profile.maxTurnsPerPlayer.toLong() } shouldBe true
                (result.countOfPlayoutMoves in 1L..profile.maxPossibleMoves) shouldBe true
                result.timingsOfAgents.map { it.slotOfAgent }.toSet() shouldBe setOf(1L, 2L)
                result.timingsOfAgents.all { it.countOfDecisions > 0L } shouldBe true
                (result.durationInMilliseconds >= 0L) shouldBe true
            }
        }

        test("overlaps independent real Random and UCT Trials for every reviewed profile in one JVM") {
            ProfilesOfLudiiWorkloads.all.forEachIndexed { index, profile ->
                val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
                val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
                val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
                val pools = ConcurrentLinkedQueue<ExecutorService>()
                val createdAgents = ConcurrentLinkedQueue<WorkloadProbeAgent>()
                val bothTrialsEnteredAgents = CountDownLatch(2)
                val releaseTrials = CountDownLatch(1)
                val executor =
                    ExecutorOfLudiiTrial(
                        loader = LoaderOfLudiiGame(),
                        allowExperimentalConcurrentWorkloads = true,
                        resolveAgent = { registeredName ->
                            WorkloadProbeAgent(
                                registeredName = registeredName,
                                delegate = requireNotNull(AIRegistry.fromRegistry(registeredName)),
                                observedGames = observedGames,
                                observations = observations,
                                mctsObservations = mctsObservations,
                                pools = pools,
                                bothTrialsEnteredAgents = bothTrialsEnteredAgents,
                                releaseTrials = releaseTrials,
                            ).also(createdAgents::add)
                        },
                    )
                val service = ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)
                val first = request(profile, "${profile.id}-overlap-a", 6_202_612_30L + index * 2L)
                val second = request(profile, "${profile.id}-overlap-b", 6_202_612_31L + index * 2L)

                try {
                    executor.isEligibleForSameJvmConcurrency(first) shouldBe true
                    executor.isEligibleForSameJvmConcurrency(second) shouldBe true
                    val firstResponse = service.executeLudiiTrial(first)
                    val secondResponse = service.executeLudiiTrial(second)
                    check(bothTrialsEnteredAgents.await(20, TimeUnit.SECONDS)) {
                        "${profile.id} did not overlap two real Trial executions in one JVM."
                    }
                    service.snapshot().activeSlotCount shouldBe 2
                    service.snapshot().capacity shouldBe 2
                    service
                        .executeLudiiTrial(
                            request(profile, "${profile.id}-over-capacity", 6_202_612_32L + index * 2L),
                        ).isCompletedExceptionally shouldBe true
                    releaseTrials.countDown()

                    val firstOutcome = firstResponse.get(60, TimeUnit.SECONDS).outcome
                    val secondOutcome = secondResponse.get(60, TimeUnit.SECONDS).outcome
                    firstOutcome.requireUsableResult(profile.id, "first concurrent Trial")
                    secondOutcome.requireUsableResult(profile.id, "second concurrent Trial")
                    service.snapshot().activeSlotCount shouldBe 0

                    val distinctGames = observations.toList()
                    distinctGames shouldHaveSize 2
                    identityCount(distinctGames.map(ObservationOfWorkloadTrial::game)) shouldBe 2
                    identityCount(distinctGames.map(ObservationOfWorkloadTrial::context)) shouldBe 2
                    identityCount(distinctGames.map(ObservationOfWorkloadTrial::trial)) shouldBe 2
                    identityCount(distinctGames.map(ObservationOfWorkloadTrial::contextRandom)) shouldBe 2
                    distinctGames.map(ObservationOfWorkloadTrial::firstValueFromSeededGameRng).toSet().size shouldBe 2
                    createdAgents shouldHaveSize 4
                    identityCount(createdAgents.toList()) shouldBe 4
                    identityCount(createdAgents.map(WorkloadProbeAgent::delegate)) shouldBe 4
                    identityCount(distinctGames.map(ObservationOfWorkloadTrial::executionThread)) shouldBe 2

                    val expectedUctAgents = profile.agentNamesByPlayer.count { it == "UCT" } * 2
                    mctsObservations.size shouldBe expectedUctAgents
                    identityCount(mctsObservations.map(ObservationOfMctsAgent::agent)) shouldBe mctsObservations.size
                    identityCount(mctsObservations.map(ObservationOfMctsAgent::searchTree)) shouldBe
                        mctsObservations.size
                    mctsObservations.all(ObservationOfMctsAgent::usesSeededContextCopies) shouldBe true
                    mctsObservations.map(ObservationOfMctsAgent::numberOfInternalThreads).toSet().let { threadCounts ->
                        if (expectedUctAgents > 0) threadCounts shouldBe setOf(1)
                    }
                    pools.size shouldBe expectedUctAgents
                    pools.forEach { pool -> pool.awaitTermination(5, TimeUnit.SECONDS) shouldBe true }
                } finally {
                    releaseTrials.countDown()
                    service.shutdown() shouldBe true
                }
                observations.map(ObservationOfWorkloadTrial::executionThread).distinct().forEach { thread ->
                    thread.join(5_000)
                }
                observations.map(ObservationOfWorkloadTrial::executionThread).all { thread -> !thread.isAlive } shouldBe
                    true
            }
        }

        test("overlaps eight independent real Trials in one JVM without sharing mutable Ludii state") {
            val profile =
                ProfilesOfLudiiWorkloads.all.single {
                    it.gameName == "Tic-Tac-Toe" && it.agentNamesByPlayer == listOf("Random", "Random")
                }
            val countOfConcurrentTrials = 8
            val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
            val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
            val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
            val pools = ConcurrentLinkedQueue<ExecutorService>()
            val createdAgents = ConcurrentLinkedQueue<WorkloadProbeAgent>()
            val allTrialsEnteredAgents = CountDownLatch(countOfConcurrentTrials)
            val releaseTrials = CountDownLatch(1)
            val executor =
                ExecutorOfLudiiTrial(
                    loader = LoaderOfLudiiGame(),
                    allowExperimentalConcurrentWorkloads = true,
                    resolveAgent = { registeredName ->
                        WorkloadProbeAgent(
                            registeredName = registeredName,
                            delegate = requireNotNull(AIRegistry.fromRegistry(registeredName)),
                            observedGames = observedGames,
                            observations = observations,
                            mctsObservations = mctsObservations,
                            pools = pools,
                            bothTrialsEnteredAgents = allTrialsEnteredAgents,
                            releaseTrials = releaseTrials,
                        ).also(createdAgents::add)
                    },
                )
            val service =
                ImplementationOfLudiiSimulationService(
                    executorOfTrial = executor,
                    experimentalParallelism = countOfConcurrentTrials,
                )
            val responses =
                (0 until countOfConcurrentTrials).map { index ->
                    service.executeLudiiTrial(
                        request(
                            profile,
                            "${profile.id}-eight-way-$index",
                            6_202_613_00L + index,
                        ),
                    )
                }

            try {
                check(allTrialsEnteredAgents.await(30, TimeUnit.SECONDS)) {
                    "All eight real Trial executions did not overlap in the same JVM."
                }
                service.snapshot().activeSlotCount shouldBe countOfConcurrentTrials
                service.snapshot().capacity shouldBe countOfConcurrentTrials
                service
                    .executeLudiiTrial(
                        request(profile, "${profile.id}-eight-way-over-capacity", 6_202_613_99L),
                    ).isCompletedExceptionally shouldBe true
                releaseTrials.countDown()

                responses.forEachIndexed { index, response ->
                    response
                        .get(60, TimeUnit.SECONDS)
                        .outcome
                        .requireUsableResult(profile.id, "eight-way Trial $index")
                }
                service.snapshot().activeSlotCount shouldBe 0

                val observedTrials = observations.toList()
                observedTrials shouldHaveSize countOfConcurrentTrials
                identityCount(observedTrials.map(ObservationOfWorkloadTrial::game)) shouldBe countOfConcurrentTrials
                identityCount(observedTrials.map(ObservationOfWorkloadTrial::context)) shouldBe countOfConcurrentTrials
                identityCount(observedTrials.map(ObservationOfWorkloadTrial::trial)) shouldBe countOfConcurrentTrials
                identityCount(observedTrials.map(ObservationOfWorkloadTrial::contextRandom)) shouldBe
                    countOfConcurrentTrials
                observedTrials.map(ObservationOfWorkloadTrial::firstValueFromSeededGameRng).toSet().size shouldBe
                    countOfConcurrentTrials
                identityCount(observedTrials.map(ObservationOfWorkloadTrial::executionThread)) shouldBe
                    countOfConcurrentTrials
                createdAgents shouldHaveSize countOfConcurrentTrials * 2
                identityCount(createdAgents.toList()) shouldBe countOfConcurrentTrials * 2
                identityCount(createdAgents.map(WorkloadProbeAgent::delegate)) shouldBe countOfConcurrentTrials * 2
                mctsObservations shouldHaveSize 0
                pools shouldHaveSize 0

                service
                    .executeLudiiTrial(
                        request(profile, "${profile.id}-eight-way-slot-reuse", 6_202_613_10L),
                    ).get(60, TimeUnit.SECONDS)
                    .outcome
                    .requireUsableResult(profile.id, "reused Trial slot")
                service.snapshot().activeSlotCount shouldBe 0
            } finally {
                releaseTrials.countDown()
                service.shutdown() shouldBe true
            }
        }

        test("isolates a real-agent failure from its concurrent sibling for every workload") {
            ProfilesOfLudiiWorkloads.all.forEachIndexed { index, profile ->
                val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
                val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
                val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
                val pools = ConcurrentLinkedQueue<ExecutorService>()
                val bothTrialsEnteredAgents = CountDownLatch(2)
                val releaseTrials = CountDownLatch(1)
                val gameToFail = AtomicReference<game.Game?>()
                val failureTriggered = AtomicBoolean(false)
                val failingAgentName = profile.agentNamesByPlayer.last()
                val executor =
                    ExecutorOfLudiiTrial(
                        loader = LoaderOfLudiiGame(),
                        allowExperimentalConcurrentWorkloads = true,
                        resolveAgent = { registeredName ->
                            WorkloadProbeAgent(
                                registeredName = registeredName,
                                delegate = requireNotNull(AIRegistry.fromRegistry(registeredName)),
                                observedGames = observedGames,
                                observations = observations,
                                mctsObservations = mctsObservations,
                                pools = pools,
                                bothTrialsEnteredAgents = bothTrialsEnteredAgents,
                                releaseTrials = releaseTrials,
                                failingAgentName = failingAgentName,
                                gameToFail = gameToFail,
                                failureTriggered = failureTriggered,
                            )
                        },
                    )
                val service = ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)
                val firstResponse =
                    service.executeLudiiTrial(
                        request(profile, "${profile.id}-failure-a", 6_202_612_50L + index * 2L),
                    )
                val secondResponse =
                    service.executeLudiiTrial(
                        request(profile, "${profile.id}-failure-b", 6_202_612_51L + index * 2L),
                    )

                try {
                    check(bothTrialsEnteredAgents.await(20, TimeUnit.SECONDS)) {
                        "${profile.id} did not reach the failure-isolation barrier."
                    }
                    releaseTrials.countDown()
                    val outcomes =
                        listOf(
                            firstResponse.get(90, TimeUnit.SECONDS).outcome,
                            secondResponse.get(90, TimeUnit.SECONDS).outcome,
                        )
                    outcomes.filterIsInstance<OutcomeOfLudiiTrialExecution.Failed>() shouldHaveSize 1
                    val survivingOutcome = outcomes.single { it !is OutcomeOfLudiiTrialExecution.Failed }
                    survivingOutcome.requireUsableResult(profile.id, "sibling of failed Trial")
                    failureTriggered.get() shouldBe true
                    val failedGame = requireNotNull(gameToFail.get())
                    observations.any { it.game === failedGame } shouldBe true
                    service.snapshot().activeSlotCount shouldBe 0
                    val expectedUctAgents = profile.agentNamesByPlayer.count { it == "UCT" }
                    (mctsObservations.size >= expectedUctAgents) shouldBe true
                    (mctsObservations.size <= expectedUctAgents * 2) shouldBe true
                    pools shouldHaveSize (expectedUctAgents * 2)
                    identityCount(mctsObservations.map(ObservationOfMctsAgent::agent)) shouldBe mctsObservations.size
                    identityCount(mctsObservations.map(ObservationOfMctsAgent::searchTree)) shouldBe
                        mctsObservations.size
                    mctsObservations.all(ObservationOfMctsAgent::usesSeededContextCopies) shouldBe true
                    pools.forEach { pool -> pool.awaitTermination(5, TimeUnit.SECONDS) shouldBe true }
                } finally {
                    releaseTrials.countDown()
                    service.shutdown() shouldBe true
                }
            }
        }

        test("cancels one real-agent Trial without cancelling its sibling for every UCT matchup") {
            ProfilesOfLudiiWorkloads.all
                .filter { profile ->
                    profile.agentNamesByPlayer.any { it == "UCT" }
                }.forEachIndexed { index, profile ->
                    val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
                    val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
                    val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
                    val pools = ConcurrentLinkedQueue<ExecutorService>()
                    val bothTrialsEnteredAgents = CountDownLatch(2)
                    val releaseTrials = CountDownLatch(1)
                    val executor =
                        ExecutorOfLudiiTrial(
                            loader = LoaderOfLudiiGame(),
                            allowExperimentalConcurrentWorkloads = true,
                            resolveAgent = { registeredName ->
                                WorkloadProbeAgent(
                                    registeredName = registeredName,
                                    delegate = requireNotNull(AIRegistry.fromRegistry(registeredName)),
                                    observedGames = observedGames,
                                    observations = observations,
                                    mctsObservations = mctsObservations,
                                    pools = pools,
                                    bothTrialsEnteredAgents = bothTrialsEnteredAgents,
                                    releaseTrials = releaseTrials,
                                )
                            },
                        )
                    val service = ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)
                    val cancelledResponse =
                        service.executeLudiiTrial(
                            request(profile, "${profile.id}-cancelled", 6_202_612_70L + index * 2L),
                        )
                    val siblingResponse =
                        service.executeLudiiTrial(
                            request(profile, "${profile.id}-survivor", 6_202_612_71L + index * 2L),
                        )

                    try {
                        check(bothTrialsEnteredAgents.await(20, TimeUnit.SECONDS)) {
                            "${profile.id} did not reach the cancellation-isolation barrier."
                        }
                        cancelledResponse.cancel(true) shouldBe true
                        releaseTrials.countDown()
                        cancelledResponse.isCancelled shouldBe true
                        val siblingOutcome = siblingResponse.get(90, TimeUnit.SECONDS).outcome
                        siblingOutcome.requireUsableResult(profile.id, "sibling of cancelled Trial")
                        service.snapshot().activeSlotCount shouldBe 0
                        val expectedUctAgentsInSurvivor = profile.agentNamesByPlayer.count { it == "UCT" }
                        (mctsObservations.size >= expectedUctAgentsInSurvivor) shouldBe true
                        (mctsObservations.size <= expectedUctAgentsInSurvivor * 2) shouldBe true
                        identityCount(mctsObservations.map(ObservationOfMctsAgent::agent)) shouldBe
                            mctsObservations.size
                        identityCount(mctsObservations.map(ObservationOfMctsAgent::searchTree)) shouldBe
                            mctsObservations.size
                        mctsObservations.all(ObservationOfMctsAgent::usesSeededContextCopies) shouldBe true
                        pools shouldHaveSize (expectedUctAgentsInSurvivor * 2)
                        pools.forEach { pool -> pool.awaitTermination(5, TimeUnit.SECONDS) shouldBe true }
                    } finally {
                        releaseTrials.countDown()
                        service.shutdown() shouldBe true
                    }
                }
        }

        test("rejects option, source, limit, and agent-configuration drift from the matrix") {
            val profile =
                ProfilesOfLudiiWorkloads.all.first {
                    it.gameName == "Connect Four" && it.agentNamesByPlayer == listOf("Random", "UCT")
                }
            val source = sourceFor(profile)
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame(), allowExperimentalConcurrentWorkloads = true)
            val canonical = request(profile, "canonical", 101L)

            executor.isEligibleForSameJvmConcurrency(canonical) shouldBe true
            profile.copy(concurrencyPolicy = "exclusive").matches(canonical) shouldBe false
            executor.isEligibleForSameJvmConcurrency(
                canonical.copy(
                    selections = listOf(SelectionOfOption("Modelisation", "2D")),
                ),
            ) shouldBe false
            executor.isEligibleForSameJvmConcurrency(canonical.copy(contentOfSource = "$source\n")) shouldBe false
            executor.isEligibleForSameJvmConcurrency(canonical.copy(maxTurnsPerPlayer = 20)) shouldBe false
            executor.isEligibleForSameJvmConcurrency(
                canonical.copy(
                    mappingsOfPlayersToAgentsAtInitialization =
                        listOf(
                            MappingOfPlayerToAgent(1L, 2L),
                            MappingOfPlayerToAgent(2L, 1L),
                        ),
                ),
            ) shouldBe false
            executor.isEligibleForSameJvmConcurrency(
                canonical.copy(
                    assignments =
                        canonical.assignments.map { assignment ->
                            if (assignment.registeredAgentName == "UCT") {
                                assignment.copy(
                                    configuration = assignment.configuration.copy(maxIterationsPerMove = 129),
                                )
                            } else {
                                assignment
                            }
                        },
                ),
            ) shouldBe false

            val service = ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)
            val modifiedSource =
                canonical.copy(
                    idOfSimulation = "${profile.id}-exclusive-fallback",
                    idOfTrial = "${profile.id}-exclusive-fallback",
                    contentOfSource = "$source\n",
                )
            val secondModifiedSource =
                modifiedSource.copy(
                    idOfSimulation = "${profile.id}-second-exclusive-fallback",
                    idOfTrial = "${profile.id}-second-exclusive-fallback",
                )
            try {
                val firstFallback = service.executeLudiiTrial(modifiedSource)
                service.executeLudiiTrial(secondModifiedSource).isCompletedExceptionally shouldBe true
                firstFallback
                    .get(60, TimeUnit.SECONDS)
                    .outcome
                    .let { it is OutcomeOfLudiiTrialExecution.Completed } shouldBe true
            } finally {
                service.shutdown() shouldBe true
            }
        }

        test("requires explicit workload admission before composing a two-slot service") {
            shouldThrow<IllegalArgumentException> {
                ImplementationOfLudiiSimulationService(
                    ExecutorOfLudiiTrial(LoaderOfLudiiGame()),
                    experimentalParallelism = 2,
                )
            }
        }
    })

/**
 * A bounded workload can either finish naturally or reach its configured per-player turn cap.
 * Both are valid Trial executions; only an execution failure is an isolation failure.
 */
private fun OutcomeOfLudiiTrialExecution.requireUsableResult(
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

private data class ObservationOfWorkloadTrial(
    val game: game.Game,
    val context: Context,
    val trial: other.trial.Trial,
    val contextRandom: Any,
    val firstValueFromSeededGameRng: Long,
    val executionThread: Thread,
)

private data class ObservationOfMctsAgent(
    val agent: AI,
    val searchTree: Any,
    val numberOfInternalThreads: Int,
    val usesSeededContextCopies: Boolean,
)

private class WorkloadProbeAgent(
    private val registeredName: String,
    val delegate: AI,
    private val observedGames: MutableSet<game.Game>,
    private val observations: MutableCollection<ObservationOfWorkloadTrial>,
    private val mctsObservations: MutableCollection<ObservationOfMctsAgent>,
    private val pools: MutableCollection<ExecutorService>,
    private val bothTrialsEnteredAgents: CountDownLatch,
    private val releaseTrials: CountDownLatch,
    private val failingAgentName: String? = null,
    private val gameToFail: AtomicReference<game.Game?>? = null,
    private val failureTriggered: AtomicBoolean? = null,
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
            bothTrialsEnteredAgents.countDown()
            check(releaseTrials.await(20, TimeUnit.SECONDS)) {
                "The two Trial executions did not reach the same-JVM overlap barrier."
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
            val pool =
                if (registeredName == "UCT") {
                    MCTS_THREAD_POOL_FIELD.get(requireMctsDelegate()) as? ExecutorService
                } else {
                    null
                }
            delegate.closeAI()
            if (pool != null) pools += pool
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
