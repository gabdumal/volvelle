package com.gabdumal.volvelle.transport.simulations

/**
 * Minimal RPC surface exposed by a reusable, isolated JVM worker process.
 * Workers admit one Trial by default; Phase 2 has an explicitly experimental two-slot prototype
 * for a narrowly allowlisted workload. The process may be reused across later Trials.
 */
interface ServiceOfSimulationWorker : ServiceOfLudiiSimulation
