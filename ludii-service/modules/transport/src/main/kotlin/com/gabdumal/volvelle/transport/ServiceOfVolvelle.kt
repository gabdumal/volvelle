package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiAgents

/** Production RPC methods exposed by the long-lived Ludii sidecar. */
interface ServiceOfVolvelle :
    ServiceOfPing,
    ServiceOfGame,
    ServiceOfLudiiAgents
