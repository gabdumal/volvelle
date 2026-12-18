package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** The worker runs requests; Rust owns admission, scheduling, and persistence. */
class TestOfLudiiSimulationService :
    FunSpec({
        test("runs distinct Trial requests concurrently") {
            val entered = CountDownLatch(2)
            val release = CountDownLatch(1)
            val service =
                service { request, _ ->
                    entered.countDown()
                    check(release.await(TIMEOUT_SECONDS, TimeUnit.SECONDS))
                    failed(request.idOfTrial)
                }

            try {
                val first = service.executeLudiiTrial(request("trial-one"))
                val second = service.executeLudiiTrial(request("trial-two"))

                entered.await(TIMEOUT_SECONDS, TimeUnit.SECONDS) shouldBe true
                release.countDown()
                (first.get(TIMEOUT_SECONDS, TimeUnit.SECONDS).outcome as OutcomeOfLudiiTrialExecution.Failed)
                    .messageOfFailure shouldBe "trial-one"
                (second.get(TIMEOUT_SECONDS, TimeUnit.SECONDS).outcome as OutcomeOfLudiiTrialExecution.Failed)
                    .messageOfFailure shouldBe "trial-two"
            } finally {
                release.countDown()
                service.shutdown() shouldBe true
            }
        }

        test("rejects a duplicate Trial ID while its request is active") {
            val entered = CountDownLatch(1)
            val release = CountDownLatch(1)
            val service =
                service { request, _ ->
                    entered.countDown()
                    check(release.await(TIMEOUT_SECONDS, TimeUnit.SECONDS))
                    failed(request.idOfTrial)
                }

            try {
                val accepted = service.executeLudiiTrial(request("duplicate"))
                entered.await(TIMEOUT_SECONDS, TimeUnit.SECONDS) shouldBe true
                val duplicate = service.executeLudiiTrial(request("duplicate"))
                duplicate.isCompletedExceptionally shouldBe true
                (runCatching { duplicate.get() }.exceptionOrNull() is ExecutionException) shouldBe true
                release.countDown()
                accepted.get(TIMEOUT_SECONDS, TimeUnit.SECONDS).outcome shouldBe
                    OutcomeOfLudiiTrialExecution.Failed("duplicate")
            } finally {
                release.countDown()
                service.shutdown() shouldBe true
            }
        }

        test("cancelling the RPC future interrupts the active Trial task") {
            val entered = CountDownLatch(1)
            val interrupted = CountDownLatch(1)
            val service =
                service { _, _ ->
                    entered.countDown()
                    try {
                        CountDownLatch(1).await()
                    } catch (failure: InterruptedException) {
                        interrupted.countDown()
                        throw failure
                    }
                    failed("unreachable")
                }
            val response = service.executeLudiiTrial(request("cancelled"))

            try {
                entered.await(TIMEOUT_SECONDS, TimeUnit.SECONDS) shouldBe true
                response.cancel(true) shouldBe true
                interrupted.await(TIMEOUT_SECONDS, TimeUnit.SECONDS) shouldBe true
            } finally {
                service.shutdown() shouldBe true
            }
        }

        test("forwards executor failures through the RPC future") {
            val failure = AssertionError("The Trial executor failed unexpectedly.")
            val service = service { _, _ -> throw failure }

            try {
                val response = service.executeLudiiTrial(request("failed"))
                val observedFailure = runCatching { response.get(TIMEOUT_SECONDS, TimeUnit.SECONDS) }.exceptionOrNull()

                (observedFailure as ExecutionException).cause shouldBe failure
            } finally {
                service.shutdown() shouldBe true
            }
        }

        test("rejects new requests after shutdown") {
            val service = service { request, _ -> failed(request.idOfTrial) }

            service.shutdown() shouldBe true
            service.executeLudiiTrial(request("after-shutdown")).isCompletedExceptionally shouldBe true
        }
    })

private fun service(
    execute: (RequestToExecuteLudiiTrial, () -> Unit) -> ResponseOfLudiiTrialExecution,
): ImplementationOfLudiiSimulationService =
    ImplementationOfLudiiSimulationService(Executors.newCachedThreadPool(), execute)

private fun request(id: String) =
    RequestToExecuteLudiiTrial(
        idOfSimulation = "simulation",
        idOfTrial = id,
        numberOfTrial = 1L,
        expectedLudiiVersion = "1.3.14",
        expectedJavaVersion = System.getProperty("java.version"),
        contentOfSource = "(game \"test\")",
        selections = emptyList<SelectionOfOption>(),
        seedOfGame = 1L,
        maxTurnsPerPlayer = null,
        mappingsOfPlayersToAgentsAtInitialization = emptyList(),
        assignments = emptyList(),
    )

private fun failed(message: String) = ResponseOfLudiiTrialExecution(OutcomeOfLudiiTrialExecution.Failed(message))

private const val TIMEOUT_SECONDS = 5L
