package com.gabdumal.volvelle.transport.simulations

import com.gabdumal.volvelle.transport.ServiceOfPing

/** Minimal RPC surface exposed by a dedicated per-Simulation JVM process. */
interface ServiceOfSimulationWorker :
    ServiceOfPing,
    ServiceOfLudiiSimulation
