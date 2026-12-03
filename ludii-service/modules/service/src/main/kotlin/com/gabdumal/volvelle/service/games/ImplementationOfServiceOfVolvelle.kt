package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.ServiceOfPing
import com.gabdumal.volvelle.transport.ServiceOfVolvelle
import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfCompilationOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfInspectionOfGame
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiAgents
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import java.util.concurrent.CompletableFuture

/** Composes the production RPC contracts without putting service dependencies in :transport. */
class ImplementationOfServiceOfVolvelle(
    private val serviceOfPing: ServiceOfPing,
    private val serviceOfGame: ServiceOfGame,
    private val serviceOfLudiiAgents: ServiceOfLudiiAgents,
) : ServiceOfVolvelle {
    override fun ping(): CompletableFuture<String> = serviceOfPing.ping()

    override fun inspectGame(request: RequestToInspectGame): CompletableFuture<DtoOfInspectionOfGame> =
        serviceOfGame.inspectGame(request)

    override fun compileGame(request: RequestToCompileGame): CompletableFuture<DtoOfCompilationOfGame> =
        serviceOfGame.compileGame(request)

    override fun listLudiiAgentsForGame(
        request: RequestToInspectLudiiAgents,
    ): CompletableFuture<DtoOfLudiiAgentsForGame> = serviceOfLudiiAgents.listLudiiAgentsForGame(request)

    override fun inspectLudiiAgents(
        request: RequestToInspectLudiiAgentConfigurations,
    ): CompletableFuture<List<DtoOfLudiiRegisteredAgent>> = serviceOfLudiiAgents.inspectLudiiAgents(request)
}
