package com.gabdumal.volvelle.service.ludii.agents

import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiAgents
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor

class ImplementationOfServiceOfLudiiAgents(
    private val lister: ListerOfLudiiAgents,
    private val inspector: InspectorOfLudiiAgents,
    private val executor: Executor,
) : ServiceOfLudiiAgents {
    override fun listLudiiAgentsForGame(
        request: RequestToInspectLudiiAgents,
    ): CompletableFuture<DtoOfLudiiAgentsForGame> = CompletableFuture.supplyAsync({ lister.list(request) }, executor)

    override fun inspectLudiiAgents(
        request: RequestToInspectLudiiAgentConfigurations,
    ): CompletableFuture<List<DtoOfLudiiRegisteredAgent>> =
        CompletableFuture.supplyAsync({ inspector.inspect(request) }, executor)
}
