package com.gabdumal.volvelle.app

import com.gabdumal.volvelle.transport.RpcServer

fun main() {
    System.err.println("Started Ludii service")

    RpcServer.start()
}
