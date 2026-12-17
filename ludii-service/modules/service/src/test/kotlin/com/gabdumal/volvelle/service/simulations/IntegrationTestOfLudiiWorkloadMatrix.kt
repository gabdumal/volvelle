package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import java.util.concurrent.TimeUnit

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

        test("prepared copies remain exclusive outside certification mode") {
            val verifiedProfile = ProfilesOfLudiiWorkloads.all.first()
            val preparedProfile = verifiedProfile.copy(status = "prepared")
            val request = requestForWorkloadProfile(preparedProfile, "prepared-profile-exclusive", 6_202_612_14L)

            preparedProfile.matches(request) shouldBe false
            preparedProfile.matchesForCertification(request) shouldBe true
        }

        test("only catalogue-approved deep UCT/UCT settings retain same-JVM concurrency") {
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

        test("rejects option, source, limit, and agent-configuration drift from the matrix") {
            val profile =
                ProfilesOfLudiiWorkloads.all.first {
                    it.gameName == "Connect Four" && it.agentNamesByPlayer == listOf("Random", "UCT")
                }
            val source = sourceForWorkloadProfile(profile)
            val executor = ExecutorOfLudiiTrial(LoaderOfLudiiGame(), allowExperimentalConcurrentWorkloads = true)
            executor.enablePreparedWorkloadProfilesForCertification()
            val canonical = requestForWorkloadProfile(profile, "canonical", 101L)

            executor.isEligibleForSameJvmConcurrency(canonical) shouldBe true
            profile.copy(concurrencyPolicy = "exclusive").matchesForCertification(canonical) shouldBe false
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
