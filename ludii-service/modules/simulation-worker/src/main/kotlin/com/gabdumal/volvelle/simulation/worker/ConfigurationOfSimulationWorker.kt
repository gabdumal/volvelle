package com.gabdumal.volvelle.simulation.worker

/**
 * Reads the per-shard Trial-slot setting shared with the Rust process/slot topology.
 *
 * The default remains one slot. Two slots require an explicit process environment opt-in;
 * only the source-audited Tic-Tac-Toe Random-vs-Random workload may overlap, while other
 * requests are handled exclusively by the service. The value is intentionally not surfaced
 * as a user preference before final Phase 6 qualification.
 */
internal object ConfigurationOfSimulationWorker {
    const val ENVIRONMENT_VARIABLE_OF_EXPERIMENTAL_TRIAL_SLOTS = "VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS"

    fun readExperimentalTrialSlots(environment: Map<String, String> = System.getenv()): Int =
        parseExperimentalTrialSlots(environment[ENVIRONMENT_VARIABLE_OF_EXPERIMENTAL_TRIAL_SLOTS])

    internal fun parseExperimentalTrialSlots(value: String?): Int =
        when (value?.trim()) {
            null, "1" -> 1
            "2" -> 2
            else -> throw IllegalArgumentException(
                "$ENVIRONMENT_VARIABLE_OF_EXPERIMENTAL_TRIAL_SLOTS must be 1 (default) or 2 (experimental).",
            )
        }
}
