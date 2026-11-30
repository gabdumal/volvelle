package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.ServiceOfPing
import com.gabdumal.volvelle.transport.ServiceOfVolvelle
import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfCompilationOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfInspectionOfGame
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiCapabilities
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentControlsProbe
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiCapabilities
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiSimulationProbe
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import com.gabdumal.volvelle.transport.ludii.dto.RequestToProbeLudiiSimulation
import java.util.concurrent.CompletableFuture

/** Composes the public RPC contracts without putting service dependencies in :transport. */
class ImplementationOfServiceOfVolvelle(
    private val serviceOfPing: ServiceOfPing,
    private val serviceOfGame: ServiceOfGame,
    private val serviceOfLudiiCapabilities: ServiceOfLudiiCapabilities,
) : ServiceOfVolvelle {
    override fun ping(): CompletableFuture<String> = serviceOfPing.ping()

    override fun inspectGame(request: RequestToInspectGame): CompletableFuture<DtoOfInspectionOfGame> =
        serviceOfGame.inspectGame(request)

    override fun compileGame(request: RequestToCompileGame): CompletableFuture<DtoOfCompilationOfGame> =
        serviceOfGame.compileGame(request)

    override fun inspectLudiiCapabilities(): CompletableFuture<DtoOfLudiiCapabilities> =
        serviceOfLudiiCapabilities.inspectLudiiCapabilities()

    override fun probeLudiiSimulation(
        request: RequestToProbeLudiiSimulation,
    ): CompletableFuture<DtoOfLudiiSimulationProbe> = serviceOfLudiiCapabilities.probeLudiiSimulation(request)

    override fun listLudiiAgentsForGame(
        request: RequestToInspectLudiiAgents,
    ): CompletableFuture<DtoOfLudiiAgentsForGame> = serviceOfLudiiCapabilities.listLudiiAgentsForGame(request)

    override fun probeLudiiAgentControls(
        request: RequestToProbeLudiiSimulation,
    ): CompletableFuture<DtoOfLudiiAgentControlsProbe> = serviceOfLudiiCapabilities.probeLudiiAgentControls(request)
}
