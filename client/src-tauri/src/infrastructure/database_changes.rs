use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::features::simulations::model::StatusOfSimulation;

pub const EVENT_OF_SIMULATION_DATA_CHANGE: &str = "simulation-data-changed";
pub const EVENT_OF_SIMULATION_PROGRESS: &str = "simulation-progress";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ScopeOfSimulationDataChange {
    Queue,
    Simulation,
    Trials,
    Summary,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventOfSimulationDataChanged {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id_of_simulation: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id_of_variant: Option<String>,
    pub scopes: Vec<ScopeOfSimulationDataChange>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventOfSimulationProgress {
    pub id_of_simulation: String,
    pub status: StatusOfSimulation,
    pub count_of_trials_requested: u32,
    pub count_of_pending_trials: u32,
    pub count_of_running_trials: u32,
    pub count_of_completed_trials: u32,
    pub count_of_truncated_trials: u32,
    pub count_of_cancelled_trials: u32,
    pub count_of_failed_trials: u32,
    pub count_of_skipped_trials: u32,
}

impl EventOfSimulationDataChanged {
    pub fn new(
        id_of_simulation: Option<String>,
        id_of_variant: Option<String>,
        scopes: impl IntoIterator<Item = ScopeOfSimulationDataChange>,
    ) -> Self {
        let mut unique_scopes = Vec::new();
        for scope in scopes {
            if !unique_scopes.contains(&scope) {
                unique_scopes.push(scope);
            }
        }
        Self {
            id_of_simulation,
            id_of_variant,
            scopes: unique_scopes,
        }
    }
}

/// Publishes lightweight invalidations after application-owned database writes.
/// The payload carries identifiers and scopes only; SQLite remains authoritative.
#[derive(Clone, Default)]
pub struct PublisherOfDatabaseChanges {
    application: Option<AppHandle>,
}

impl PublisherOfDatabaseChanges {
    pub fn new(application: AppHandle) -> Self {
        Self {
            application: Some(application),
        }
    }

    /// Creates a no-op publisher for coordinator tests that do not have a Tauri runtime.
    #[cfg(test)]
    pub(crate) fn without_application() -> Self {
        Self::default()
    }

    /// Emits the scoped simulation invalidation consumed by the app-level listener.
    pub fn publish_simulation_data_after_commit(&self, event: EventOfSimulationDataChanged) {
        let Some(application) = &self.application else {
            return;
        };

        if let Err(error) = application.emit(EVENT_OF_SIMULATION_DATA_CHANGE, event) {
            tracing::warn!(%error, "Could not publish the simulation-data-change event");
        }
    }

    /// Publishes a compact live progress snapshot; clients coalesce refreshes of durable data.
    pub fn publish_simulation_progress(&self, event: EventOfSimulationProgress) {
        let Some(application) = &self.application else {
            return;
        };

        if let Err(error) = application.emit(EVENT_OF_SIMULATION_PROGRESS, event) {
            tracing::warn!(%error, "Could not publish the simulation-progress event");
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        EventOfSimulationDataChanged, EventOfSimulationProgress, ScopeOfSimulationDataChange,
    };
    use crate::features::simulations::model::StatusOfSimulation;

    #[test]
    fn simulation_progress_event_serializes_compact_counts_in_camel_case() {
        let event = EventOfSimulationProgress {
            id_of_simulation: "simulation-1".to_owned(),
            status: StatusOfSimulation::Running,
            count_of_trials_requested: 5,
            count_of_pending_trials: 2,
            count_of_running_trials: 1,
            count_of_completed_trials: 1,
            count_of_truncated_trials: 0,
            count_of_cancelled_trials: 0,
            count_of_failed_trials: 1,
            count_of_skipped_trials: 0,
        };

        let serialized = serde_json::to_value(event).unwrap();
        assert_eq!(serialized["idOfSimulation"], "simulation-1");
        assert_eq!(serialized["status"], "running");
        assert_eq!(serialized["countOfRunningTrials"], 1);
        assert_eq!(serialized["countOfCompletedTrials"], 1);
    }

    #[test]
    fn simulation_change_event_serializes_optional_ids_and_scopes_in_camel_case() {
        let event = EventOfSimulationDataChanged::new(
            Some("simulation-1".to_owned()),
            Some("variant-1".to_owned()),
            [
                ScopeOfSimulationDataChange::Queue,
                ScopeOfSimulationDataChange::Simulation,
                ScopeOfSimulationDataChange::Trials,
                ScopeOfSimulationDataChange::Summary,
            ],
        );

        assert_eq!(
            serde_json::to_value(event).unwrap(),
            json!({
                "idOfSimulation": "simulation-1",
                "idOfVariant": "variant-1",
                "scopes": ["queue", "simulation", "trials", "summary"]
            })
        );
    }
}
