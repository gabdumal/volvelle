-- Canonical baseline for the initial Volvelle SQLite data model.
-- This migration creates the initial schema directly; it does not upgrade legacy databases.

-- Tables.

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

CREATE TABLE options_of_prototype (
    id                TEXT NOT NULL PRIMARY KEY,
    id_of_prototype   TEXT NOT NULL,
    name              TEXT NOT NULL,
    declaration_order INTEGER NOT NULL CHECK (declaration_order >= 0),
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, name),
    UNIQUE (id_of_prototype, declaration_order),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE TABLE items_of_option (
    id                TEXT NOT NULL PRIMARY KEY,
    id_of_option      TEXT NOT NULL,
    id_of_prototype   TEXT NOT NULL,
    name              TEXT NOT NULL,
    description       TEXT,
    declaration_order INTEGER NOT NULL CHECK (declaration_order >= 0),
    UNIQUE (id, id_of_option, id_of_prototype),
    UNIQUE (id_of_option, name),
    UNIQUE (id_of_option, declaration_order),
    FOREIGN KEY (id_of_option, id_of_prototype)
        REFERENCES options_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE origin_definitions_of_prototype (
    id                TEXT NOT NULL PRIMARY KEY,
    id_of_prototype   TEXT NOT NULL,
    kind              TEXT NOT NULL CHECK (kind IN ('defaultGame', 'ruleset')),
    display_name      TEXT NOT NULL,
    declaration_order INTEGER NOT NULL CHECK (declaration_order >= 0),
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, declaration_order),
    UNIQUE (id_of_prototype, kind, display_name),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE TABLE options_of_origin_definition (
    id_of_origin_definition TEXT NOT NULL,
    id_of_option            TEXT NOT NULL,
    id_of_prototype         TEXT NOT NULL,
    selection_mode          TEXT NOT NULL CHECK (selection_mode IN ('fixed', 'variation')),
    id_of_base_item         TEXT NOT NULL,
    PRIMARY KEY (id_of_origin_definition, id_of_option),
    UNIQUE (id_of_origin_definition, id_of_option, id_of_prototype),
    FOREIGN KEY (id_of_origin_definition, id_of_prototype)
        REFERENCES origin_definitions_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option, id_of_prototype)
        REFERENCES options_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_base_item, id_of_option, id_of_prototype)
        REFERENCES items_of_option(id, id_of_option, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE items_allowed_by_origin_option (
    id_of_origin_definition TEXT NOT NULL,
    id_of_option            TEXT NOT NULL,
    id_of_option_item       TEXT NOT NULL,
    id_of_prototype         TEXT NOT NULL,
    PRIMARY KEY (id_of_origin_definition, id_of_option, id_of_option_item),
    FOREIGN KEY (id_of_origin_definition, id_of_option, id_of_prototype)
        REFERENCES options_of_origin_definition(
            id_of_origin_definition, id_of_option, id_of_prototype
        ) ON DELETE CASCADE,
    FOREIGN KEY (id_of_option_item, id_of_option, id_of_prototype)
        REFERENCES items_of_option(id, id_of_option, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE variants_of_prototype (
    id                     TEXT NOT NULL PRIMARY KEY,
    id_of_prototype        TEXT NOT NULL,
    name                   TEXT,
    key_of_name            TEXT,
    notes                  TEXT NOT NULL,
    fingerprint            TEXT NOT NULL,
    version_of_fingerprint INTEGER NOT NULL CHECK (version_of_fingerprint > 0),
    is_active               INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
    CHECK (
        (name IS NULL AND key_of_name IS NULL)
        OR (name IS NOT NULL AND key_of_name IS NOT NULL AND trim(name) <> '')
    ),
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, fingerprint),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE TABLE option_selections_of_variant (
    id_of_variant     TEXT NOT NULL,
    id_of_option      TEXT NOT NULL,
    id_of_option_item TEXT NOT NULL,
    id_of_prototype   TEXT NOT NULL,
    PRIMARY KEY (id_of_variant, id_of_option),
    FOREIGN KEY (id_of_variant, id_of_prototype)
        REFERENCES variants_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option, id_of_prototype)
        REFERENCES options_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option_item, id_of_option, id_of_prototype)
        REFERENCES items_of_option(id, id_of_option, id_of_prototype)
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


CREATE TABLE simulations (
    id                               TEXT NOT NULL PRIMARY KEY,
    name                             TEXT NOT NULL CHECK (length(trim(name)) > 0),
    notes                            TEXT NOT NULL DEFAULT '',
    id_of_variant                    TEXT NOT NULL,
    master_seed                      INTEGER NOT NULL,
    status                           TEXT NOT NULL CHECK (status IN (
        'queued', 'running', 'pausing', 'paused',
        'completed', 'cancelled', 'failed'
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

CREATE TABLE simulation_queue (
    queue_sequence  INTEGER PRIMARY KEY AUTOINCREMENT,
    id_of_simulation TEXT NOT NULL UNIQUE,
    enqueued_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (id_of_simulation)
        REFERENCES simulations(id)
        ON DELETE RESTRICT
);

CREATE TABLE simulation_execution_lease (
    singleton       INTEGER NOT NULL PRIMARY KEY CHECK (singleton = 1),
    id_of_simulation TEXT NOT NULL UNIQUE,
    acquired_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (id_of_simulation)
        REFERENCES simulations(id)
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

CREATE TABLE trial_attempts (
    id                  TEXT NOT NULL PRIMARY KEY,
    id_of_trial         TEXT NOT NULL,
    attempt_number      INTEGER NOT NULL CHECK (attempt_number > 0),
    status              TEXT NOT NULL CHECK (status IN (
        'running', 'completed', 'failed', 'interrupted', 'cancelled'
    )),
    worker_instance_id  TEXT NOT NULL CHECK (length(trim(worker_instance_id)) > 0),
    slot_index          INTEGER NOT NULL CHECK (slot_index >= 0),
    started_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    finished_at         TEXT,
    failure_code        TEXT,
    message_of_failure  TEXT,
    UNIQUE (id_of_trial, attempt_number),
    FOREIGN KEY (id_of_trial) REFERENCES trials_of_simulation(id) ON DELETE CASCADE,
    CHECK (
        (status = 'running' AND finished_at IS NULL)
        OR (status <> 'running' AND finished_at IS NOT NULL)
    )
);

-- Indexes.

CREATE UNIQUE INDEX ux_projects_key_of_name
    ON projects (key_of_name);

CREATE UNIQUE INDEX ux_prototypes_id_of_project_key_of_name
    ON prototypes (id_of_project, key_of_name);

CREATE UNIQUE INDEX ux_single_default_game_origin_definition
    ON origin_definitions_of_prototype (id_of_prototype)
    WHERE kind = 'defaultGame';

CREATE UNIQUE INDEX ux_variants_of_prototype_id_of_prototype_key_of_name
    ON variants_of_prototype (id_of_prototype, key_of_name)
    WHERE key_of_name IS NOT NULL;

CREATE INDEX ix_options_of_prototype_declaration_order
    ON options_of_prototype (id_of_prototype, declaration_order, id);

CREATE INDEX ix_items_of_option_declaration_order
    ON items_of_option (id_of_option, declaration_order, id);

CREATE INDEX ix_origin_definitions_of_prototype_declaration_order
    ON origin_definitions_of_prototype (id_of_prototype, declaration_order, id);

CREATE INDEX ix_options_of_origin_definition_id_of_option
    ON options_of_origin_definition (id_of_option, id_of_origin_definition);

CREATE INDEX ix_items_allowed_by_origin_option_id_of_option_item
    ON items_allowed_by_origin_option (id_of_option_item, id_of_origin_definition);

CREATE INDEX ix_variants_of_prototype_id_of_prototype_created
    ON variants_of_prototype (id_of_prototype, id);

CREATE INDEX ix_option_selections_of_variant_id_of_option_item
    ON option_selections_of_variant (id_of_option, id_of_option_item, id_of_variant);

CREATE INDEX ix_origins_of_variant_id_of_origin_definition
    ON origins_of_variant (id_of_origin_definition, id_of_variant);

CREATE UNIQUE INDEX ux_single_active_simulation
    ON simulations ((1))
    WHERE status IN ('running', 'pausing');

CREATE INDEX ix_simulations_id_of_variant_created_at
    ON simulations (id_of_variant, created_at DESC, id);

CREATE INDEX ix_simulations_status_created_at
    ON simulations (status, created_at, id);

CREATE INDEX ix_trials_of_simulation_id_of_simulation_status_number
    ON trials_of_simulation (id_of_simulation, status, number_of_trial);

CREATE UNIQUE INDEX ux_one_running_attempt_per_trial
    ON trial_attempts (id_of_trial)
    WHERE status = 'running';

CREATE UNIQUE INDEX ux_running_attempt_per_worker_slot
    ON trial_attempts (worker_instance_id, slot_index)
    WHERE status = 'running';

CREATE INDEX ix_trial_attempts_by_worker
    ON trial_attempts (worker_instance_id, started_at);

CREATE INDEX ix_trial_attempts_by_worker_slot
    ON trial_attempts (worker_instance_id, slot_index, started_at);


-- Triggers.

CREATE TRIGGER prevent_update_of_content_of_prototype
BEFORE UPDATE OF content ON prototypes
WHEN NEW.content IS NOT OLD.content
BEGIN
    SELECT RAISE(ABORT, 'Prototype content is immutable');
END;

CREATE TRIGGER prevent_insert_of_option_after_origin_inspection
BEFORE INSERT ON options_of_prototype
WHEN EXISTS (
    SELECT 1 FROM origin_definitions_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Options cannot be added after origin inspection');
END;

CREATE TRIGGER prevent_update_of_option_of_prototype
BEFORE UPDATE ON options_of_prototype
BEGIN SELECT RAISE(ABORT, 'Options are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_of_prototype
BEFORE DELETE ON options_of_prototype
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Options can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_insert_of_item_after_origin_inspection
BEFORE INSERT ON items_of_option
WHEN EXISTS (
    SELECT 1 FROM origin_definitions_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Items cannot be added after origin inspection');
END;

CREATE TRIGGER prevent_update_of_item_of_option
BEFORE UPDATE ON items_of_option
BEGIN SELECT RAISE(ABORT, 'Items are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_item_of_option
BEFORE DELETE ON items_of_option
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Items can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_insert_of_origin_definition_after_variant_creation
BEFORE INSERT ON origin_definitions_of_prototype
WHEN EXISTS (
    SELECT 1 FROM variants_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Origin definitions cannot be added after variant creation');
END;

CREATE TRIGGER prevent_update_of_origin_definition
BEFORE UPDATE ON origin_definitions_of_prototype
BEGIN SELECT RAISE(ABORT, 'Origin definitions are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_origin_definition
BEFORE DELETE ON origin_definitions_of_prototype
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin definitions can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_insert_of_option_definition_after_variant_creation
BEFORE INSERT ON options_of_origin_definition
WHEN EXISTS (
    SELECT 1 FROM variants_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Origin option definitions cannot be added after variant creation');
END;

CREATE TRIGGER prevent_variation_in_default_game_origin
BEFORE INSERT ON options_of_origin_definition
WHEN NEW.selection_mode = 'variation'
    AND (
        SELECT kind
        FROM origin_definitions_of_prototype
        WHERE id = NEW.id_of_origin_definition
    ) = 'defaultGame'
BEGIN
    SELECT RAISE(ABORT, 'The Default game Origin must use fixed Items');
END;

CREATE TRIGGER insert_base_item_into_allowed_items
AFTER INSERT ON options_of_origin_definition
BEGIN
    INSERT INTO items_allowed_by_origin_option (
        id_of_origin_definition,
        id_of_option,
        id_of_option_item,
        id_of_prototype
    ) VALUES (
        NEW.id_of_origin_definition,
        NEW.id_of_option,
        NEW.id_of_base_item,
        NEW.id_of_prototype
    );
END;

CREATE TRIGGER prevent_insert_of_non_base_item_for_fixed_origin_option
BEFORE INSERT ON items_allowed_by_origin_option
WHEN (
    SELECT selection_mode
    FROM options_of_origin_definition
    WHERE id_of_origin_definition = NEW.id_of_origin_definition
        AND id_of_option = NEW.id_of_option
) = 'fixed'
AND NEW.id_of_option_item <> (
    SELECT id_of_base_item
    FROM options_of_origin_definition
    WHERE id_of_origin_definition = NEW.id_of_origin_definition
        AND id_of_option = NEW.id_of_option
)
BEGIN
    SELECT RAISE(ABORT, 'A fixed origin option can only allow its base item');
END;

CREATE TRIGGER prevent_insert_of_allowed_item_after_variant_creation
BEFORE INSERT ON items_allowed_by_origin_option
WHEN EXISTS (
    SELECT 1
    FROM origin_definitions_of_prototype AS origin
    INNER JOIN variants_of_prototype AS variant
        ON variant.id_of_prototype = origin.id_of_prototype
    WHERE origin.id = NEW.id_of_origin_definition
)
BEGIN
    SELECT RAISE(ABORT, 'Allowed Items cannot be added after variant creation');
END;

CREATE TRIGGER prevent_update_of_option_definition_of_origin
BEFORE UPDATE ON options_of_origin_definition
BEGIN SELECT RAISE(ABORT, 'Origin option definitions are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_definition_of_origin
BEFORE DELETE ON options_of_origin_definition
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin option definitions can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_update_of_allowed_item_of_origin_option
BEFORE UPDATE ON items_allowed_by_origin_option
BEGIN SELECT RAISE(ABORT, 'Allowed origin items are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_allowed_item_of_origin_option
BEFORE DELETE ON items_allowed_by_origin_option
WHEN EXISTS (
    SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype
)
BEGIN SELECT RAISE(ABORT, 'Allowed origin items can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_deletion_of_base_item_from_origin_option
BEFORE DELETE ON items_allowed_by_origin_option
WHEN EXISTS (
    SELECT 1
    FROM options_of_origin_definition
    WHERE id_of_origin_definition = OLD.id_of_origin_definition
        AND id_of_option = OLD.id_of_option
        AND id_of_base_item = OLD.id_of_option_item
)
BEGIN SELECT RAISE(ABORT, 'An origin base item must remain allowed'); END;

CREATE TRIGGER require_complete_origin_inspection_before_variant_creation
BEFORE INSERT ON variants_of_prototype
WHEN (
    SELECT COUNT(*)
    FROM origin_definitions_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
        AND kind = 'defaultGame'
) <> 1
OR EXISTS (
    SELECT 1
    FROM origin_definitions_of_prototype AS origin
    WHERE origin.id_of_prototype = NEW.id_of_prototype
        AND (
            SELECT COUNT(*)
            FROM options_of_origin_definition AS origin_option
            WHERE origin_option.id_of_origin_definition = origin.id
        ) <> (
            SELECT COUNT(*)
            FROM options_of_prototype
            WHERE id_of_prototype = NEW.id_of_prototype
        )
)
BEGIN
    SELECT RAISE(ABORT, 'Every Origin must define every Option before Variant creation');
END;

CREATE TRIGGER prevent_update_of_compiled_data_of_variant
BEFORE UPDATE OF
    id,
    id_of_prototype,
    fingerprint,
    version_of_fingerprint
ON variants_of_prototype
BEGIN SELECT RAISE(ABORT, 'Compiled variant data is immutable'); END;

CREATE TRIGGER prevent_update_of_origin_attribution
BEFORE UPDATE ON origins_of_variant
BEGIN SELECT RAISE(ABORT, 'Variant origin attributions are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_origin_attribution
BEFORE DELETE ON origins_of_variant
WHEN EXISTS (
    SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant
)
BEGIN
    SELECT RAISE(ABORT, 'Variant origin attributions can only be deleted with their variant');
END;



CREATE TRIGGER require_new_simulation_to_enter_as_queued
BEFORE INSERT ON simulations
WHEN NEW.status <> 'queued'
BEGIN
    SELECT RAISE(ABORT, 'A new simulation must enter through the FIFO queue');
END;

CREATE TRIGGER prevent_enqueue_of_non_queued_simulation
BEFORE INSERT ON simulation_queue
WHEN (SELECT status FROM simulations WHERE id = NEW.id_of_simulation) <> 'queued'
BEGIN
    SELECT RAISE(ABORT, 'Only queued simulations can enter the simulation queue');
END;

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

CREATE TRIGGER prevent_insert_of_execution_lease_for_inactive_simulation
BEFORE INSERT ON simulation_execution_lease
WHEN (SELECT status FROM simulations WHERE id = NEW.id_of_simulation)
    NOT IN ('running', 'pausing')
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
    IN ('running', 'pausing')
BEGIN
    SELECT RAISE(ABORT, 'An active simulation cannot release its execution lease');
END;

CREATE TRIGGER prevent_simulation_activation_when_execution_lease_is_occupied
BEFORE UPDATE OF status ON simulations
WHEN NEW.status IN ('running', 'pausing')
    AND EXISTS (
        SELECT 1 FROM simulation_execution_lease
        WHERE id_of_simulation <> NEW.id
    )
BEGIN
    SELECT RAISE(ABORT, 'Another simulation already owns the execution lease');
END;

CREATE TRIGGER acquire_or_retain_execution_lease_for_active_simulation
AFTER UPDATE OF status ON simulations
WHEN NEW.status IN ('running', 'pausing')
BEGIN
    INSERT INTO simulation_execution_lease (singleton, id_of_simulation)
    VALUES (1, NEW.id)
    ON CONFLICT(singleton) DO NOTHING;
END;

CREATE TRIGGER release_execution_lease_when_simulation_becomes_inactive
AFTER UPDATE OF status ON simulations
WHEN NEW.status NOT IN ('running', 'pausing')
BEGIN
    DELETE FROM simulation_execution_lease WHERE id_of_simulation = NEW.id;
END;

CREATE TRIGGER require_new_trial_to_enter_as_pending
BEFORE INSERT ON trials_of_simulation
WHEN NEW.status <> 'pending'
BEGIN
    SELECT RAISE(ABORT, 'A new trial must enter as pending');
END;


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
WHEN NEW.status IN ('paused', 'completed', 'cancelled', 'failed')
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
WHEN OLD.status NOT IN ('completed', 'cancelled', 'failed')
BEGIN
    SELECT RAISE(ABORT, 'A simulation must be inactive and terminal before it can be deleted');
END;

CREATE TRIGGER prevent_insert_of_active_variant
BEFORE INSERT ON variants_of_prototype
WHEN NEW.is_active = 1
BEGIN
    SELECT RAISE(ABORT, 'A Variant must be inserted inactive and activated after its selections are stored');
END;

CREATE TRIGGER prevent_activation_of_variant_with_incomplete_selections
BEFORE UPDATE OF is_active ON variants_of_prototype
WHEN NEW.is_active = 1
    AND OLD.is_active = 0
    AND EXISTS (
        SELECT 1
        FROM options_of_prototype AS option
        WHERE option.id_of_prototype = NEW.id_of_prototype
            AND NOT EXISTS (
                SELECT 1
                FROM option_selections_of_variant AS selection
                WHERE selection.id_of_variant = NEW.id
                    AND selection.id_of_option = option.id
            )
    )
BEGIN
    SELECT RAISE(ABORT, 'A Variant must select one Item for every Option before activation');
END;

CREATE TRIGGER prevent_insert_of_option_selection_after_variant_finalization
BEFORE INSERT ON option_selections_of_variant
WHEN EXISTS (SELECT 1 FROM origins_of_variant WHERE id_of_variant = NEW.id_of_variant)
BEGIN SELECT RAISE(ABORT, 'Variant option selections are immutable after creation'); END;

CREATE TRIGGER prevent_update_of_option_selection_of_variant
BEFORE UPDATE ON option_selections_of_variant
BEGIN SELECT RAISE(ABORT, 'Variant option selections are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_selection_of_variant
BEFORE DELETE ON option_selections_of_variant
WHEN EXISTS (SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant)
BEGIN SELECT RAISE(ABORT, 'Variant selections can only be deleted with their variant'); END;


CREATE TRIGGER prevent_insert_of_origin_attribution_unless_variant_matches_origin
BEFORE INSERT ON origins_of_variant
WHEN (
    SELECT COUNT(*)
    FROM option_selections_of_variant
    WHERE id_of_variant = NEW.id_of_variant
) <> (
    SELECT COUNT(*)
    FROM options_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
OR (
    SELECT COUNT(*)
    FROM options_of_origin_definition
    WHERE id_of_origin_definition = NEW.id_of_origin_definition
) <> (
    SELECT COUNT(*)
    FROM options_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
OR EXISTS (
    SELECT 1
    FROM options_of_origin_definition AS origin_option
    LEFT JOIN option_selections_of_variant AS selection
        ON selection.id_of_variant = NEW.id_of_variant
        AND selection.id_of_option = origin_option.id_of_option
    LEFT JOIN items_allowed_by_origin_option AS allowed_item
        ON allowed_item.id_of_origin_definition = origin_option.id_of_origin_definition
        AND allowed_item.id_of_option = origin_option.id_of_option
        AND allowed_item.id_of_option_item = selection.id_of_option_item
    WHERE origin_option.id_of_origin_definition = NEW.id_of_origin_definition
        AND (
            selection.id_of_option IS NULL
            OR allowed_item.id_of_option_item IS NULL
        )
)
BEGIN
    SELECT RAISE(ABORT, 'A variant can only be associated with an origin that allows every selected item');
END;


CREATE TRIGGER require_new_attempt_for_running_trial
BEFORE INSERT ON trial_attempts
WHEN (SELECT status FROM trials_of_simulation WHERE id = NEW.id_of_trial) <> 'running'
BEGIN
    SELECT RAISE(ABORT, 'A Trial attempt can be created only for a running Trial');
END;

CREATE TRIGGER prevent_update_of_trial_attempt_identity
BEFORE UPDATE OF
    id,
    id_of_trial,
    attempt_number,
    worker_instance_id,
    slot_index,
    started_at
ON trial_attempts
BEGIN
    SELECT RAISE(ABORT, 'Trial attempt identity and execution assignment are immutable');
END;

CREATE TRIGGER prevent_direct_deletion_of_trial_attempt
BEFORE DELETE ON trial_attempts
WHEN EXISTS (SELECT 1 FROM trials_of_simulation WHERE id = OLD.id_of_trial)
BEGIN
    SELECT RAISE(ABORT, 'Trial attempt history can only be deleted with its Trial');
END;

CREATE TRIGGER require_completed_attempt_to_have_terminal_trial
BEFORE UPDATE OF status ON trial_attempts
WHEN NEW.status <> 'running'
    AND (SELECT status FROM trials_of_simulation WHERE id = NEW.id_of_trial) = 'running'
BEGIN
    SELECT RAISE(ABORT, 'A Trial attempt cannot finish before its logical Trial');
END;
