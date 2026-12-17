package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/** Catalogue, fixture, and production-executor contract checks for the workload matrix. */
class IntegrationTestOfLudiiWorkloadMatrix :
    FunSpec({
        test("catalogue covers both games and all ordered Random/UCT seatings") {
            ProfilesOfLudiiWorkloads.all shouldHaveSize 8
            ProfilesOfLudiiWorkloads.all
                .map(ProfileOfLudiiWorkload::maximumConcurrentTrials) shouldBe
                List(8) { 8 }
            ProfilesOfLudiiWorkloads.all
                .map(ProfileOfLudiiWorkload::certificationMaximumConcurrentTrials) shouldBe
                List(8) { 16 }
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
            ProfilesOfLudiiWorkloads.all.count { it.status == "verified" } shouldBe 8
            ProfilesOfLudiiWorkloads.all.count { it.status == "prepared" } shouldBe 0
            ProfilesOfLudiiWorkloads.all.forEach { profile ->
                val expectedMemoryKind =
                    if (profile.agentNamesByPlayer.all { it == "Random" }) {
                        listOf("random-only")
                    } else {
                        listOf("uct-containing")
                    }
                profile.memoryCalibrationKinds shouldBe expectedMemoryKind
            }
        }

        test("benchmark catalogue keeps prepared workload copies unverified") {
            val verifiedProfile = ProfilesOfLudiiWorkloads.all.first()
            val preparedProfile = verifiedProfile.copy(status = "prepared")
            val request = requestForWorkloadProfile(preparedProfile, "prepared-profile-exclusive", 6_202_612_14L)

            preparedProfile.matches(request) shouldBe false
            preparedProfile.matchesForCertification(request) shouldBe true
        }

        test("benchmark catalogue recognizes only explicitly registered deep UCT/UCT settings") {
            val profile =
                ProfilesOfLudiiWorkloads.all.first {
                    it.gameName == "Connect Four" && it.agentNamesByPlayer == listOf("UCT", "UCT")
                }
            val canonical = requestForWorkloadProfile(profile, "deep-uct-allowlist", 2026121601L)
            val deepRequest =
                canonical.copy(
                    assignments =
                        canonical.assignments.map { assignment ->
                            assignment.copy(
                                configuration =
                                    assignment.configuration.copy(
                                        maxSecondsPerMove = 8.0,
                                        maxIterationsPerMove = 256,
                                        maxSearchDepthPerMove = null,
                                    ),
                            )
                        },
                )
            profile.matches(deepRequest) shouldBe false
            profile
                .copy(
                    approvedUctSearchProfiles =
                        listOf(
                            ApprovedUctSearchProfileOfLudiiWorkload(
                                profileId = "approved-deep-uct-test",
                                maxSecondsPerMove = 8.0,
                                maxIterationsPerMove = 256,
                                maxSearchDepthPerMove = null,
                            ),
                        ),
                ).matches(deepRequest) shouldBe true
            profile
                .copy(
                    approvedUctSearchProfiles =
                        listOf(
                            ApprovedUctSearchProfileOfLudiiWorkload(
                                profileId = "approved-deep-uct-test",
                                maxSecondsPerMove = 8.0,
                                maxIterationsPerMove = 256,
                                maxSearchDepthPerMove = null,
                            ),
                        ),
                ).matches(
                    deepRequest.copy(
                        assignments =
                            deepRequest.assignments.map { assignment ->
                                assignment.copy(
                                    configuration = assignment.configuration.copy(maxIterationsPerMove = 257),
                                )
                            },
                    ),
                ) shouldBe false
        }

        test("executes every workload profile through the production Trial executor") {
            ProfilesOfLudiiWorkloads.all.forEachIndexed { index, profile ->
                val outcome =
                    ExecutorOfLudiiTrial(LoaderOfLudiiGame())
                        .execute(
                            requestForWorkloadProfile(profile, "single-${profile.id}", 6_202_612_15L + index),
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

        test("unlisted UCT workloads overlap without benchmark approval") {
            val profile =
                ProfilesOfLudiiWorkloads.all.first {
                    it.gameName == "Connect Four" && it.agentNamesByPlayer == listOf("UCT", "UCT")
                }
            val canonical = requestForWorkloadProfile(profile, "unlisted-uct", 101L)
            val unlistedRequest = canonical.copy(contentOfSource = "${canonical.contentOfSource}\n")
            val releaseFirstPlayback = CountDownLatch(1)
            val playbackArrivalCount = AtomicInteger(0)
            val simultaneousPlaybackObserved = AtomicInteger(0)
            val observer =
                object : ObserverOfLudiiTrialExecution {
                    override fun record(
                        phase: PhaseOfLudiiTrialExecution,
                        durationNanoseconds: Long,
                    ) = Unit

                    override fun phaseStarted(phase: PhaseOfLudiiTrialExecution) {
                        if (phase == PhaseOfLudiiTrialExecution.PLAYBACK) {
                            val arrival = playbackArrivalCount.incrementAndGet()
                            if (arrival == 1) {
                                // Hold the first real UCT Trial in playback until the second
                                // Trial reaches the same phase. A generous bound absorbs cold
                                // agent initialization without confusing startup latency with
                                // a concurrency failure.
                                releaseFirstPlayback.await(60, TimeUnit.SECONDS)
                            } else if (arrival == 2) {
                                simultaneousPlaybackObserved.incrementAndGet()
                                releaseFirstPlayback.countDown()
                            }
                        }
                    }
                }

            profile.matches(unlistedRequest) shouldBe false
            ExecutorOfLudiiTrial(
                LoaderOfLudiiGame(),
                allowSameJvmConcurrentTrials = true,
            ).supportsSameJvmConcurrency() shouldBe true
            ExecutorOfLudiiTrial(
                LoaderOfLudiiGame(),
                allowSameJvmConcurrentTrials = false,
            ).supportsSameJvmConcurrency() shouldBe false

            val executor =
                ExecutorOfLudiiTrial(
                    LoaderOfLudiiGame(),
                    observer = observer,
                    allowSameJvmConcurrentTrials = true,
                )
            val service = ImplementationOfLudiiSimulationService(executor, resourceAdmittedParallelism = 2)
            val first = service.executeLudiiTrial(unlistedRequest)
            val second =
                service.executeLudiiTrial(
                    unlistedRequest.copy(
                        idOfSimulation = "unlisted-uct-second",
                        idOfTrial = "unlisted-uct-second",
                        seedOfGame = 202L,
                    ),
                )

            try {
                first
                    .get(90, TimeUnit.SECONDS)
                    .outcome
                    .let { it is OutcomeOfLudiiTrialExecution.Completed } shouldBe true
                second
                    .get(90, TimeUnit.SECONDS)
                    .outcome
                    .let { it is OutcomeOfLudiiTrialExecution.Completed } shouldBe true
                simultaneousPlaybackObserved.get() shouldBe 1
                service.snapshot().activeSlotCount shouldBe 0
            } finally {
                releaseFirstPlayback.countDown()
                service.shutdown() shouldBe true
            }
        }

        test("requires an explicitly resource-enabled runtime before composing a multi-slot service") {
            shouldThrow<IllegalArgumentException> {
                ImplementationOfLudiiSimulationService(
                    ExecutorOfLudiiTrial(LoaderOfLudiiGame()),
                    resourceAdmittedParallelism = 2,
                )
            }
        }
    })
