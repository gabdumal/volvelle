package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor

/** Executes one trial off LSP4J's protocol reader thread. */
class ImplementationOfServiceOfLudiiSimulation(
    private val executorOfTrial: ExecutorOfLudiiTrial,
    private val executor: Executor,
) : ServiceOfLudiiSimulation {
    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> =
        CompletableFuture.supplyAsync({ executorOfTrial.execute(request) }, executor)
}
