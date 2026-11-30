package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiCapabilities
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentControlsProbe
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiCapabilities
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiSimulationProbe
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import com.gabdumal.volvelle.transport.ludii.dto.RequestToProbeLudiiSimulation
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor

class ImplementationOfServiceOfLudiiCapabilities(
    private val inspector: InspectorOfLudiiCapabilities,
    private val probe: ProbeOfLudiiSimulation,
    private val lister: ListerOfLudiiAgents,
    private val agentControlsProbe: ProbeOfLudiiAgentControls,
    private val executor: Executor,
) : ServiceOfLudiiCapabilities {
    override fun inspectLudiiCapabilities(): CompletableFuture<DtoOfLudiiCapabilities> =
        CompletableFuture.supplyAsync(inspector::inspect, executor)

    override fun probeLudiiSimulation(
        request: RequestToProbeLudiiSimulation,
    ): CompletableFuture<DtoOfLudiiSimulationProbe> =
        CompletableFuture.supplyAsync({
            probe.probe(request)
        }, executor)

    override fun listLudiiAgentsForGame(
        request: RequestToInspectLudiiAgents,
    ): CompletableFuture<DtoOfLudiiAgentsForGame> =
        CompletableFuture.supplyAsync({
            lister.list(request)
        }, executor)

    override fun probeLudiiAgentControls(
        request: RequestToProbeLudiiSimulation,
    ): CompletableFuture<DtoOfLudiiAgentControlsProbe> =
        CompletableFuture.supplyAsync({
            agentControlsProbe.probe(request)
        }, executor)
}
