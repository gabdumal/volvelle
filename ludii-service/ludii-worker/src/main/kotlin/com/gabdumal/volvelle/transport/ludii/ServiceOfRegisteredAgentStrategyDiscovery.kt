package com.gabdumal.volvelle.transport.ludii

import com.gabdumal.volvelle.transport.ludii.dto.DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Exposes compatible registered agent strategies for a configured Ludii game. */
interface ServiceOfRegisteredAgentStrategyDiscovery {
    @JsonRequest(value = "ludii.listAgentsForGame", useSegment = false)
    fun discoverCompatibleRegisteredAgentStrategiesForLudiiGame(
        request: RequestToDiscoverCompatibleRegisteredAgentStrategiesForLudiiGame,
    ): CompletableFuture<DiscoveryOfCompatibleRegisteredAgentStrategiesForLudiiGame>
}
