package com.gabdumal.volvelle.service.games

import com.gabdumal.volvelle.transport.PingService
import java.util.concurrent.CompletableFuture

class PingServiceImpl : PingService {
    override fun ping(): CompletableFuture<String> = CompletableFuture.completedFuture("pong")
}
