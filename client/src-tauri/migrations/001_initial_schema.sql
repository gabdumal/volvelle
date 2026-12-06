-- Projects and their source prototypes.
-- Prototype source is immutable after import.

CREATE TABLE projects (
    id          TEXT NOT NULL PRIMARY KEY,
    name        TEXT NOT NULL,
    key_of_name TEXT NOT NULL,
    notes       TEXT NOT NULL
);

CREATE TABLE prototypes (
    id                  TEXT NOT NULL PRIMARY KEY,
    id_of_project       TEXT NOT NULL,
    name                TEXT NOT NULL,
    key_of_name         TEXT NOT NULL,
    notes               TEXT NOT NULL,
    name_of_source_file TEXT NOT NULL,
    content             TEXT NOT NULL,
    FOREIGN KEY (id_of_project)
        REFERENCES projects(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_projects_key_of_name
    ON projects (key_of_name);

CREATE UNIQUE INDEX ux_prototypes_id_of_project_key_of_name
    ON prototypes (id_of_project, key_of_name);

CREATE TRIGGER prevent_update_of_content_of_prototype
BEFORE UPDATE OF content ON prototypes
WHEN NEW.content IS NOT OLD.content
BEGIN
    SELECT RAISE(ABORT, 'Prototype content is immutable');
END;

-- Immutable Ludii inspection data. Origin definitions are independent of compiled variants.
CREATE TABLE inspection_of_prototype (
    id_of_prototype                               TEXT NOT NULL PRIMARY KEY,
    json_of_metadata_of_game                      TEXT NOT NULL,
    json_of_inspection                             TEXT NOT NULL,
    count_of_automatic_base_configurations        INTEGER NOT NULL DEFAULT 0 CHECK (count_of_automatic_base_configurations >= 0),
    count_of_successful_automatic_base_configurations INTEGER NOT NULL DEFAULT 0 CHECK (count_of_successful_automatic_base_configurations >= 0),
    count_of_failed_automatic_base_configurations INTEGER NOT NULL DEFAULT 0 CHECK (count_of_failed_automatic_base_configurations >= 0),
    CHECK (
        count_of_successful_automatic_base_configurations
        + count_of_failed_automatic_base_configurations
        = count_of_automatic_base_configurations
    ),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE TABLE option_categories_of_prototype (
    id                    TEXT NOT NULL PRIMARY KEY,
    id_of_prototype       TEXT NOT NULL,
    tag                   TEXT NOT NULL,
    heading               TEXT NOT NULL,
    declaration_order     INTEGER NOT NULL CHECK (declaration_order >= 0),
    json_of_argument_tags TEXT NOT NULL,
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, heading),
    UNIQUE (id_of_prototype, declaration_order),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE TABLE option_items_of_category (
    id                    TEXT NOT NULL PRIMARY KEY,
    id_of_option_category TEXT NOT NULL,
    id_of_prototype       TEXT NOT NULL,
    selection             TEXT NOT NULL,
    json_of_headings_of_menu TEXT NOT NULL,
    description           TEXT,
    priority              INTEGER NOT NULL,
    declaration_order     INTEGER NOT NULL CHECK (declaration_order >= 0),
    json_of_arguments     TEXT NOT NULL,
    UNIQUE (id, id_of_option_category, id_of_prototype),
    UNIQUE (id_of_option_category, selection),
    UNIQUE (id_of_option_category, declaration_order),
    FOREIGN KEY (id_of_option_category, id_of_prototype)
        REFERENCES option_categories_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE origin_definitions_of_prototype (
    id                TEXT NOT NULL PRIMARY KEY,
    id_of_prototype   TEXT NOT NULL,
    kind              TEXT NOT NULL CHECK (kind IN ('defaultGame', 'ruleset')),
    display_name      TEXT NOT NULL,
    declaration_order INTEGER NOT NULL CHECK (declaration_order >= 0),
    priority          INTEGER NOT NULL DEFAULT 0,
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, declaration_order),
    UNIQUE (id_of_prototype, kind, display_name),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_single_default_game_origin_definition
    ON origin_definitions_of_prototype (id_of_prototype)
    WHERE kind = 'defaultGame';

CREATE TABLE origin_definition_categories (
    id_of_origin_definition TEXT NOT NULL,
    id_of_option_category   TEXT NOT NULL,
    id_of_prototype         TEXT NOT NULL,
    selection_mode          TEXT NOT NULL CHECK (selection_mode IN ('fixed', 'variation')),
    id_of_base_option_item  TEXT NOT NULL,
    PRIMARY KEY (id_of_origin_definition, id_of_option_category),
    UNIQUE (id_of_origin_definition, id_of_option_category, id_of_prototype),
    FOREIGN KEY (id_of_origin_definition, id_of_prototype)
        REFERENCES origin_definitions_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option_category, id_of_prototype)
        REFERENCES option_categories_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_base_option_item, id_of_option_category, id_of_prototype)
        REFERENCES option_items_of_category(id, id_of_option_category, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE origin_definition_items (
    id_of_origin_definition TEXT NOT NULL,
    id_of_option_category   TEXT NOT NULL,
    id_of_option_item       TEXT NOT NULL,
    id_of_prototype         TEXT NOT NULL,
    is_base_selection       INTEGER NOT NULL CHECK (is_base_selection IN (0, 1)),
    PRIMARY KEY (id_of_origin_definition, id_of_option_category, id_of_option_item),
    FOREIGN KEY (id_of_origin_definition, id_of_option_category, id_of_prototype)
        REFERENCES origin_definition_categories(
            id_of_origin_definition, id_of_option_category, id_of_prototype
        ) ON DELETE CASCADE,
    FOREIGN KEY (id_of_option_item, id_of_option_category, id_of_prototype)
        REFERENCES option_items_of_category(id, id_of_option_category, id_of_prototype)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_one_base_item_per_origin_definition_category
    ON origin_definition_items (id_of_origin_definition, id_of_option_category)
    WHERE is_base_selection = 1;

-- The inspection row is inserted last and seals the option/origin definition set.
-- These records can never be extended after inspection has been committed.
CREATE TRIGGER prevent_insert_of_option_category_after_inspection
BEFORE INSERT ON option_categories_of_prototype
WHEN EXISTS (SELECT 1 FROM inspection_of_prototype WHERE id_of_prototype = NEW.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Option categories are immutable after Prototype inspection'); END;

CREATE TRIGGER prevent_insert_of_option_item_after_inspection
BEFORE INSERT ON option_items_of_category
WHEN EXISTS (SELECT 1 FROM inspection_of_prototype WHERE id_of_prototype = NEW.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Option items are immutable after Prototype inspection'); END;

CREATE TRIGGER prevent_insert_of_origin_definition_after_inspection
BEFORE INSERT ON origin_definitions_of_prototype
WHEN EXISTS (SELECT 1 FROM inspection_of_prototype WHERE id_of_prototype = NEW.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definitions are immutable after Prototype inspection'); END;

CREATE TRIGGER prevent_insert_of_origin_definition_category_after_inspection
BEFORE INSERT ON origin_definition_categories
WHEN EXISTS (SELECT 1 FROM inspection_of_prototype WHERE id_of_prototype = NEW.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definition categories are immutable after Prototype inspection'); END;

CREATE TRIGGER prevent_insert_of_origin_definition_item_after_inspection
BEFORE INSERT ON origin_definition_items
WHEN EXISTS (SELECT 1 FROM inspection_of_prototype WHERE id_of_prototype = NEW.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definition selections are immutable after Prototype inspection'); END;

CREATE TABLE variants_of_prototype (
    id                       TEXT NOT NULL PRIMARY KEY,
    id_of_prototype          TEXT NOT NULL,
    name                     TEXT,
    key_of_name              TEXT,
    notes                    TEXT NOT NULL,
    fingerprint              TEXT NOT NULL,
    version_of_fingerprint   INTEGER NOT NULL CHECK (version_of_fingerprint > 0),
    json_of_options_in_effect TEXT NOT NULL,
    json_of_metadata_of_game TEXT NOT NULL,
    CHECK (
        (name IS NULL AND key_of_name IS NULL)
        OR (name IS NOT NULL AND key_of_name IS NOT NULL AND trim(name) <> '')
    ),
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, fingerprint),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_variants_of_prototype_id_of_prototype_key_of_name
    ON variants_of_prototype (id_of_prototype, key_of_name)
    WHERE key_of_name IS NOT NULL;

CREATE TABLE variant_option_selections (
    id_of_variant         TEXT NOT NULL,
    id_of_option_category TEXT NOT NULL,
    id_of_option_item     TEXT NOT NULL,
    id_of_prototype       TEXT NOT NULL,
    PRIMARY KEY (id_of_variant, id_of_option_category),
    FOREIGN KEY (id_of_variant, id_of_prototype)
        REFERENCES variants_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option_category, id_of_prototype)
        REFERENCES option_categories_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option_item, id_of_option_category, id_of_prototype)
        REFERENCES option_items_of_category(id, id_of_option_category, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE origins_of_variant (
    id_of_variant          TEXT NOT NULL,
    id_of_origin_definition TEXT NOT NULL,
    id_of_prototype        TEXT NOT NULL,
    PRIMARY KEY (id_of_variant, id_of_origin_definition),
    FOREIGN KEY (id_of_variant, id_of_prototype)
        REFERENCES variants_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_origin_definition, id_of_prototype)
        REFERENCES origin_definitions_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE activation_of_variant (
    id_of_variant TEXT NOT NULL PRIMARY KEY,
    is_active     INTEGER NOT NULL CHECK (is_active IN (0, 1)),
    FOREIGN KEY (id_of_variant) REFERENCES variants_of_prototype(id) ON DELETE CASCADE
);

CREATE TABLE diagnostics_of_variant (
    id_of_diagnostic           INTEGER PRIMARY KEY AUTOINCREMENT,
    id_of_prototype            TEXT NOT NULL,
    severity                   TEXT NOT NULL CHECK (severity IN ('warning', 'error')),
    code                       TEXT NOT NULL,
    message                    TEXT NOT NULL,
    details                    TEXT,
    json_of_options_of_request TEXT NOT NULL,
    json_of_origins             TEXT NOT NULL,
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE INDEX ix_diagnostics_of_variant_id_of_prototype
    ON diagnostics_of_variant (id_of_prototype, id_of_diagnostic);
CREATE INDEX ix_origin_definitions_of_prototype_declaration_order
    ON origin_definitions_of_prototype (id_of_prototype, declaration_order, id);
CREATE INDEX ix_variants_of_prototype_id_of_prototype_created
    ON variants_of_prototype (id_of_prototype, id);
CREATE INDEX ix_origins_of_variant_id_of_origin_definition
    ON origins_of_variant (id_of_origin_definition, id_of_variant);

-- Prototype configuration definitions are immutable. They can be removed only by
-- deleting the owning prototype (the parent row is already gone during FK cascades).
CREATE TRIGGER prevent_update_of_inspection_of_prototype
BEFORE UPDATE ON inspection_of_prototype
BEGIN SELECT RAISE(ABORT, 'Prototype inspection metadata is immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_inspection_of_prototype
BEFORE DELETE ON inspection_of_prototype
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Prototype inspection metadata can only be deleted with its prototype'); END;

CREATE TRIGGER prevent_update_of_option_category
BEFORE UPDATE ON option_categories_of_prototype
BEGIN SELECT RAISE(ABORT, 'Option categories are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_category
BEFORE DELETE ON option_categories_of_prototype
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Option categories can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_update_of_option_item
BEFORE UPDATE ON option_items_of_category
BEGIN SELECT RAISE(ABORT, 'Option items are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_item
BEFORE DELETE ON option_items_of_category
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Option items can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_update_of_origin_definition
BEFORE UPDATE ON origin_definitions_of_prototype
BEGIN SELECT RAISE(ABORT, 'Origin Definitions are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_origin_definition
BEFORE DELETE ON origin_definitions_of_prototype
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definitions can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_update_of_origin_definition_category
BEFORE UPDATE ON origin_definition_categories
BEGIN SELECT RAISE(ABORT, 'Origin Definition categories are immutable'); END;

CREATE TRIGGER prevent_update_of_origin_definition_item
BEFORE UPDATE ON origin_definition_items
BEGIN SELECT RAISE(ABORT, 'Origin Definition selections are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_origin_definition_category
BEFORE DELETE ON origin_definition_categories
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definition categories can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_direct_deletion_of_origin_definition_item
BEFORE DELETE ON origin_definition_items
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definition selections can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_update_of_compiled_data_of_variant
BEFORE UPDATE OF
    id,
    id_of_prototype,
    fingerprint,
    version_of_fingerprint,
    json_of_options_in_effect,
    json_of_metadata_of_game
ON variants_of_prototype
BEGIN SELECT RAISE(ABORT, 'Compiled variant data is immutable'); END;

CREATE TRIGGER prevent_update_of_variant_option_selection
BEFORE UPDATE ON variant_option_selections
BEGIN SELECT RAISE(ABORT, 'Variant option selections are immutable'); END;

CREATE TRIGGER prevent_update_of_origin_attribution
BEFORE UPDATE ON origins_of_variant
BEGIN SELECT RAISE(ABORT, 'Variant origin attributions are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_variant_option_selection
BEFORE DELETE ON variant_option_selections
WHEN EXISTS (SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant)
BEGIN SELECT RAISE(ABORT, 'Variant selections can only be deleted with their Variant'); END;

CREATE TRIGGER prevent_direct_deletion_of_activation_of_variant
BEFORE DELETE ON activation_of_variant
WHEN EXISTS (SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant)
BEGIN SELECT RAISE(ABORT, 'Variant activation can only be deleted with its Variant'); END;

CREATE TRIGGER prevent_update_of_identity_of_activation_of_variant
BEFORE UPDATE OF id_of_variant ON activation_of_variant
BEGIN SELECT RAISE(ABORT, 'Variant activation identity is immutable'); END;

CREATE TRIGGER prevent_update_of_diagnostic_of_variant
BEFORE UPDATE ON diagnostics_of_variant
BEGIN SELECT RAISE(ABORT, 'Variant diagnostics are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_diagnostic_of_variant
BEFORE DELETE ON diagnostics_of_variant
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Variant diagnostics can only be deleted with their prototype'); END;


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

CREATE TRIGGER prevent_update_of_identity_of_trial
BEFORE UPDATE OF id, id_of_simulation, number_of_trial ON trials_of_simulation
BEGIN
    SELECT RAISE(ABORT, 'Trial identity is immutable');
END;

CREATE TRIGGER prevent_direct_deletion_of_trial
BEFORE DELETE ON trials_of_simulation
WHEN EXISTS (SELECT 1 FROM simulations WHERE id = OLD.id_of_simulation)
BEGIN
    SELECT RAISE(ABORT, 'Trial history can only be deleted with its simulation');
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

CREATE TRIGGER prevent_deletion_of_nonterminal_simulation
BEFORE DELETE ON simulations
WHEN OLD.status NOT IN ('completed', 'stopped', 'cancelled', 'failed')
BEGIN
    SELECT RAISE(ABORT, 'A simulation must be inactive and terminal before it can be deleted');
END;
