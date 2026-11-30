package com.gabdumal.volvelle.transport.ludii

import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentControlsProbe
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiCapabilities
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiSimulationProbe
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import com.gabdumal.volvelle.transport.ludii.dto.RequestToProbeLudiiSimulation
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Temporary Phase 0 endpoints for interrogating the exact Ludii runtime on the user's machine. */
interface ServiceOfLudiiCapabilities {
    @JsonRequest(value = "ludii.capabilities", useSegment = false)
    fun inspectLudiiCapabilities(): CompletableFuture<DtoOfLudiiCapabilities>

    @JsonRequest(value = "ludii.probeSimulation", useSegment = false)
    fun probeLudiiSimulation(request: RequestToProbeLudiiSimulation): CompletableFuture<DtoOfLudiiSimulationProbe>

    @JsonRequest(value = "ludii.agentsForGame", useSegment = false)
    fun listLudiiAgentsForGame(request: RequestToInspectLudiiAgents): CompletableFuture<DtoOfLudiiAgentsForGame>

    @JsonRequest(value = "ludii.probeAgentControls", useSegment = false)
    fun probeLudiiAgentControls(request: RequestToProbeLudiiSimulation): CompletableFuture<DtoOfLudiiAgentControlsProbe>
}
