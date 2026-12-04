package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import com.gabdumal.volvelle.transport.simulations.ServiceOfSimulationWorker
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import java.util.concurrent.CompletableFuture

/** Minimal process composition for one-trial execution. */
class ImplementationOfServiceOfSimulationWorker(
    private val serviceOfLudiiSimulation: ServiceOfLudiiSimulation,
) : ServiceOfSimulationWorker {
    override fun executeLudiiTrial(
        request: RequestToExecuteLudiiTrial,
    ): CompletableFuture<ResponseOfLudiiTrialExecution> = serviceOfLudiiSimulation.executeLudiiTrial(request)
}
