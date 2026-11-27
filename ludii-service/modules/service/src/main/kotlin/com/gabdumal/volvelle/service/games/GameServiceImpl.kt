package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.games.GameService
import com.gabdumal.volvelle.transport.games.dto.CompileGameRequest
import com.gabdumal.volvelle.transport.games.dto.GameCompilationDto
import com.gabdumal.volvelle.transport.games.dto.GameInspectionDto
import com.gabdumal.volvelle.transport.games.dto.InspectGameRequest
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor

/** Keeps potentially expensive Ludii work off LSP4J's message-reader thread. */
class GameServiceImpl(
    private val inspectionHandler: GameInspectionHandler,
    private val compilationHandler: GameCompilationHandler,
    private val executor: Executor,
) : GameService {
    override fun inspectGame(request: InspectGameRequest): CompletableFuture<GameInspectionDto> =
        CompletableFuture.supplyAsync({ inspectionHandler.inspect(request) }, executor)

    override fun compileGame(request: CompileGameRequest): CompletableFuture<GameCompilationDto> =
        CompletableFuture.supplyAsync({ compilationHandler.compile(request) }, executor)
}
