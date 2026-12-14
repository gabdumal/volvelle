package com.gabdumal.volvelle.service.runtime

import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiAgents
import com.gabdumal.volvelle.transport.ludii.dto.LudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.LudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import java.util.concurrent.CompletableFuture
import java.util.concurrent.atomic.AtomicBoolean

class TestOfLudiiRuntimeServiceLifecycle :
    FunSpec({
        test("cancelling an exclusive request while queued never starts Ludii work") {
            val admission = AdmissionOfLudiiRuntime(maximumCountOfTrialSlots = 1)
            val trialEntered = CompletableDeferred<Unit>()
            val releaseTrial = CompletableDeferred<Unit>()
            val trial =
                CoroutineScope(Dispatchers.Default).launch {
                    admission.withTrialLease {
                        trialEntered.complete(Unit)
                        releaseTrial.await()
                    }
                }
            withTimeout(OPERATION_TIMEOUT_MILLISECONDS) { trialEntered.await() }

            val wasInspectionStarted = AtomicBoolean(false)
            val runtimeService =
                runtimeService(
                    admission,
                    object : ServiceOfGame by unusedGameService() {
                        override fun inspectGame(
                            request: RequestToInspectGame,
                        ): CompletableFuture<ResponseOfLudiiGameInspection> {
                            wasInspectionStarted.set(true)
                            return CompletableFuture.failedFuture(IllegalStateException("Unexpected invocation."))
                        }
                    },
                )

            val response = runtimeService.inspectGame(RequestToInspectGame("(game \"test\")"))
            try {
                withTimeout(OPERATION_TIMEOUT_MILLISECONDS) {
                    while (admission.snapshot().countOfWaitingOperations == 0) delay(POLL_INTERVAL_MILLISECONDS)
                }
                response.cancel(true)
                withTimeout(OPERATION_TIMEOUT_MILLISECONDS) {
                    while (admission.snapshot().countOfWaitingOperations != 0) delay(POLL_INTERVAL_MILLISECONDS)
                }

                wasInspectionStarted.get() shouldBe false
            } finally {
                releaseTrial.complete(Unit)
                trial.join()
                runtimeService.shutdown()
            }
        }

        test("cancelling a running RPC retains its exclusive lease until Ludii returns") {
            val admission = AdmissionOfLudiiRuntime(maximumCountOfTrialSlots = 1)
            val operationStarted = CompletableDeferred<Unit>()
            val operationResult = CompletableFuture<ResponseOfLudiiGameInspection>()
            val gameService =
                object : ServiceOfGame by unusedGameService() {
                    override fun inspectGame(
                        request: RequestToInspectGame,
                    ): CompletableFuture<ResponseOfLudiiGameInspection> {
                        operationStarted.complete(Unit)
                        return operationResult
                    }
                }
            val runtimeService = runtimeService(admission, gameService)
            val response = runtimeService.inspectGame(RequestToInspectGame("(game \"test\")"))
            withTimeout(OPERATION_TIMEOUT_MILLISECONDS) { operationStarted.await() }
            response.cancel(true)

            val shutdown = CoroutineScope(Dispatchers.Default).async { runtimeService.shutdown() }
            try {
                withTimeout(OPERATION_TIMEOUT_MILLISECONDS) {
                    while (admission.snapshot().isAccepting) delay(POLL_INTERVAL_MILLISECONDS)
                }
                admission.snapshot().hasActiveExclusiveOperation shouldBe true
                shutdown.isCompleted shouldBe false

                operationResult.complete(
                    ResponseOfLudiiGameInspection(options = emptyList(), originDefinitions = emptyList()),
                )
                shutdown.await()

                admission.snapshot().hasActiveExclusiveOperation shouldBe false
                response.isCancelled shouldBe true
            } finally {
                operationResult.complete(
                    ResponseOfLudiiGameInspection(options = emptyList(), originDefinitions = emptyList()),
                )
                shutdown.await()
            }
        }
    })

private fun runtimeService(
    admission: AdmissionOfLudiiRuntime,
    serviceOfGame: ServiceOfGame,
): ImplementationOfLudiiRuntimeService =
    ImplementationOfLudiiRuntimeService(
        serviceOfGame = serviceOfGame,
        serviceOfAgents = UnusedServiceOfLudiiAgents,
        serviceOfSimulation = UnusedServiceOfLudiiSimulation,
        admission = admission,
    )

private fun unusedGameService(): ServiceOfGame =
    object : ServiceOfGame {
        override fun inspectGame(request: RequestToInspectGame): CompletableFuture<ResponseOfLudiiGameInspection> =
            CompletableFuture.failedFuture(UnsupportedOperationException("Not used by this test."))

        override fun compileGame(request: RequestToCompileGame): CompletableFuture<ResponseOfLudiiGameCompilation> =
            CompletableFuture.failedFuture(UnsupportedOperationException("Not used by this test."))
    }

private object UnusedServiceOfLudiiAgents : ServiceOfLudiiAgents {
    override fun listLudiiAgentsForGame(request: RequestToInspectLudiiAgents): CompletableFuture<LudiiAgentsForGame> =
        CompletableFuture.failedFuture(UnsupportedOperationException("Not used by this test."))

    override fun inspectLudiiAgents(
        request: RequestToInspectLudiiAgentConfigurations,
    ): CompletableFuture<List<LudiiRegisteredAgent>> =
        CompletableFuture.failedFuture(UnsupportedOperationException("Not used by this test."))
}

private object UnusedServiceOfLudiiSimulation : ServiceOfLudiiSimulation {
    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> =
        CompletableFuture.failedFuture(UnsupportedOperationException("Not used by this test."))
}

private const val OPERATION_TIMEOUT_MILLISECONDS = 5_000L
private const val POLL_INTERVAL_MILLISECONDS = 1L
