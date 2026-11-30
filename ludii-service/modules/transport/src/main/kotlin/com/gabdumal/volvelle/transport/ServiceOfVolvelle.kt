package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiCapabilities

/** All client-to-sidecar RPC methods exposed by this process. */
interface ServiceOfVolvelle :
    ServiceOfPing,
    ServiceOfGame,
    ServiceOfLudiiCapabilities
