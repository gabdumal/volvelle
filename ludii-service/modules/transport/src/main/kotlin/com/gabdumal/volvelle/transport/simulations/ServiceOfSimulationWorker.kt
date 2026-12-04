package com.gabdumal.volvelle.transport.simulations

/**
 * Minimal RPC surface exposed by a reusable, isolated JVM worker process.
 * The process handles one trial request at a time and may be reused across trials.
 */
interface ServiceOfSimulationWorker : ServiceOfLudiiSimulation
