package com.gabdumal.volvelle.transport.jsonrpc

import com.gabdumal.volvelle.transport.jsonrpc.dto.SimulationSnapshotDto
import org.eclipse.lsp4j.jsonrpc.services.JsonNotification

internal interface VolvelleClient {
    @JsonNotification("simulation/progress")
    fun simulationProgress(params: SimulationSnapshotDto)
}
