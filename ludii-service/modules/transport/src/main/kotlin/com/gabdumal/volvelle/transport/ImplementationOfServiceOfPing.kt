package com.gabdumal.volvelle.transport

import java.util.concurrent.CompletableFuture

class ImplementationOfServiceOfPing : ServiceOfPing {
    override fun ping(): CompletableFuture<String> = CompletableFuture.completedFuture("pong")
}
