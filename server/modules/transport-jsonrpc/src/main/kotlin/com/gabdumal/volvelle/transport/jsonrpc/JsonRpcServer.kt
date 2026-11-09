package com.gabdumal.volvelle.transport.jsonrpc

import org.eclipse.lsp4j.jsonrpc.Launcher
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.Executors

class JsonRpcServer(
    private val service: SimulationRpcService,
    private val eventPublisher: JsonRpcSimulationEventPublisher,
    private val input: InputStream = System.`in`,
    private val output: OutputStream = System.out,
) {
    fun run() {
        val executor =
            Executors.newFixedThreadPool(4) { runnable ->
                Thread(runnable, "volvelle-jsonrpc").apply {
                    isDaemon = true
                }
            }

        val launcher =
            Launcher
                .Builder<VolvelleClient>()
                .setLocalService(service)
                .setRemoteInterface(VolvelleClient::class.java)
                .setInput(input)
                .setOutput(output)
                .setExecutorService(executor)
                .create()

        eventPublisher.attach(launcher.remoteProxy)

        try {
            System.err.println("Volvelle JSON-RPC server started.")
            launcher.startListening().get()
        } finally {
            eventPublisher.detach()
            executor.shutdownNow()
        }
    }
}
