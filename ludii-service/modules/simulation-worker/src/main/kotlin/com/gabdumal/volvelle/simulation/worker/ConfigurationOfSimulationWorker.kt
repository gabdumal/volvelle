package com.gabdumal.volvelle.simulation.worker

/**
 * Reads the Phase 2 same-JVM execution experiment setting.
 *
 * The default remains one slot. Two slots require an explicit process environment opt-in and
 * are restricted by ExecutorOfLudiiTrial to the source-audited Tic-Tac-Toe Random-vs-Random
 * workload. The value is intentionally not surfaced as a user preference in this phase.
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
