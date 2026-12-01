package com.gabdumal.volvelle.transport

import org.eclipse.lsp4j.jsonrpc.Launcher

/** Starts the persistent Content-Length framed JSON-RPC endpoint. */
object ServerOfRpc {
    fun <T : Any> start(service: T) {
        // Capture the protocol stream, then redirect process-wide println/log output to stderr.
        // The launcher retains the captured PrintStream for all JSON-RPC responses.
        val protocolOutput = System.out
        System.setOut(System.err)

        val launcher =
            Launcher.createLauncher(
                service,
                ServiceOfHost::class.java,
                System.`in`,
                protocolOutput,
            )

        launcher.startListening().get()
    }
}
