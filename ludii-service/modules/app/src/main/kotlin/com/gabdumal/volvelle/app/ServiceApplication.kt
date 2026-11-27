package com.gabdumal.volvelle.app

import com.gabdumal.volvelle.service.games.GameCompilationHandler
import com.gabdumal.volvelle.service.games.GameInspectionHandler
import com.gabdumal.volvelle.service.games.GameServiceImpl
import com.gabdumal.volvelle.service.games.PingServiceImpl
import com.gabdumal.volvelle.service.games.VolvelleServiceImpl
import com.gabdumal.volvelle.service.ludii.compilation.LudiiGameCompiler
import com.gabdumal.volvelle.service.ludii.inspection.LudiiGameInspector
import com.gabdumal.volvelle.service.ludii.loading.LudiiGameLoader
import com.gabdumal.volvelle.transport.RpcServer
import java.util.concurrent.Executors
import java.util.concurrent.ThreadFactory

/** Composition root for the long-lived Ludii sidecar process. */
class ServiceApplication {
    fun run() {
        System.err.println("Starting Volvelle Ludii service")

        // Ludii's concurrent access guarantees have not been established. A single worker
        // serializes inspection and compilation requests until that behavior is verified.
        val requestExecutor =
            Executors.newSingleThreadExecutor(
                ThreadFactory { task ->
                    Thread(task, "ludii-request-worker").apply { isDaemon = true }
                },
            )

        try {
            val gameLoader = LudiiGameLoader()
            val gameInspector = LudiiGameInspector()
            val gameCompiler = LudiiGameCompiler(gameLoader)

            val gameService =
                GameServiceImpl(
                    inspectionHandler = GameInspectionHandler(gameLoader, gameInspector),
                    compilationHandler = GameCompilationHandler(gameLoader, gameCompiler),
                    executor = requestExecutor,
                )

            val localService = VolvelleServiceImpl(PingServiceImpl(), gameService)
            RpcServer.start(localService)
        } finally {
            requestExecutor.shutdownNow()
        }
    }
}
