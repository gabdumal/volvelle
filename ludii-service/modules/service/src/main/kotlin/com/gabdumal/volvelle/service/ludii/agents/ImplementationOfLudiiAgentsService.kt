package com.gabdumal.volvelle.service.ludii.agents

import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiAgents
import com.gabdumal.volvelle.transport.ludii.dto.LudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.LudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor

class ImplementationOfLudiiAgentsService(
    private val lister: ListerOfLudiiAgents,
    private val inspector: InspectorOfLudiiAgents,
    private val executor: Executor,
) : ServiceOfLudiiAgents {
    override fun listLudiiAgentsForGame(request: RequestToInspectLudiiAgents): CompletableFuture<LudiiAgentsForGame> =
        CompletableFuture.supplyAsync({ lister.list(request) }, executor)

    override fun inspectLudiiAgents(
        request: RequestToInspectLudiiAgentConfigurations,
    ): CompletableFuture<List<LudiiRegisteredAgent>> =
        CompletableFuture.supplyAsync({ inspector.inspect(request) }, executor)
}
