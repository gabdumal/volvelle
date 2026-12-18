package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.dto.RequestToGetWorkerProtocolInfo
import com.gabdumal.volvelle.transport.dto.ResponseOfWorkerProtocolInfo
import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiAgents
import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import java.util.concurrent.CompletableFuture

/** Increment when a change makes the worker's wire contract incompatible. */
const val WORKER_PROTOCOL_MAJOR_VERSION = 1

/** All Ludii RPC methods exposed by the single runtime JVM. */
interface ServiceOfVolvelle :
    ServiceOfGame,
    ServiceOfLudiiAgents,
    ServiceOfLudiiSimulation {
    @JsonRequest(value = "worker.getProtocolInfo", useSegment = false)
    fun getWorkerProtocolInfo(request: RequestToGetWorkerProtocolInfo): CompletableFuture<ResponseOfWorkerProtocolInfo>
}
