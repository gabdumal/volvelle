package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.PingService
import com.gabdumal.volvelle.transport.VolvelleService
import com.gabdumal.volvelle.transport.games.GameService
import com.gabdumal.volvelle.transport.games.dto.CompileGameRequest
import com.gabdumal.volvelle.transport.games.dto.GameCompilationDto
import com.gabdumal.volvelle.transport.games.dto.GameInspectionDto
import com.gabdumal.volvelle.transport.games.dto.InspectGameRequest
import java.util.concurrent.CompletableFuture

/** Composes the public RPC contracts without putting service dependencies in :transport. */
class VolvelleServiceImpl(
    private val pingService: PingService,
    private val gameService: GameService,
) : VolvelleService {
    override fun ping(): CompletableFuture<String> = pingService.ping()

    override fun inspectGame(request: InspectGameRequest): CompletableFuture<GameInspectionDto> =
        gameService.inspectGame(request)

    override fun compileGame(request: CompileGameRequest): CompletableFuture<GameCompilationDto> =
        gameService.compileGame(request)
}
