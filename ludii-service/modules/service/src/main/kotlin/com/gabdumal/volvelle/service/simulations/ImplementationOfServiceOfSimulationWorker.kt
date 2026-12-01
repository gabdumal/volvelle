package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.ServiceOfPing
import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import com.gabdumal.volvelle.transport.simulations.ServiceOfSimulationWorker
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import java.util.concurrent.CompletableFuture

/** Minimal process composition: health check plus one-Trial execution. */
class ImplementationOfServiceOfSimulationWorker(
    private val serviceOfPing: ServiceOfPing,
    private val serviceOfLudiiSimulation: ServiceOfLudiiSimulation,
) : ServiceOfSimulationWorker {
    override fun ping(): CompletableFuture<String> = serviceOfPing.ping()

    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> = serviceOfLudiiSimulation.executeLudiiTrial(request)
}
