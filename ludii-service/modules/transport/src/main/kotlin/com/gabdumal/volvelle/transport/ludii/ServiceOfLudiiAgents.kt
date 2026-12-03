package com.gabdumal.volvelle.transport.ludii

import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Production operations for discovering and inspecting game-compatible agents. */
interface ServiceOfLudiiAgents {
    @JsonRequest(value = "ludii.agentsForGame", useSegment = false)
    fun listLudiiAgentsForGame(request: RequestToInspectLudiiAgents): CompletableFuture<DtoOfLudiiAgentsForGame>

    @JsonRequest(value = "ludii.inspectAgents", useSegment = false)
    fun inspectLudiiAgents(
        request: RequestToInspectLudiiAgentConfigurations,
    ): CompletableFuture<List<DtoOfLudiiRegisteredAgent>>
}
