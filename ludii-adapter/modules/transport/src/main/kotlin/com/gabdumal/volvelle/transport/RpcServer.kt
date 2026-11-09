package com.gabdumal.volvelle.transport

import org.eclipse.lsp4j.jsonrpc.Launcher

object RpcServer {
    fun start() {
        val launcher =
            Launcher.createLauncher(
                PingServiceImpl(),
                HostService::class.java,
                System.`in`,
                System.out,
            )

        launcher.startListening().get()
    }
}
