package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.games.ServiceOfGame
import com.gabdumal.volvelle.transport.ludii.ServiceOfLudiiAgents
import com.gabdumal.volvelle.transport.simulations.ServiceOfLudiiSimulation

/** All Ludii RPC methods exposed by the single runtime JVM. */
interface ServiceOfVolvelle :
    ServiceOfGame,
    ServiceOfLudiiAgents,
    ServiceOfLudiiSimulation
