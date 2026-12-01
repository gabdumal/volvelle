-- Keep SQLite trigger errors consistent with sentence-case entity names.

DROP TRIGGER prevent_running_trial_unless_simulation_is_running;
CREATE TRIGGER prevent_running_trial_unless_simulation_is_running
BEFORE UPDATE OF status ON trials_of_simulation
WHEN NEW.status = 'running'
    AND (SELECT status FROM simulations WHERE id = NEW.id_of_simulation) <> 'running'
BEGIN
    SELECT RAISE(ABORT, 'A trial can run only while its simulation is running');
END;

DROP TRIGGER prevent_pause_or_finalization_with_running_trial;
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

DROP TRIGGER prevent_simulation_completion_with_unresolved_trials;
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
