package com.gabdumal.volvelle.transport.games

import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Ludii operations required by the Rust-owned prototype import workflow. */
interface ServiceOfGame {
    @JsonRequest(value = "game.inspect", useSegment = false)
    fun inspectGame(request: RequestToInspectGame): CompletableFuture<ResponseOfLudiiGameInspection>

    @JsonRequest(value = "game.compile", useSegment = false)
    fun compileGame(request: RequestToCompileGame): CompletableFuture<ResponseOfLudiiGameCompilation>
}
