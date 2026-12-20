package com.gabdumal.volvelle.transport.ludii

import com.gabdumal.volvelle.transport.ludii.dto.LudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.RequestToListLudiiAgentsForGame
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Discovers the strategies Ludii's registry considers compatible with a game. */
interface ServiceOfLudiiAgents {
    @JsonRequest(value = "ludii.listAgentsForGame", useSegment = false)
    fun listLudiiAgentsForGame(request: RequestToListLudiiAgentsForGame): CompletableFuture<LudiiAgentsForGame>
}
