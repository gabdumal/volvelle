package com.gabdumal.volvelle.runtime

import com.gabdumal.volvelle.transport.ServerOfRpc

fun main() {
    val protocolOutput = ServerOfRpc.redirectStandardOutputToStandardError()
    ApplicationOfLudiiRuntime().run(protocolOutput)
}
