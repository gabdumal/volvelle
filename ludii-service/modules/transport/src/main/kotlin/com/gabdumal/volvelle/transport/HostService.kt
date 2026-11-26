package com.gabdumal.volvelle.transport

import org.eclipse.lsp4j.jsonrpc.services.JsonNotification

interface HostService {
    @JsonNotification
    fun log(message: String)
}
