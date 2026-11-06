package com.gabdumal.volvelle.app

import com.gabdumal.volvelle.transport.stdio.StdioTransport
import kotlinx.coroutines.runBlocking

fun main() =
    runBlocking {
        val requestHandler = BootstrapRequestHandler()

        val transport =
            StdioTransport(
                requestHandler = requestHandler,
            )

        transport.run()
    }
