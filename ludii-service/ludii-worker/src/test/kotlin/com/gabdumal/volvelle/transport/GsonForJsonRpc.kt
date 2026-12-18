package com.gabdumal.volvelle.transport

import com.google.gson.Gson
import org.eclipse.lsp4j.jsonrpc.json.MessageJsonHandler

/** Builds the same Gson instance configuration used by the production LSP4J launcher. */
internal fun gsonConfiguredForJsonRpc(): Gson {
    val gsonBuilder = MessageJsonHandler(emptyMap()).defaultGsonBuilder
    ServerOfRpc.configureJsonRpcGson(gsonBuilder)
    return gsonBuilder.create()
}
