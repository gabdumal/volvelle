package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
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

/** Same-JVM overlap and mutable-state isolation acceptance for every catalogue workload. */
class IntegrationTestOfLudiiWorkloadConcurrency :
    FunSpec({
        test("overlaps four independent real Random and UCT Trials for every reviewed profile in one JVM") {
            ProfilesOfLudiiWorkloads.all.forEachIndexed { index, profile ->
                val countOfConcurrentTrials = 4
                val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
                val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
                val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
                val pools = ConcurrentLinkedQueue<ExecutorService>()
                val createdAgents = ConcurrentLinkedQueue<WorkloadProbeAgent>()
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
                            ).also(createdAgents::add)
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
                        val trialRequest =
                            requestForWorkloadProfile(
                                profile,
                                "${profile.id}-four-way-$trialIndex",
                                6_202_612_30L + index * 10L + trialIndex,
                            )
                        executor.isEligibleForSameJvmConcurrency(trialRequest) shouldBe true
                        service.executeLudiiTrial(trialRequest)
                    }

                try {
                    check(allConcurrentTrialsEnteredAgents.await(30, TimeUnit.SECONDS)) {
                        "${profile.id} did not overlap four real Trial executions in one JVM."
                    }
                    service.snapshot().activeSlotCount shouldBe countOfConcurrentTrials
                    service.snapshot().capacity shouldBe countOfConcurrentTrials
                    service
                        .executeLudiiTrial(
                            requestForWorkloadProfile(
                                profile,
                                "${profile.id}-four-way-over-capacity",
                                6_202_612_99L + index,
                            ),
                        ).isCompletedExceptionally shouldBe true
                    releaseTrials.countDown()

                    responses.forEachIndexed { trialIndex, response ->
                        response
                            .get(90, TimeUnit.SECONDS)
                            .outcome
                            .requireUsableResult(profile.id, "four-way Trial $trialIndex")
                    }
                    service.snapshot().activeSlotCount shouldBe 0

                    val observedTrials = observations.toList()
                    observedTrials shouldHaveSize countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::game)) shouldBe countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::context)) shouldBe
                        countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::trial)) shouldBe
                        countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::contextRandom)) shouldBe
                        countOfConcurrentTrials
                    observedTrials.map(ObservationOfWorkloadTrial::firstValueFromSeededGameRng).toSet().size shouldBe
                        countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::executionThread)) shouldBe
                        countOfConcurrentTrials
                    createdAgents shouldHaveSize countOfConcurrentTrials * 2
                    identityCount(createdAgents.toList()) shouldBe countOfConcurrentTrials * 2
                    identityCount(createdAgents.map(WorkloadProbeAgent::delegate)) shouldBe countOfConcurrentTrials * 2

                    val expectedUctAgents = profile.agentNamesByPlayer.count { it == "UCT" } * countOfConcurrentTrials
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

        test("overlaps eight independent real Trials for every workload without sharing mutable Ludii state") {
            ProfilesOfLudiiWorkloads.all.forEachIndexed { profileIndex, profile ->
                val countOfConcurrentTrials = 8
                val observedGames = Collections.newSetFromMap(IdentityHashMap<game.Game, Boolean>())
                val observations = ConcurrentLinkedQueue<ObservationOfWorkloadTrial>()
                val mctsObservations = ConcurrentLinkedQueue<ObservationOfMctsAgent>()
                val pools = ConcurrentLinkedQueue<ExecutorService>()
                val createdAgents = ConcurrentLinkedQueue<WorkloadProbeAgent>()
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
                            ).also(createdAgents::add)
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
                        val trialRequest =
                            requestForWorkloadProfile(
                                profile,
                                "${profile.id}-eight-way-$trialIndex",
                                6_202_613_00L + profileIndex * 100L + trialIndex,
                            )
                        executor.isEligibleForSameJvmConcurrency(trialRequest) shouldBe true
                        service.executeLudiiTrial(trialRequest)
                    }

                try {
                    check(allConcurrentTrialsEnteredAgents.await(60, TimeUnit.SECONDS)) {
                        "${profile.id}: all eight real Trial executions did not overlap in the same JVM."
                    }
                    service.snapshot().activeSlotCount shouldBe countOfConcurrentTrials
                    service.snapshot().capacity shouldBe countOfConcurrentTrials
                    service
                        .executeLudiiTrial(
                            requestForWorkloadProfile(
                                profile,
                                "${profile.id}-eight-way-over-capacity",
                                6_202_613_99L + profileIndex,
                            ),
                        ).isCompletedExceptionally shouldBe true
                    releaseTrials.countDown()

                    responses.forEachIndexed { trialIndex, response ->
                        response
                            .get(180, TimeUnit.SECONDS)
                            .outcome
                            .requireUsableResult(profile.id, "eight-way Trial $trialIndex")
                    }
                    service.snapshot().activeSlotCount shouldBe 0

                    val observedTrials = observations.toList()
                    observedTrials shouldHaveSize countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::game)) shouldBe
                        countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::context)) shouldBe
                        countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::trial)) shouldBe
                        countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::contextRandom)) shouldBe
                        countOfConcurrentTrials
                    observedTrials.map(ObservationOfWorkloadTrial::firstValueFromSeededGameRng).toSet().size shouldBe
                        countOfConcurrentTrials
                    identityCount(observedTrials.map(ObservationOfWorkloadTrial::executionThread)) shouldBe
                        countOfConcurrentTrials
                    createdAgents shouldHaveSize countOfConcurrentTrials * 2
                    identityCount(createdAgents.toList()) shouldBe countOfConcurrentTrials * 2
                    identityCount(createdAgents.map(WorkloadProbeAgent::delegate)) shouldBe countOfConcurrentTrials * 2

                    val expectedUctAgents = profile.agentNamesByPlayer.count { it == "UCT" } * countOfConcurrentTrials
                    mctsObservations.size shouldBe expectedUctAgents
                    identityCount(mctsObservations.map(ObservationOfMctsAgent::agent)) shouldBe mctsObservations.size
                    identityCount(mctsObservations.map(ObservationOfMctsAgent::searchTree)) shouldBe
                        mctsObservations.size
                    mctsObservations.all(ObservationOfMctsAgent::usesSeededContextCopies) shouldBe true
                    mctsObservations.map(ObservationOfMctsAgent::numberOfInternalThreads).toSet().let { threadCounts ->
                        if (expectedUctAgents > 0) threadCounts shouldBe setOf(1)
                    }
                    pools shouldHaveSize expectedUctAgents
                    pools.forEach { pool -> pool.awaitTermination(10, TimeUnit.SECONDS) shouldBe true }

                    service
                        .executeLudiiTrial(
                            requestForWorkloadProfile(
                                profile,
                                "${profile.id}-eight-way-slot-reuse",
                                6_202_613_10L + profileIndex,
                            ),
                        ).get(180, TimeUnit.SECONDS)
                        .outcome
                        .requireUsableResult(profile.id, "reused Trial slot")
                    service.snapshot().activeSlotCount shouldBe 0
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
    })
