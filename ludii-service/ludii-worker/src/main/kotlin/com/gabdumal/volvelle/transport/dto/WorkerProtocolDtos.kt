package com.gabdumal.volvelle.transport.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

@RequiredJsonFields("clientProtocolMajorVersion")
data class RequestToGetWorkerProtocolInfo(
    val clientProtocolMajorVersion: Int,
)

@RequiredJsonFields("protocolMajorVersion", "compatible")
data class ResponseOfWorkerProtocolInfo(
    val protocolMajorVersion: Int,
    val compatible: Boolean,
)
