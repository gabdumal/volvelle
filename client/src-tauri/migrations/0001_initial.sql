-- Application schema. Workspace and execution records share one database.

CREATE TABLE projects (
    id          TEXT NOT NULL PRIMARY KEY,
    name        TEXT NOT NULL,
    key_of_name TEXT NOT NULL UNIQUE,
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

-- Imported Ludii source is immutable; only prototype metadata can be edited.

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

CREATE UNIQUE INDEX ux_prototypes_id_of_project_key_of_name
    ON prototypes (id_of_project, key_of_name);

CREATE UNIQUE INDEX ux_single_default_game_origin_definition
    ON origin_definitions_of_prototype (id_of_prototype)
    WHERE kind = 'defaultGame';

CREATE UNIQUE INDEX ux_variants_of_prototype_id_of_prototype_key_of_name
    ON variants_of_prototype (id_of_prototype, key_of_name)
    WHERE key_of_name IS NOT NULL;

CREATE INDEX ix_options_of_origin_definition_id_of_option
    ON options_of_origin_definition (id_of_option, id_of_origin_definition);

CREATE INDEX ix_items_allowed_by_origin_option_id_of_option_item
    ON items_allowed_by_origin_option (id_of_option_item, id_of_origin_definition);

CREATE INDEX ix_option_selections_of_variant_id_of_option_item
    ON option_selections_of_variant (id_of_option, id_of_option_item, id_of_variant);

CREATE INDEX ix_origins_of_variant_id_of_origin_definition
    ON origins_of_variant (id_of_origin_definition, id_of_variant);

-- Simulation execution records.

CREATE TABLE simulations (
    id TEXT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    notes TEXT NOT NULL DEFAULT '',
    id_of_variant TEXT NOT NULL REFERENCES variants_of_prototype(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('queued','running','pausing','paused','completed','cancelled','failed')),
    fingerprint_of_configuration TEXT NOT NULL,
    json_of_configuration TEXT NOT NULL,
    count_of_trials_requested INTEGER NOT NULL CHECK (count_of_trials_requested > 0),
    message_of_failure TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    queued_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    started_at TEXT,
    finished_at TEXT
);

CREATE UNIQUE INDEX ux_single_active_simulation ON simulations ((1)) WHERE status IN ('running','pausing');
CREATE INDEX ix_simulations_id_of_variant_created_at ON simulations (id_of_variant, created_at DESC, id);
CREATE INDEX ix_simulations_status_queue ON simulations (status, queued_at, id);

CREATE TABLE trials_of_simulation (
    id TEXT NOT NULL PRIMARY KEY,
    id_of_simulation TEXT NOT NULL,
    number_of_trial INTEGER NOT NULL CHECK (number_of_trial > 0),
    status TEXT NOT NULL CHECK (status IN ('pending','running','completed','truncated','cancelled','failed','skipped')),
    termination_reason TEXT CHECK (termination_reason IN ('gameEnded','maxTurnLimitReached','forceCancelled','executionFailure','simulationStopped','simulationCancelled','simulationFailed')),
    number_of_winning_player INTEGER CHECK (number_of_winning_player IS NULL OR number_of_winning_player > 0),
    duration_in_milliseconds INTEGER CHECK (duration_in_milliseconds IS NULL OR duration_in_milliseconds >= 0),
    count_of_moves INTEGER CHECK (count_of_moves IS NULL OR count_of_moves >= 0),
    message_of_failure TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    started_at TEXT,
    finished_at TEXT,
    CHECK ((status IN ('pending','running') AND termination_reason IS NULL) OR (status='completed' AND termination_reason='gameEnded') OR (status='truncated' AND termination_reason='maxTurnLimitReached') OR (status='cancelled' AND termination_reason='forceCancelled') OR (status='failed' AND termination_reason='executionFailure') OR (status='skipped' AND termination_reason IN ('simulationStopped','simulationCancelled','simulationFailed'))),
    FOREIGN KEY (id_of_simulation) REFERENCES simulations(id) ON DELETE CASCADE,
    UNIQUE (id_of_simulation, number_of_trial)
);
CREATE INDEX ix_trials_by_simulation_status ON trials_of_simulation (id_of_simulation, status, number_of_trial);

CREATE TABLE trial_result_payloads (
    id_of_trial TEXT NOT NULL PRIMARY KEY,
    json_of_result TEXT NOT NULL,
    FOREIGN KEY (id_of_trial) REFERENCES trials_of_simulation(id) ON DELETE CASCADE
);

CREATE TABLE trial_player_outcomes (
    id_of_trial TEXT NOT NULL,
    number_of_player INTEGER NOT NULL CHECK (number_of_player > 0),
    rank REAL NOT NULL CHECK (rank > 0),
    is_winner INTEGER NOT NULL CHECK (is_winner IN (0,1)),
    is_first_place INTEGER NOT NULL CHECK (is_first_place IN (0,1)),
    PRIMARY KEY (id_of_trial, number_of_player),
    FOREIGN KEY (id_of_trial) REFERENCES trials_of_simulation(id) ON DELETE CASCADE
);

CREATE TABLE trial_participant_outcomes (
    id_of_trial TEXT NOT NULL,
    number_of_participant INTEGER NOT NULL CHECK (number_of_participant > 0),
    rank REAL NOT NULL CHECK (rank > 0),
    is_winner INTEGER NOT NULL CHECK (is_winner IN (0,1)),
    is_first_place INTEGER NOT NULL CHECK (is_first_place IN (0,1)),
    PRIMARY KEY (id_of_trial, number_of_participant),
    FOREIGN KEY (id_of_trial) REFERENCES trials_of_simulation(id) ON DELETE CASCADE
);

CREATE TABLE trial_decisions (
    id_of_trial TEXT NOT NULL,
    decision_index INTEGER NOT NULL CHECK (decision_index >= 0),
    move_index INTEGER NOT NULL CHECK (move_index >= 0),
    number_of_player INTEGER NOT NULL CHECK (number_of_player > 0),
    number_of_participant INTEGER NOT NULL CHECK (number_of_participant > 0),
    PRIMARY KEY (id_of_trial, decision_index),
    FOREIGN KEY (id_of_trial) REFERENCES trials_of_simulation(id) ON DELETE CASCADE
);
CREATE INDEX ix_trial_decisions_by_participant ON trial_decisions (id_of_trial, number_of_participant, decision_index);
CREATE INDEX ix_trial_decisions_by_player ON trial_decisions (id_of_trial, number_of_player, decision_index);

-- A compact attempt row identifies in-flight work across worker generations and
-- recovers interrupted Trials after process restart. It does not own an execution slot.
CREATE TABLE trial_attempts (
    id TEXT NOT NULL PRIMARY KEY,
    id_of_trial TEXT NOT NULL,
    attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
    status TEXT NOT NULL CHECK (status IN ('running','completed','failed','interrupted','cancelled')),
    runtime_instance_id TEXT NOT NULL CHECK (length(trim(runtime_instance_id)) > 0),
    started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    finished_at TEXT,
    failure_code TEXT,
    message_of_failure TEXT,
    UNIQUE (id_of_trial, attempt_number),
    FOREIGN KEY (id_of_trial) REFERENCES trials_of_simulation(id) ON DELETE CASCADE,
    CHECK ((status='running' AND finished_at IS NULL) OR (status<>'running' AND finished_at IS NOT NULL))
);
CREATE UNIQUE INDEX ux_one_running_attempt_per_trial ON trial_attempts (id_of_trial) WHERE status='running';
