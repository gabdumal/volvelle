package com.gabdumal.volvelle.transport.games

import com.gabdumal.volvelle.transport.games.dto.DtoOfGameCompilation
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameInspection
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Ludii operations required by the Rust-owned prototype import workflow. */
interface ServiceOfGame {
    @JsonRequest(value = "game.inspect", useSegment = false)
    fun inspectGame(request: RequestToInspectGame): CompletableFuture<DtoOfGameInspection>

    @JsonRequest(value = "game.compile", useSegment = false)
    fun compileGame(request: RequestToCompileGame): CompletableFuture<DtoOfGameCompilation>
}
