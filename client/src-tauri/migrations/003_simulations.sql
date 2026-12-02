-- Simulation configuration, persistent queue membership and trial execution records.
-- Configuration snapshots are immutable; lifecycle, queue membership, lease ownership
-- and trial execution fields evolve independently.

CREATE TABLE simulations (
    id                               TEXT NOT NULL PRIMARY KEY,
    name                             TEXT NOT NULL CHECK (length(trim(name)) > 0),
    notes                            TEXT NOT NULL DEFAULT '',
    id_of_variant                    TEXT NOT NULL,
    master_seed                      INTEGER NOT NULL,
    status                           TEXT NOT NULL CHECK (status IN (
        'queued', 'running', 'pausing', 'paused', 'stopping', 'cancelling',
        'completed', 'stopped', 'cancelled', 'failed'
    )),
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

-- New simulations must enter through the persistent queue. Activation is only
-- possible by transitioning the FIFO head to running.
CREATE TRIGGER require_new_simulation_to_enter_as_queued
BEFORE INSERT ON simulations
WHEN NEW.status <> 'queued'
BEGIN
    SELECT RAISE(ABORT, 'A new simulation must enter through the FIFO queue');
END;

-- Only queued simulations have a queue row. AUTOINCREMENT preserves monotonic FIFO
-- ordering after queue rows are removed; resuming inserts a fresh row at the tail.
CREATE TABLE simulation_queue (
    queue_sequence  INTEGER PRIMARY KEY AUTOINCREMENT,
    id_of_simulation TEXT NOT NULL UNIQUE,
    enqueued_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (id_of_simulation)
        REFERENCES simulations(id)
        ON DELETE RESTRICT
);

CREATE TRIGGER prevent_enqueue_of_non_queued_simulation
BEFORE INSERT ON simulation_queue
WHEN (SELECT status FROM simulations WHERE id = NEW.id_of_simulation) <> 'queued'
BEGIN
    SELECT RAISE(ABORT, 'Only queued simulations can enter the simulation queue');
END;

-- Queue membership is controlled exclusively by simulation status transitions.
-- This keeps FIFO order authoritative and prevents a queued simulation from
-- disappearing or being moved ahead by direct row edits.
CREATE TRIGGER prevent_direct_update_of_simulation_queue
BEFORE UPDATE ON simulation_queue
BEGIN
    SELECT RAISE(ABORT, 'Simulation queue order is managed by lifecycle transitions');
END;

CREATE TRIGGER prevent_dequeue_of_queued_simulation
BEFORE DELETE ON simulation_queue
WHEN (SELECT status FROM simulations WHERE id = OLD.id_of_simulation) = 'queued'
BEGIN
    SELECT RAISE(ABORT, 'A queued simulation cannot be removed from the queue directly');
END;

CREATE TRIGGER enqueue_new_queued_simulation
AFTER INSERT ON simulations
WHEN NEW.status = 'queued'
BEGIN
    INSERT INTO simulation_queue (id_of_simulation) VALUES (NEW.id);
END;

CREATE TRIGGER enqueue_resumed_simulation_at_queue_tail
AFTER UPDATE OF status ON simulations
WHEN NEW.status = 'queued' AND OLD.status <> 'queued'
BEGIN
    INSERT INTO simulation_queue (id_of_simulation) VALUES (NEW.id);
END;

CREATE TRIGGER dequeue_simulation_when_it_leaves_queued_state
AFTER UPDATE OF status ON simulations
WHEN NEW.status <> 'queued' AND OLD.status = 'queued'
BEGIN
    DELETE FROM simulation_queue WHERE id_of_simulation = NEW.id;
END;

CREATE TRIGGER prevent_direct_activation_from_nonqueued_status
BEFORE UPDATE OF status ON simulations
WHEN NEW.status = 'running' AND OLD.status <> 'queued'
BEGIN
    SELECT RAISE(ABORT, 'A simulation must be queued before it starts');
END;

CREATE TRIGGER prevent_starting_simulation_without_queue_entry
BEFORE UPDATE OF status ON simulations
WHEN OLD.status = 'queued' AND NEW.status = 'running'
    AND NOT EXISTS (
        SELECT 1 FROM simulation_queue WHERE id_of_simulation = NEW.id
    )
BEGIN
    SELECT RAISE(ABORT, 'A queued simulation must have a queue entry before it starts');
END;

CREATE TRIGGER prevent_starting_simulation_out_of_fifo_order
BEFORE UPDATE OF status ON simulations
WHEN OLD.status = 'queued' AND NEW.status = 'running'
    AND EXISTS (
        SELECT 1
        FROM simulation_queue AS earlier
        INNER JOIN simulation_queue AS requested
            ON requested.id_of_simulation = NEW.id
        WHERE earlier.queue_sequence < requested.queue_sequence
    )
BEGIN
    SELECT RAISE(ABORT, 'An earlier simulation is ahead in the FIFO queue');
END;

-- Exactly one simulation may own the global execution lease. Transitional active
-- states retain it; paused and terminal states release it.
-- The partial unique index is the final database-level guard, even if a lease
-- row is accidentally manipulated outside the normal lifecycle operations.
CREATE UNIQUE INDEX ux_single_active_simulation
    ON simulations ((1))
    WHERE status IN ('running', 'pausing', 'stopping', 'cancelling');

CREATE TABLE simulation_execution_lease (
    singleton       INTEGER NOT NULL PRIMARY KEY CHECK (singleton = 1),
    id_of_simulation TEXT NOT NULL UNIQUE,
    acquired_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (id_of_simulation)
        REFERENCES simulations(id)
        ON DELETE RESTRICT
);

CREATE TRIGGER prevent_insert_of_execution_lease_for_inactive_simulation
BEFORE INSERT ON simulation_execution_lease
WHEN (SELECT status FROM simulations WHERE id = NEW.id_of_simulation)
    NOT IN ('running', 'pausing', 'stopping', 'cancelling')
BEGIN
    SELECT RAISE(ABORT, 'Only an active simulation can own the execution lease');
END;

CREATE TRIGGER prevent_transfer_of_execution_lease
BEFORE UPDATE OF id_of_simulation ON simulation_execution_lease
WHEN NEW.id_of_simulation <> OLD.id_of_simulation
BEGIN
    SELECT RAISE(ABORT, 'The execution lease cannot be transferred directly');
END;

CREATE TRIGGER prevent_release_of_active_simulation_lease
BEFORE DELETE ON simulation_execution_lease
WHEN (SELECT status FROM simulations WHERE id = OLD.id_of_simulation)
    IN ('running', 'pausing', 'stopping', 'cancelling')
BEGIN
    SELECT RAISE(ABORT, 'An active simulation cannot release its execution lease');
END;

CREATE TRIGGER prevent_simulation_activation_when_execution_lease_is_occupied
BEFORE UPDATE OF status ON simulations
WHEN NEW.status IN ('running', 'pausing', 'stopping', 'cancelling')
    AND EXISTS (
        SELECT 1 FROM simulation_execution_lease
        WHERE id_of_simulation <> NEW.id
    )
BEGIN
    SELECT RAISE(ABORT, 'Another simulation already owns the execution lease');
END;

CREATE TRIGGER acquire_or_retain_execution_lease_for_active_simulation
AFTER UPDATE OF status ON simulations
WHEN NEW.status IN ('running', 'pausing', 'stopping', 'cancelling')
BEGIN
    INSERT INTO simulation_execution_lease (singleton, id_of_simulation)
    VALUES (1, NEW.id)
    ON CONFLICT(singleton) DO NOTHING;
END;

CREATE TRIGGER release_execution_lease_when_simulation_becomes_inactive
AFTER UPDATE OF status ON simulations
WHEN NEW.status NOT IN ('running', 'pausing', 'stopping', 'cancelling')
BEGIN
    DELETE FROM simulation_execution_lease WHERE id_of_simulation = NEW.id;
END;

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
    worker_id               TEXT CHECK (worker_id IS NULL OR length(trim(worker_id)) > 0),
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

CREATE UNIQUE INDEX ux_running_trial_per_worker
    ON trials_of_simulation (worker_id)
    WHERE status = 'running' AND worker_id IS NOT NULL;

CREATE TRIGGER require_new_trial_to_enter_as_pending
BEFORE INSERT ON trials_of_simulation
WHEN NEW.status <> 'pending' OR NEW.worker_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'A new trial must enter as pending without a worker assignment');
END;

CREATE TRIGGER prevent_initial_worker_assignment_unless_trial_is_running
BEFORE UPDATE OF worker_id ON trials_of_simulation
WHEN OLD.worker_id IS NULL AND NEW.worker_id IS NOT NULL AND NEW.status <> 'running'
BEGIN
    SELECT RAISE(ABORT, 'A worker can be assigned only while a trial is running');
END;

CREATE TRIGGER prevent_reassignment_of_trial_worker
BEFORE UPDATE OF worker_id ON trials_of_simulation
WHEN OLD.worker_id IS NOT NULL AND NEW.worker_id IS NOT OLD.worker_id
BEGIN
    SELECT RAISE(ABORT, 'A trial worker assignment is immutable');
END;

-- Configuration snapshots remain immutable. The master seed is part of the snapshot
-- and may be changed only by creating a new simulation.
CREATE TRIGGER prevent_update_of_configuration_of_simulation
BEFORE UPDATE OF
    id,
    id_of_variant,
    master_seed,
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
