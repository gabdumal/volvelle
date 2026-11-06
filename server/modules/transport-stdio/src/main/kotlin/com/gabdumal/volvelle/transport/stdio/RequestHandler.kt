package com.gabdumal.volvelle.transport.stdio

fun interface RequestHandler {
    suspend fun handle(request: StdioRequest): StdioResponse
}
