package com.gabdumal.volvelle.service.runtime

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout

class TestOfLudiiRuntimeAdmission :
    FunSpec({
        test("bounds concurrent Trial leases by runtime capacity") {
            val admission = AdmissionOfLudiiRuntime(maximumCountOfTrialSlots = 2)
            val releaseFirst = CompletableDeferred<Unit>()
            val releaseSecond = CompletableDeferred<Unit>()
            val firstEntered = CompletableDeferred<Unit>()
            val secondEntered = CompletableDeferred<Unit>()
            var thirdEntered = false

            runBlocking {
                val first =
                    async {
                        admission.withTrialLease {
                            firstEntered.complete(Unit)
                            releaseFirst.await()
                        }
                    }
                val second =
                    async {
                        admission.withTrialLease {
                            secondEntered.complete(Unit)
                            releaseSecond.await()
                        }
                    }
                firstEntered.await()
                secondEntered.await()
                val third =
                    async {
                        admission.withTrialLease {
                            thirdEntered = true
                        }
                    }

                admission.snapshot().countOfActiveTrials shouldBe 2
                thirdEntered shouldBe false
                releaseFirst.complete(Unit)
                third.await()
                releaseSecond.complete(Unit)
                first.await()
                second.await()
            }
        }

        test("an exclusive operation drains Trials and blocks later Trial admission") {
            val admission = AdmissionOfLudiiRuntime(maximumCountOfTrialSlots = 2)
            val firstTrialEntered = CompletableDeferred<Unit>()
            val releaseFirstTrial = CompletableDeferred<Unit>()
            val exclusiveEntered = CompletableDeferred<Unit>()
            val releaseExclusive = CompletableDeferred<Unit>()
            val laterTrialEntered = CompletableDeferred<Unit>()

            runBlocking {
                val firstTrial =
                    async {
                        admission.withTrialLease {
                            firstTrialEntered.complete(Unit)
                            releaseFirstTrial.await()
                        }
                    }
                firstTrialEntered.await()

                val exclusive =
                    async {
                        admission.withExclusiveLease {
                            exclusiveEntered.complete(Unit)
                            releaseExclusive.await()
                        }
                    }
                withTimeout(5_000) {
                    while (admission.snapshot().countOfWaitingOperations == 0) delay(1)
                }

                val laterTrial =
                    async {
                        admission.withTrialLease {
                            laterTrialEntered.complete(Unit)
                        }
                    }

                releaseFirstTrial.complete(Unit)
                exclusiveEntered.await()
                admission.snapshot().hasActiveExclusiveOperation shouldBe true
                laterTrialEntered.isCompleted shouldBe false

                releaseExclusive.complete(Unit)
                laterTrialEntered.await()
                firstTrial.await()
                exclusive.await()
                laterTrial.await()
            }
        }

        test("a queued exclusive operation cannot be starved by later Trials") {
            val admission = AdmissionOfLudiiRuntime(maximumCountOfTrialSlots = 1)
            val releaseInitialTrial = CompletableDeferred<Unit>()
            val initialTrialEntered = CompletableDeferred<Unit>()
            val exclusiveEntered = CompletableDeferred<Unit>()
            val releaseExclusive = CompletableDeferred<Unit>()
            val laterTrialEntered = CompletableDeferred<Unit>()

            runBlocking {
                val initialTrial =
                    async {
                        admission.withTrialLease {
                            initialTrialEntered.complete(Unit)
                            releaseInitialTrial.await()
                        }
                    }
                initialTrialEntered.await()
                val exclusive =
                    async {
                        admission.withExclusiveLease {
                            exclusiveEntered.complete(Unit)
                            releaseExclusive.await()
                        }
                    }
                withTimeout(5_000) {
                    while (admission.snapshot().countOfWaitingOperations < 1) delay(1)
                }
                val laterTrial =
                    async {
                        admission.withTrialLease {
                            laterTrialEntered.complete(Unit)
                        }
                    }

                releaseInitialTrial.complete(Unit)
                exclusiveEntered.await()
                laterTrialEntered.isCompleted shouldBe false
                releaseExclusive.complete(Unit)
                laterTrialEntered.await()
                initialTrial.await()
                exclusive.await()
                laterTrial.await()
            }
        }
    })
