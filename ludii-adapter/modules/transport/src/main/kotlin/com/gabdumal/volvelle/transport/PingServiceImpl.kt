package com.gabdumal.volvelle.transport

import java.util.concurrent.CompletableFuture

class PingServiceImpl : PingService {
    override fun ping(): CompletableFuture<String> = CompletableFuture.completedFuture("pong")
}
