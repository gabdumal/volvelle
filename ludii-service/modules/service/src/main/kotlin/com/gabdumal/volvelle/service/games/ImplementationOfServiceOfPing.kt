package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.ServiceOfPing
import java.util.concurrent.CompletableFuture

class ImplementationOfServiceOfPing : ServiceOfPing {
    override fun ping(): CompletableFuture<String> = CompletableFuture.completedFuture("pong")
}
