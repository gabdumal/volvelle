package com.gabdumal.volvelle.diagnostics.ludii

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe

private const val SEED_BASE_FOR_TESTS = 20_261_213L
private const val WARMUP_TRIAL_COUNT_FOR_TESTS = 3
private const val FIXED_TRIAL_COUNT_FOR_TESTS = 120

class TestOfLudiiBaselineBenchmark :
    FunSpec({
        test("assigns distinct seeds to warm-up and measured Trials") {
            val workerCount = 4
            val warmupSeeds =
                (0 until workerCount).flatMap { workerIndex ->
                    (0 until WARMUP_TRIAL_COUNT_FOR_TESTS).map { warmupIndex ->
                        seedOfTrialInBaseline(
                            seedBase = SEED_BASE_FOR_TESTS,
                            globalTrialIndex = null,
                            workerIndex = workerIndex,
                            warmupIndex = warmupIndex,
                            warmupTrials = WARMUP_TRIAL_COUNT_FOR_TESTS,
                        )
                    }
                }
            val measuredSeeds =
                (0 until FIXED_TRIAL_COUNT_FOR_TESTS).map { globalTrialIndex ->
                    seedOfTrialInBaseline(
                        seedBase = SEED_BASE_FOR_TESTS,
                        globalTrialIndex = globalTrialIndex.toLong(),
                        workerIndex = 0,
                        warmupIndex = null,
                        warmupTrials = WARMUP_TRIAL_COUNT_FOR_TESTS,
                    )
                }

            (warmupSeeds + measuredSeeds).toSet() shouldHaveSize warmupSeeds.size + measuredSeeds.size
        }

        test("fixed-work Trial identities and seeds remain stable as worker count changes") {
            val assignmentsByWorkerCount =
                listOf(1, 2, 4, 8).map { workerCount ->
                    (0 until workerCount)
                        .flatMap { workerIndex ->
                            (
                                0 until
                                    trialCountForFixedWork(
                                        FIXED_TRIAL_COUNT_FOR_TESTS,
                                        workerCount,
                                        workerIndex,
                                    )
                            ).map { localTrialIndex ->
                                globalTrialIndexForFixedWork(workerIndex, localTrialIndex, workerCount)
                            }
                        }.sorted()
                }

            val distinctAssignments = assignmentsByWorkerCount.distinct()
            distinctAssignments.shouldHaveSize(1)
            distinctAssignments.single() shouldBe (0 until FIXED_TRIAL_COUNT_FOR_TESTS).toList()
        }

        test("fixed-work seed assignment is independent of process scheduling") {
            val seedsByWorkerCount =
                listOf(1, 2, 4, 8).map { workerCount ->
                    (0 until workerCount)
                        .flatMap { workerIndex ->
                            (
                                0 until
                                    trialCountForFixedWork(
                                        FIXED_TRIAL_COUNT_FOR_TESTS,
                                        workerCount,
                                        workerIndex,
                                    )
                            ).map { localTrialIndex ->
                                val globalTrialIndex =
                                    globalTrialIndexForFixedWork(workerIndex, localTrialIndex, workerCount)
                                seedOfTrialInBaseline(
                                    seedBase = SEED_BASE_FOR_TESTS,
                                    globalTrialIndex = globalTrialIndex.toLong(),
                                    workerIndex = workerIndex,
                                    warmupIndex = null,
                                    warmupTrials = WARMUP_TRIAL_COUNT_FOR_TESTS,
                                )
                            }
                        }.sorted()
                }

            seedsByWorkerCount.distinct().shouldHaveSize(1)
        }

        test("fixed-work distribution assigns every Trial exactly once") {
            val workerCount = 7
            val totalTrials = 103
            val assignments =
                (0 until workerCount).flatMap { workerIndex ->
                    (0 until trialCountForFixedWork(totalTrials, workerCount, workerIndex)).map { localTrialIndex ->
                        globalTrialIndexForFixedWork(workerIndex, localTrialIndex, workerCount)
                    }
                }

            assignments shouldHaveSize totalTrials
            assignments.toSet() shouldBe (0 until totalTrials).toSet()
        }

        test("rejects invalid fixed-work distributions") {
            val failure =
                runCatching { trialCountForFixedWork(totalTrials = 2, workerCount = 4, workerIndex = 0) }
                    .exceptionOrNull()

            failure?.message shouldBe "totalTrials must be at least workerCount."
        }
    })
