-- Execution schema: immutable snapshots and compact Trial execution data.
-- No foreign keys cross into workspace.sqlite3.

CREATE TABLE simulations (
    id TEXT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    notes TEXT NOT NULL DEFAULT '',
    id_of_variant TEXT NOT NULL, -- opaque workspace identifier; intentionally no FK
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
    seed_of_game INTEGER NOT NULL CHECK (typeof(seed_of_game) = 'integer'),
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
    UNIQUE (id_of_simulation, number_of_trial),
    UNIQUE (id_of_simulation, seed_of_game)
);
CREATE INDEX ix_trials_by_simulation_number ON trials_of_simulation (id_of_simulation, number_of_trial);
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
CREATE INDEX ix_trial_player_outcomes_player ON trial_player_outcomes (number_of_player, id_of_trial);

-- A compact attempt row is retained only to identify in-flight work across worker
-- generations and to recover interrupted Trials after process restart. It owns no slots.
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
CREATE INDEX ix_trial_attempts_by_runtime ON trial_attempts (runtime_instance_id, started_at);
