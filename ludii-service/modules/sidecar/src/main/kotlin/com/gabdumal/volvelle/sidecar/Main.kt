package com.gabdumal.volvelle.sidecar

import com.gabdumal.volvelle.transport.ServerOfRpc

fun main() {
    val protocolOutput = ServerOfRpc.redirectStandardOutputToStandardError()
    ApplicationOfSidecar().run(protocolOutput)
}
