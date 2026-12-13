-- A worker_id identifies a reusable JVM process, not an individual Trial slot.
-- Same-JVM concurrency therefore permits several running Trials to reference
-- the same worker process. Keep an index for active-worker lookups without
-- enforcing the obsolete one-running-Trial-per-process invariant.
DROP INDEX IF EXISTS ux_running_trial_per_worker;

CREATE INDEX ix_running_trials_by_worker
    ON trials_of_simulation (worker_id)
    WHERE status = 'running' AND worker_id IS NOT NULL;
