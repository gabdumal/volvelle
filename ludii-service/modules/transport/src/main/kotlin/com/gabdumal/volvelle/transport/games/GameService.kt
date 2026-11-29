package com.gabdumal.volvelle.transport.games

import com.gabdumal.volvelle.transport.games.dto.CompileGameRequest
import com.gabdumal.volvelle.transport.games.dto.GameCompilationDto
import com.gabdumal.volvelle.transport.games.dto.GameInspectionDto
import com.gabdumal.volvelle.transport.games.dto.InspectGameRequest
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Ludii operations required by the Rust-owned Prototype import workflow. */
interface GameService {
    @JsonRequest(value = "game.inspect", useSegment = false)
    fun inspectGame(request: InspectGameRequest): CompletableFuture<GameInspectionDto>

    @JsonRequest(value = "game.compile", useSegment = false)
    fun compileGame(request: CompileGameRequest): CompletableFuture<GameCompilationDto>
}
