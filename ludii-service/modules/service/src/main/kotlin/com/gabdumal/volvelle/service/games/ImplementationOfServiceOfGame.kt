package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfCompilationOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfInspectionOfGame
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor

/** Keeps potentially expensive Ludii work off LSP4J's message-reader thread. */
class ImplementationOfServiceOfGame(
    private val handlerOfInspection: HandlerOfInspectionOfGame,
    private val handlerOfCompilation: HandlerOfCompilationOfGame,
    private val executor: Executor,
) : ServiceOfGame {
    override fun inspectGame(request: RequestToInspectGame): CompletableFuture<DtoOfInspectionOfGame> =
        CompletableFuture.supplyAsync({
            handlerOfInspection.inspect(request)
        }, executor)

    override fun compileGame(request: RequestToCompileGame): CompletableFuture<DtoOfCompilationOfGame> =
        CompletableFuture.supplyAsync({
            handlerOfCompilation.compile(request)
        }, executor)
}
