package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameCompilation
import com.gabdumal.volvelle.transport.games.dto.DtoOfGameInspection
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor

/** Keeps potentially expensive Ludii work off LSP4J's message-reader thread. */
class ImplementationOfGameService(
    private val handlerOfInspection: HandlerOfGameInspection,
    private val handlerOfCompilation: HandlerOfGameCompilation,
    private val executor: Executor,
) : ServiceOfGame {
    override fun inspectGame(request: RequestToInspectGame): CompletableFuture<DtoOfGameInspection> =
        CompletableFuture.supplyAsync({
            handlerOfInspection.inspect(request)
        }, executor)

    override fun compileGame(request: RequestToCompileGame): CompletableFuture<DtoOfGameCompilation> =
        CompletableFuture.supplyAsync({
            handlerOfCompilation.compile(request)
        }, executor)
}
