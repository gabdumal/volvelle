package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import utils.AIRegistry
import java.util.Collections
import java.util.IdentityHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** Failure, cancellation, slot-release, and recovery acceptance at concurrent capacities. */
class IntegrationTestOfLudiiWorkloadResilience :
    FunSpec({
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
                                allConcurrentTrialsEnteredAgents = bothTrialsEnteredAgents,
                                releaseTrials = releaseTrials,
                                failingAgentName = failingAgentName,
                                gameToFail = gameToFail,
                                failureTriggered = failureTriggered,
                            )
                        },
                    )
                executor.enablePreparedWorkloadProfilesForCertification()
                val service = ImplementationOfLudiiSimulationService(executor, experimentalParallelism = 2)
                val firstResponse =
                    service.executeLudiiTrial(
                        requestForWorkloadProfile(profile, "${profile.id}-failure-a", 6_202_612_50L + index * 2L),
                    )
                val secondResponse =
                    service.executeLudiiTrial(
                        requestForWorkloadProfile(profile, "${profile.id}-failure-b", 6_202_612_51L + index * 2L),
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

        test("releases all slots after simultaneous Trial failures and recovers for new work") {
            val profile =
                ProfilesOfLudiiWorkloads.all.single {
                    it.gameName == "Tic-Tac-Toe" && it.agentNamesByPlayer == listOf("Random", "Random")
                }
            val countOfConcurrentTrials = 8
            val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
            val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
            val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
            val pools = ConcurrentLinkedQueue<ExecutorService>()
            val failedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
            val allConcurrentTrialsEnteredAgents = CountDownLatch(countOfConcurrentTrials)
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
                            allConcurrentTrialsEnteredAgents = allConcurrentTrialsEnteredAgents,
                            releaseTrials = releaseTrials,
                            failingAgentName = "Random",
                            failedGames = failedGames,
                            maximumFailureCount = countOfConcurrentTrials,
                        )
                    },
                )
            executor.enablePreparedWorkloadProfilesForCertification()
            val service =
                ImplementationOfLudiiSimulationService(
                    executorOfTrial = executor,
                    experimentalParallelism = countOfConcurrentTrials,
                )
            val responses =
                (0 until countOfConcurrentTrials).map { trialIndex ->
                    service.executeLudiiTrial(
                        requestForWorkloadProfile(
                            profile,
                            "${profile.id}-simultaneous-failure-$trialIndex",
                            6_202_614_00L + trialIndex,
                        ),
                    )
                }

            try {
                check(allConcurrentTrialsEnteredAgents.await(30, TimeUnit.SECONDS)) {
                    "All concurrent failure candidates did not reach the same-JVM barrier."
                }
                service.snapshot().activeSlotCount shouldBe countOfConcurrentTrials
                releaseTrials.countDown()

                responses.forEach { response ->
                    response.get(60, TimeUnit.SECONDS).outcome.let { outcome ->
                        (outcome is OutcomeOfLudiiTrialExecution.Failed) shouldBe true
                    }
                }
                failedGames.size shouldBe countOfConcurrentTrials
                service.snapshot().activeSlotCount shouldBe 0

                service
                    .executeLudiiTrial(
                        requestForWorkloadProfile(profile, "${profile.id}-after-simultaneous-failures", 6_202_614_99L),
                    ).get(60, TimeUnit.SECONDS)
                    .outcome
                    .requireUsableResult(profile.id, "Trial after simultaneous failures")
                service.snapshot().activeSlotCount shouldBe 0
                mctsObservations shouldHaveSize 0
                pools shouldHaveSize 0
            } finally {
                releaseTrials.countDown()
                service.shutdown() shouldBe true
            }
        }

        test("isolates cancellation across eight overlapping real-agent Trials for every UCT matchup") {
            ProfilesOfLudiiWorkloads.all
                .filter { profile ->
                    profile.agentNamesByPlayer.any { it == "UCT" }
                }.forEachIndexed { index, profile ->
                    val countOfConcurrentTrials = 8
                    val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
                    val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
                    val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
                    val pools = ConcurrentLinkedQueue<ExecutorService>()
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
                                    allConcurrentTrialsEnteredAgents = allTrialsEnteredAgents,
                                    releaseTrials = releaseTrials,
                                )
                            },
                        )
                    executor.enablePreparedWorkloadProfilesForCertification()
                    val service =
                        ImplementationOfLudiiSimulationService(
                            executor,
                            experimentalParallelism = countOfConcurrentTrials,
                        )
                    val responses =
                        (0 until countOfConcurrentTrials).map { trialIndex ->
                            service.executeLudiiTrial(
                                requestForWorkloadProfile(
                                    profile,
                                    "${profile.id}-cancel-isolation-$trialIndex",
                                    6_202_612_70L + index * countOfConcurrentTrials + trialIndex,
                                ),
                            )
                        }

                    try {
                        check(allTrialsEnteredAgents.await(30, TimeUnit.SECONDS)) {
                            "${profile.id} did not reach the eight-Trial cancellation-isolation barrier."
                        }
                        service.snapshot().activeSlotCount shouldBe countOfConcurrentTrials
                        responses.first().cancel(true) shouldBe true
                        releaseTrials.countDown()
                        responses.first().isCancelled shouldBe true
                        responses.drop(1).forEachIndexed { survivorIndex, response ->
                            response.get(90, TimeUnit.SECONDS).outcome.requireUsableResult(
                                profile.id,
                                "survivor Trial $survivorIndex after sibling cancellation",
                            )
                        }
                        service.shutdown() shouldBe true
                        service.snapshot().activeSlotCount shouldBe 0
                        val uctAgentsPerTrial = profile.agentNamesByPlayer.count { it == "UCT" }
                        val expectedUctAgentsInSurvivors =
                            uctAgentsPerTrial * (countOfConcurrentTrials - 1)
                        val maximumUctAgentCount = uctAgentsPerTrial * countOfConcurrentTrials
                        (mctsObservations.size >= expectedUctAgentsInSurvivors) shouldBe true
                        (mctsObservations.size <= maximumUctAgentCount) shouldBe true
                        identityCount(mctsObservations.map(ObservationOfMctsAgent::agent)) shouldBe
                            mctsObservations.size
                        identityCount(mctsObservations.map(ObservationOfMctsAgent::searchTree)) shouldBe
                            mctsObservations.size
                        mctsObservations.all(ObservationOfMctsAgent::usesSeededContextCopies) shouldBe true
                        val observedUctPools = mctsObservations.map(ObservationOfMctsAgent::threadPool)
                        identityCount(observedUctPools) shouldBe mctsObservations.size
                        observedUctPools.forEach { observedPool ->
                            pools.any { capturedPool -> capturedPool === observedPool } shouldBe true
                        }
                        identityCount(pools.toList()) shouldBe pools.size
                        (pools.size >= expectedUctAgentsInSurvivors) shouldBe true
                        (pools.size <= maximumUctAgentCount) shouldBe true
                        pools.forEach { pool -> pool.awaitTermination(5, TimeUnit.SECONDS) shouldBe true }
                    } finally {
                        releaseTrials.countDown()
                        service.shutdown() shouldBe true
                    }
                }
        }
    })
