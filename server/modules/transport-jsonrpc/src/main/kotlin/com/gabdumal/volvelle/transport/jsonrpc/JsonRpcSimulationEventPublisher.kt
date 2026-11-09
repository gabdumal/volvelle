package com.gabdumal.volvelle.transport.jsonrpc

import com.gabdumal.volvelle.domain.simulation.SimulationSnapshot
import com.gabdumal.volvelle.transport.jsonrpc.dto.toDto
import java.util.concurrent.atomic.AtomicReference

class JsonRpcSimulationEventPublisher {
    private val client = AtomicReference<VolvelleClient?>()

    internal fun attach(remoteClient: VolvelleClient) {
        client.set(remoteClient)
    }

    internal fun detach() {
        client.set(null)
    }

    fun publish(snapshot: SimulationSnapshot) {
        client.get()?.simulationProgress(snapshot.toDto())
    }
}
