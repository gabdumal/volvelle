package com.gabdumal.volvelle.transport

import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Small health check used by Rust to validate reusable sidecar and worker processes. */
interface ServiceOfPing {
    @JsonRequest(value = "ping", useSegment = false)
    fun ping(): CompletableFuture<String>
}
