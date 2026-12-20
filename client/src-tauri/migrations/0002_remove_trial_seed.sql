-- no-transaction
-- Rebuild the Trial table because seed_of_game participates in a table-level UNIQUE constraint.
-- Foreign keys are disabled only for this explicit rebuild; child references retain the table name.
PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;

UPDATE simulations
SET json_of_configuration = json_set(
    json_remove(json_of_configuration, '$.assessmentOfGameRandomness'),
    '$.assignments',
    json((
        SELECT json_group_array(json_remove(assignment.value, '$.assessmentOfRandomness'))
        FROM json_each(simulations.json_of_configuration, '$.assignments') AS assignment
    ))
)
WHERE json_valid(json_of_configuration);

CREATE TABLE trials_of_simulation_new (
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

INSERT INTO trials_of_simulation_new (
    id, id_of_simulation, number_of_trial, status, termination_reason,
    number_of_winning_player, duration_in_milliseconds, count_of_moves,
    message_of_failure, created_at, started_at, finished_at
)
SELECT
    id, id_of_simulation, number_of_trial, status, termination_reason,
    number_of_winning_player, duration_in_milliseconds, count_of_moves,
    message_of_failure, created_at, started_at, finished_at
FROM trials_of_simulation;

DROP TABLE trials_of_simulation;
ALTER TABLE trials_of_simulation_new RENAME TO trials_of_simulation;
CREATE INDEX ix_trials_by_simulation_status
    ON trials_of_simulation (id_of_simulation, status, number_of_trial);

COMMIT;
PRAGMA foreign_keys = ON;
