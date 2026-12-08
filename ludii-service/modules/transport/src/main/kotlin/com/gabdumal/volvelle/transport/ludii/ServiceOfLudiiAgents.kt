package com.gabdumal.volvelle.transport.ludii

import com.gabdumal.volvelle.transport.ludii.dto.LudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.LudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Production operations for discovering and inspecting game-compatible agents. */
interface ServiceOfLudiiAgents {
    @JsonRequest(value = "ludii.listAgentsForGame", useSegment = false)
    fun listLudiiAgentsForGame(request: RequestToInspectLudiiAgents): CompletableFuture<LudiiAgentsForGame>

    @JsonRequest(value = "ludii.inspectAgents", useSegment = false)
    fun inspectLudiiAgents(
        request: RequestToInspectLudiiAgentConfigurations,
    ): CompletableFuture<List<LudiiRegisteredAgent>>
}
