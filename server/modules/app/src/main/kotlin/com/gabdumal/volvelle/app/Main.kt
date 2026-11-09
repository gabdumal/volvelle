package com.gabdumal.volvelle.app

import com.gabdumal.volvelle.application.simulation.SimulationManager
import com.gabdumal.volvelle.transport.jsonrpc.JsonRpcServer
import com.gabdumal.volvelle.transport.jsonrpc.JsonRpcSimulationEventPublisher
import com.gabdumal.volvelle.transport.jsonrpc.SimulationRpcService

fun main() {
    val eventPublisher = JsonRpcSimulationEventPublisher()

    val simulationManager =
        SimulationManager(
            simulationExecutor = DemoSimulationExecutor(),
            maxConcurrentRuns = 2,
            onSnapshot = eventPublisher::publish,
        )

    val rpcServer =
        JsonRpcServer(
            service = SimulationRpcService(simulationManager),
            eventPublisher = eventPublisher,
        )

    try {
        rpcServer.run()
    } finally {
        simulationManager.close()
    }
}
