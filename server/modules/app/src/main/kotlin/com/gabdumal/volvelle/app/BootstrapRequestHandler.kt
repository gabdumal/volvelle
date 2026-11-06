package com.gabdumal.volvelle.app

import com.gabdumal.volvelle.transport.stdio.RequestHandler
import com.gabdumal.volvelle.transport.stdio.StdioError
import com.gabdumal.volvelle.transport.stdio.StdioRequest
import com.gabdumal.volvelle.transport.stdio.StdioResponse
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class BootstrapRequestHandler : RequestHandler {
    override suspend fun handle(request: StdioRequest): StdioResponse =
        when (request.method) {
            "system.ping" -> {
                handlePing(request)
            }

            else -> {
                StdioResponse(
                    id = request.id,
                    error =
                        StdioError(
                            code = "method_not_found",
                            message = "Unknown method: ${request.method}",
                        ),
                )
            }
        }

    private fun handlePing(request: StdioRequest): StdioResponse =
        StdioResponse(
            id = request.id,
            result =
                buildJsonObject {
                    put("status", "ok")
                },
        )
}
