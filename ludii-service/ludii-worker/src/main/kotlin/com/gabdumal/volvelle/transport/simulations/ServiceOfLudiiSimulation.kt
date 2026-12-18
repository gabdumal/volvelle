package com.gabdumal.volvelle.transport.simulations

import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** The production boundary is deliberately one trial per request. */
interface ServiceOfLudiiSimulation {
    @JsonRequest(value = "simulation.executeTrial", useSegment = false)
    fun executeLudiiTrial(request: RequestToExecuteLudiiTrial): CompletableFuture<ResponseOfLudiiTrialExecution>
}
