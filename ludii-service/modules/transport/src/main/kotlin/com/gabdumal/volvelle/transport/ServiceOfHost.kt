package com.gabdumal.volvelle.transport

import org.eclipse.lsp4j.jsonrpc.services.JsonNotification

interface ServiceOfHost {
    @JsonNotification
    fun log(message: String)
}
