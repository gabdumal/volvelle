package com.gabdumal.volvelle.transport

import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

interface PingService {
    @JsonRequest
    fun ping(): CompletableFuture<String>
}
