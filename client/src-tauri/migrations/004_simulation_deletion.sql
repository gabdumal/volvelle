-- Simulation history can be deleted explicitly by the user. Trial records remain
-- protected from standalone deletion, but are removed when their parent simulation
-- is deleted through the domain operation and its cascading foreign key.
DROP TRIGGER prevent_direct_deletion_of_simulation;
DROP TRIGGER prevent_direct_deletion_of_trial;

-- The simulation must have released the queue and execution lease before deletion.
-- Only completed, stopped, cancelled or failed simulations can be removed.
CREATE TRIGGER prevent_deletion_of_nonterminal_simulation
BEFORE DELETE ON simulations
WHEN OLD.status NOT IN ('completed', 'stopped', 'cancelled', 'failed')
BEGIN
    SELECT RAISE(ABORT, 'A simulation must be inactive and terminal before it can be deleted');
END;

-- SQLite runs the cascading child delete after removing the parent row. This guard
-- therefore blocks standalone trial deletion while allowing a parent's ON DELETE
-- CASCADE to remove its complete history.
CREATE TRIGGER prevent_direct_deletion_of_trial
BEFORE DELETE ON trials_of_simulation
WHEN EXISTS (
    SELECT 1 FROM simulations WHERE id = OLD.id_of_simulation
)
BEGIN
    SELECT RAISE(ABORT, 'Trial history can only be deleted with its simulation');
END;
