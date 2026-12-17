package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import java.nio.file.Files
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.nanoseconds
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class TestOfLudiiSimulationService :
    FunSpec({
        test("keeps the production runtime at exactly one Trial slot") {
            val service =
                ImplementationOfLudiiSimulationService(
                    ExecutorOfLudiiTrial(LoaderOfLudiiGame()),
                )

            runTest {
                service.snapshot().capacity shouldBe 1
                service.shutdown() shouldBe true
            }
        }

        test("rejects requests beyond one admitted execution slot") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val service =
                    service(
                        parallelism = 1,
                        dispatcher = dispatcher,
                        execute = { _, _ ->
                            delay(1.seconds)
                            response("completed")
                        },
                    )

                val accepted = service.executeLudiiTrial(request("trial-one"))
                val rejected = service.executeLudiiTrial(request("trial-two"))

                service.snapshot().activeRequestIds shouldBe setOf("trial-one")
                service.snapshot().activeSlotCount shouldBe 1
                rejected.isCompletedExceptionally shouldBe true

                advanceUntilIdle()
                accepted.isDone shouldBe true
                service.snapshot().activeSlotCount shouldBe 0
                service.shutdown() shouldBe true
            }
        }

        test("runs non-shareable requests exclusively after shared work drains") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val service =
                    service(
                        parallelism = 2,
                        dispatcher = dispatcher,
                        execute = { request, _ ->
                            delay(1.seconds)
                            response(request.idOfTrial)
                        },
                        isConcurrentExecutionEligible = { request ->
                            request.idOfTrial.startsWith("shared-")
                        },
                    )

                val shared = service.executeLudiiTrial(request("shared-one"))
                runCurrent()
                val exclusiveWhileSharedIsActive = service.executeLudiiTrial(request("exclusive-one"))
                exclusiveWhileSharedIsActive.isCompletedExceptionally shouldBe true

                advanceUntilIdle()
                shared.get().outcome shouldBe OutcomeOfLudiiTrialExecution.Failed("shared-one")

                val exclusiveAfterDrain = service.executeLudiiTrial(request("exclusive-one"))
                advanceUntilIdle()
                exclusiveAfterDrain.get().outcome shouldBe OutcomeOfLudiiTrialExecution.Failed("exclusive-one")
                service.snapshot().activeSlotCount shouldBe 0
                service.shutdown() shouldBe true
            }
        }

        test("releases exclusive admission before completing the RPC future") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                var exclusiveResponse: CompletableFuture<ResponseOfLudiiTrialExecution>? = null
                val completionCallbackRan = CompletableDeferred<Unit>()
                val service =
                    service(
                        parallelism = 2,
                        dispatcher = dispatcher,
                        execute = { request, _ ->
                            delay(if (request.idOfTrial == "shared-one") 1.seconds else 2.seconds)
                            response(request.idOfTrial)
                        },
                        isConcurrentExecutionEligible = { request ->
                            request.idOfTrial.startsWith("shared-")
                        },
                    )

                service.executeLudiiTrial(request("shared-one"))
                val lastSharedResponse = service.executeLudiiTrial(request("shared-two"))
                lastSharedResponse.whenComplete { _, _ ->
                    exclusiveResponse = service.executeLudiiTrial(request("exclusive-after-drain"))
                    completionCallbackRan.complete(Unit)
                }

                advanceUntilIdle()

                completionCallbackRan.isCompleted shouldBe true
                val acceptedExclusiveResponse = requireNotNull(exclusiveResponse)
                acceptedExclusiveResponse.isCompletedExceptionally shouldBe false
                acceptedExclusiveResponse.get().outcome shouldBe
                    OutcomeOfLudiiTrialExecution.Failed("exclusive-after-drain")
                service.snapshot().activeSlotCount shouldBe 0
                service.shutdown() shouldBe true
            }
        }

        test("rejects duplicate in-flight Trial identifiers") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val service =
                    service(
                        parallelism = 1,
                        dispatcher = dispatcher,
                        execute = { _, _ ->
                            delay(1.seconds)
                            response("completed")
                        },
                    )

                val accepted = service.executeLudiiTrial(request("same-trial"))
                val duplicate = service.executeLudiiTrial(request("same-trial"))

                duplicate.isCompletedExceptionally shouldBe true
                service.snapshot().activeRequestIds shouldBe setOf("same-trial")
                advanceUntilIdle()
                accepted.isDone shouldBe true
                service.shutdown() shouldBe true
            }
        }

        test("atomically admits at most one request when callers race") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val service =
                    service(
                        parallelism = 1,
                        dispatcher = dispatcher,
                        execute = { _, _ ->
                            delay(1.seconds)
                            response("completed")
                        },
                    )
                val callerCount = 16
                val callers = Executors.newFixedThreadPool(callerCount)
                val start = CountDownLatch(1)

                try {
                    val submitted =
                        (0 until callerCount).map { index ->
                            callers.submit<CompletableFuture<ResponseOfLudiiTrialExecution>> {
                                start.await()
                                service.executeLudiiTrial(request("trial-$index"))
                            }
                        }
                    start.countDown()
                    val responses = submitted.map { it.get(5, TimeUnit.SECONDS) }

                    responses.count { response -> !response.isCompletedExceptionally } shouldBe 1
                    service.snapshot().activeSlotCount shouldBe 1
                    responses.filter { response -> !response.isCompletedExceptionally }.forEach { future ->
                        future.cancel(true)
                    }
                    runCurrent()
                    service.snapshot().activeSlotCount shouldBe 0
                    service.shutdown() shouldBe true
                } finally {
                    callers.shutdownNow()
                }
            }
        }

        test("isolates a failed Trial from its sibling coroutine") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val service =
                    service(
                        parallelism = 2,
                        dispatcher = dispatcher,
                        execute = { request, _ ->
                            delay(10.milliseconds)
                            if (request.idOfTrial == "fails") {
                                throw IllegalStateException("Controlled Trial failure.")
                            }
                            response("succeeded")
                        },
                    )

                val failed = service.executeLudiiTrial(request("fails"))
                val succeeded = service.executeLudiiTrial(request("succeeds"))
                advanceUntilIdle()

                failed.isCompletedExceptionally shouldBe true
                succeeded.get().outcome shouldBe OutcomeOfLudiiTrialExecution.Failed("succeeded")
                service.snapshot().activeSlotCount shouldBe 0
                service.shutdown() shouldBe true
            }
        }

        test("cancelling one concurrent Trial leaves its sibling running") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val cancelledTrialStarted = CompletableDeferred<Unit>()
                val siblingTrialStarted = CompletableDeferred<Unit>()
                val releaseSibling = CompletableDeferred<Unit>()
                val service =
                    service(
                        parallelism = 2,
                        dispatcher = dispatcher,
                        execute = { request, checkpoint ->
                            if (request.idOfTrial == "cancelled") {
                                cancelledTrialStarted.complete(Unit)
                                awaitCancellation()
                            } else {
                                siblingTrialStarted.complete(Unit)
                                releaseSibling.await()
                                checkpoint()
                                response("sibling-completed")
                            }
                        },
                    )

                val cancelled = service.executeLudiiTrial(request("cancelled"))
                val sibling = service.executeLudiiTrial(request("sibling"))
                runCurrent()

                cancelledTrialStarted.isCompleted shouldBe true
                siblingTrialStarted.isCompleted shouldBe true
                cancelled.cancel(true)
                runCurrent()

                cancelled.isCancelled shouldBe true
                service.snapshot().activeRequestIds shouldBe setOf("sibling")
                releaseSibling.complete(Unit)
                advanceUntilIdle()
                sibling.get().outcome shouldBe OutcomeOfLudiiTrialExecution.Failed("sibling-completed")
                service.snapshot().activeSlotCount shouldBe 0
                service.shutdown() shouldBe true
            }
        }

        test("cancelling the RPC future cancels its coroutine and releases its slot") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val service =
                    service(
                        parallelism = 1,
                        dispatcher = dispatcher,
                        execute = { _, checkpoint ->
                            delay(1.seconds)
                            checkpoint()
                            response("unreachable")
                        },
                    )
                val response = service.executeLudiiTrial(request("cancelled"))

                runCurrent()
                response.cancel(true)
                runCurrent()

                response.isCancelled shouldBe true
                service.snapshot().activeSlotCount shouldBe 0
                service.shutdown() shouldBe true
            }
        }

        test("shutdown stops admission and drains accepted work") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val service =
                    service(
                        parallelism = 1,
                        dispatcher = dispatcher,
                        execute = { _, _ ->
                            delay(10.milliseconds)
                            response("drained")
                        },
                    )
                val accepted = service.executeLudiiTrial(request("drained"))
                val shutdown = CoroutineScope(dispatcher).launch { service.shutdown() }

                runCurrent()
                service.snapshot().acceptingRequests shouldBe false
                val rejected = service.executeLudiiTrial(request("after-shutdown"))
                rejected.isCompletedExceptionally shouldBe true
                advanceUntilIdle()

                shutdown.join()
                accepted.isDone shouldBe true
                service.snapshot().activeSlotCount shouldBe 0
                service.shutdown() shouldBe true
            }
        }

        test("shutdown drains 8/12/16 accepted Trial slots and releases every lease exactly once") {
            listOf(8, 12, 16).forEach { countOfTrialSlots ->
                val traceDirectory = Files.createTempDirectory("volvelle-service-shutdown-$countOfTrialSlots-")
                val tracer = TracerOfLudiiRuntime(traceDirectory)
                runTest {
                    val dispatcher = StandardTestDispatcher(testScheduler)
                    val allTrialsStarted = CompletableDeferred<Unit>()
                    val releaseTrials = CompletableDeferred<Unit>()
                    var startedTrials = 0
                    val service =
                        service(
                            parallelism = countOfTrialSlots,
                            dispatcher = dispatcher,
                            tracerForTesting = tracer,
                            execute = { _, _ ->
                                startedTrials += 1
                                if (startedTrials == countOfTrialSlots) {
                                    allTrialsStarted.complete(Unit)
                                }
                                releaseTrials.await()
                                response("drained")
                            },
                        )

                    val acceptedRequestIds =
                        (0 until countOfTrialSlots).map { index -> "shutdown-$countOfTrialSlots-way-$index" }
                    val accepted = acceptedRequestIds.map { requestId -> service.executeLudiiTrial(request(requestId)) }
                    runCurrent()

                    allTrialsStarted.isCompleted shouldBe true
                    service.snapshot().activeSlotCount shouldBe countOfTrialSlots

                    val shutdown = launch { service.shutdown() }
                    runCurrent()

                    service.snapshot().acceptingRequests shouldBe false
                    shutdown.isCompleted shouldBe false
                    val rejectedAfterShutdown =
                        service.executeLudiiTrial(request("after-$countOfTrialSlots-way-shutdown"))
                    rejectedAfterShutdown.isCompletedExceptionally shouldBe true

                    releaseTrials.complete(Unit)
                    advanceUntilIdle()
                    shutdown.join()

                    accepted.all { it.isDone } shouldBe true
                    service.snapshot().activeSlotCount shouldBe 0
                    service.shutdown() shouldBe true
                    assertExactlyOneSlotRelease(traceDirectory, acceptedRequestIds)
                }
            }
        }

        test("shutdown cancels remaining cooperative work after its drain deadline") {
            runTest {
                val dispatcher = StandardTestDispatcher(testScheduler)
                val service =
                    service(
                        parallelism = 1,
                        dispatcher = dispatcher,
                        execute = { _, checkpoint ->
                            delay(1.seconds)
                            checkpoint()
                            response("unreachable")
                        },
                    )
                val accepted = service.executeLudiiTrial(request("deadline"))
                runCurrent()
                val shutdown =
                    CoroutineScope(dispatcher).launch {
                        service.shutdown(drainTimeout = 1.nanoseconds, cancellationGrace = 1.seconds)
                    }

                advanceUntilIdle()
                shutdown.join()

                accepted.isCancelled shouldBe true
                service.snapshot().acceptingRequests shouldBe false
                service.snapshot().activeSlotCount shouldBe 0
                service.shutdown() shouldBe true
            }
        }
    })

private fun service(
    parallelism: Int,
    dispatcher: TestDispatcher,
    execute: suspend (RequestToExecuteLudiiTrial, () -> Unit) -> ResponseOfLudiiTrialExecution,
    isConcurrentExecutionEligible: (RequestToExecuteLudiiTrial) -> Boolean = { parallelism > 1 },
    tracerForTesting: TracerOfLudiiRuntime = tracerOfLudiiRuntime(),
): ImplementationOfLudiiSimulationService =
    ImplementationOfLudiiSimulationService(
        executeTrial = execute,
        parallelism = parallelism,
        dispatcherForExecution = dispatcher,
        dispatcherForOrchestration = dispatcher,
        isConcurrentExecutionEligible = isConcurrentExecutionEligible,
        tracerForTesting = tracerForTesting,
    )

private fun request(id: String): RequestToExecuteLudiiTrial =
    RequestToExecuteLudiiTrial(
        idOfSimulation = "simulation-$id",
        idOfTrial = id,
        numberOfTrial = 1L,
        expectedLudiiVersion = "1.3.14",
        expectedJavaVersion = "25",
        contentOfSource = "",
        selections = emptyList(),
        seedOfGame = 1L,
        maxTurnsPerPlayer = null,
        mappingsOfPlayersToAgentsAtInitialization = emptyList(),
        assignments = emptyList(),
    )

private fun response(message: String): ResponseOfLudiiTrialExecution =
    ResponseOfLudiiTrialExecution(OutcomeOfLudiiTrialExecution.Failed(message))
