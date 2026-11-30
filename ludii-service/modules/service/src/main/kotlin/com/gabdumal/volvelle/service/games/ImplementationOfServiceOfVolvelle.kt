package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.ServiceOfPing
import com.gabdumal.volvelle.transport.ServiceOfVolvelle
import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfCompilationOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfInspectionOfGame
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import java.util.concurrent.CompletableFuture

/** Composes the public RPC contracts without putting service dependencies in :transport. */
class ImplementationOfServiceOfVolvelle(
    private val serviceOfPing: ServiceOfPing,
    private val serviceOfGame: ServiceOfGame,
) : ServiceOfVolvelle {
    override fun ping(): CompletableFuture<String> = serviceOfPing.ping()

    override fun inspectGame(request: RequestToInspectGame): CompletableFuture<DtoOfInspectionOfGame> =
        serviceOfGame.inspectGame(request)

    override fun compileGame(request: RequestToCompileGame): CompletableFuture<DtoOfCompilationOfGame> =
        serviceOfGame.compileGame(request)
}
