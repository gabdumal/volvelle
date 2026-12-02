-- Simulation configuration and trial execution records.
-- Configuration snapshots are immutable; lifecycle and trial execution fields evolve.

CREATE TABLE simulations (
    id                               TEXT NOT NULL PRIMARY KEY,
    name                             TEXT NOT NULL CHECK (length(trim(name)) > 0),
    notes                            TEXT NOT NULL DEFAULT '',
    id_of_variant                    TEXT NOT NULL,
    seed                             INTEGER NOT NULL,
    status                           TEXT NOT NULL CHECK (status IN (
        'queued', 'running', 'pausing', 'paused', 'stopping', 'cancelling',
        'completed', 'stopped', 'cancelled', 'failed'
    )),
    reproducibility                  TEXT NOT NULL CHECK (
        reproducibility IN ('guaranteed', 'bestEffort')
    ),
    fingerprint_of_configuration    TEXT NOT NULL,
    version_of_fingerprint_algorithm INTEGER NOT NULL CHECK (version_of_fingerprint_algorithm > 0),
    json_of_configuration            TEXT NOT NULL,
    count_of_trials_requested        INTEGER NOT NULL CHECK (count_of_trials_requested > 0),
    message_of_failure               TEXT,
    created_at                       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at                       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    started_at                       TEXT,
    finished_at                      TEXT,
    FOREIGN KEY (id_of_variant)
        REFERENCES variants_of_prototype(id)
        ON DELETE RESTRICT
);

CREATE TABLE trials_of_simulation (
    id                      TEXT NOT NULL PRIMARY KEY,
    id_of_simulation        TEXT NOT NULL,
    number_of_trial         INTEGER NOT NULL CHECK (number_of_trial > 0),
    status                  TEXT NOT NULL CHECK (status IN (
        'pending', 'running', 'completed', 'truncated', 'cancelled', 'failed', 'skipped'
    )),
    termination_reason      TEXT CHECK (termination_reason IN (
        'gameEnded', 'maxTurnLimitReached', 'forceCancelled', 'executionFailure',
        'simulationStopped', 'simulationCancelled', 'simulationFailed'
    )),
    json_of_result          TEXT,
    message_of_failure      TEXT,
    created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    started_at              TEXT,
    finished_at             TEXT,
    CHECK (
        (status IN ('pending', 'running') AND termination_reason IS NULL)
        OR (status = 'completed' AND termination_reason = 'gameEnded' AND json_of_result IS NOT NULL)
        OR (status = 'truncated' AND termination_reason = 'maxTurnLimitReached' AND json_of_result IS NOT NULL)
        OR (status = 'cancelled' AND termination_reason = 'forceCancelled')
        OR (status = 'failed' AND termination_reason = 'executionFailure' AND json_of_result IS NULL)
        OR (status = 'skipped' AND termination_reason IN ('simulationStopped', 'simulationCancelled', 'simulationFailed') AND json_of_result IS NULL)
    ),
    FOREIGN KEY (id_of_simulation)
        REFERENCES simulations(id)
        ON DELETE CASCADE,
    UNIQUE (id_of_simulation, number_of_trial)
);

CREATE INDEX ix_simulations_id_of_variant_created_at
    ON simulations (id_of_variant, created_at DESC, id);

CREATE INDEX ix_simulations_status_created_at
    ON simulations (status, created_at, id);

CREATE INDEX ix_trials_of_simulation_id_of_simulation_status_number
    ON trials_of_simulation (id_of_simulation, status, number_of_trial);

-- Keep one active Trial per Simulation. Separate, process-isolated JVM workers allow
-- a bounded number of different Simulations to execute concurrently.
CREATE UNIQUE INDEX ux_one_running_trial_per_simulation
    ON trials_of_simulation (id_of_simulation)
    WHERE status = 'running';

-- Best-effort runs may intentionally repeat the same configuration and seed.
-- Only runs whose complete configured random path is certified are deduplicated.
CREATE UNIQUE INDEX ux_simulations_guaranteed_configuration_and_seed
    ON simulations (fingerprint_of_configuration, seed)
    WHERE reproducibility = 'guaranteed';

-- Enforce the product rule atomically: a new guaranteed run cannot reuse a
-- configuration+seed pair from any historical run, including best-effort runs.
-- Best-effort runs remain repeatable even if a guaranteed run already exists.
CREATE TRIGGER prevent_guaranteed_duplicate_configuration_and_seed
BEFORE INSERT ON simulations
WHEN NEW.reproducibility = 'guaranteed'
    AND EXISTS (
        SELECT 1 FROM simulations
        WHERE fingerprint_of_configuration = NEW.fingerprint_of_configuration
          AND seed = NEW.seed
    )
BEGIN
    SELECT RAISE(ABORT, 'Duplicate guaranteed configuration and seed');
END;

CREATE TRIGGER prevent_update_of_configuration_of_simulation
BEFORE UPDATE OF
    id,
    id_of_variant,
    seed,
    reproducibility,
    fingerprint_of_configuration,
    version_of_fingerprint_algorithm,
    json_of_configuration,
    count_of_trials_requested
ON simulations
BEGIN
    SELECT RAISE(ABORT, 'Simulation configuration is immutable');
END;

CREATE TRIGGER prevent_direct_deletion_of_simulation
BEFORE DELETE ON simulations
BEGIN
    SELECT RAISE(ABORT, 'Simulation history is immutable');
END;

CREATE TRIGGER prevent_update_of_identity_of_trial
BEFORE UPDATE OF id, id_of_simulation, number_of_trial ON trials_of_simulation
BEGIN
    SELECT RAISE(ABORT, 'Trial identity is immutable');
END;


CREATE TRIGGER prevent_direct_deletion_of_trial
BEFORE DELETE ON trials_of_simulation
BEGIN
    SELECT RAISE(ABORT, 'Trial history is immutable');
END;


CREATE TRIGGER prevent_running_trial_unless_simulation_is_running
BEFORE UPDATE OF status ON trials_of_simulation
WHEN NEW.status = 'running'
    AND (SELECT status FROM simulations WHERE id = NEW.id_of_simulation) <> 'running'
BEGIN
    SELECT RAISE(ABORT, 'A trial can run only while its simulation is running');
END;

CREATE TRIGGER prevent_pause_or_finalization_with_running_trial
BEFORE UPDATE OF status ON simulations
WHEN NEW.status IN ('paused', 'completed', 'stopped', 'cancelled', 'failed')
    AND EXISTS (
        SELECT 1 FROM trials_of_simulation
        WHERE id_of_simulation = NEW.id AND status = 'running'
    )
BEGIN
    SELECT RAISE(ABORT, 'A simulation cannot pause or finalize while a trial is running');
END;

CREATE TRIGGER prevent_simulation_completion_with_unresolved_trials
BEFORE UPDATE OF status ON simulations
WHEN NEW.status = 'completed'
    AND EXISTS (
        SELECT 1 FROM trials_of_simulation
        WHERE id_of_simulation = NEW.id AND status NOT IN ('completed', 'truncated')
    )
BEGIN
    SELECT RAISE(ABORT, 'A simulation can complete only after every trial is resolved');
END;
