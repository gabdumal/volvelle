package com.gabdumal.volvelle.simulation.worker

import com.gabdumal.volvelle.transport.ServerOfRpc

fun main() {
    val protocolOutput = ServerOfRpc.redirectStandardOutputToStandardError()
    ApplicationOfSimulationWorker().run(protocolOutput)
}
