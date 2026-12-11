use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const EVENT_OF_DATABASE_CHANGE: &str = "database-changed";
pub const EVENT_OF_SIMULATION_DATA_CHANGE: &str = "simulation-data-changed";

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

    pub fn all_simulation_data() -> Self {
        Self::new(
            None,
            None,
            [
                ScopeOfSimulationDataChange::Queue,
                ScopeOfSimulationDataChange::Simulation,
                ScopeOfSimulationDataChange::Trials,
                ScopeOfSimulationDataChange::Summary,
            ],
        )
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

    /// Emits the general database invalidation used by non-simulation features.
    pub fn publish_after_commit(&self) {
        let Some(application) = &self.application else {
            return;
        };

        if let Err(error) = application.emit(EVENT_OF_DATABASE_CHANGE, ()) {
            tracing::warn!(%error, "Could not publish the database-change event");
        }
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

    /// A commit observed from another SQLite connection is not attributed to a
    /// particular command path, so conservatively invalidate every simulation
    /// projection as well as general database data.
    pub fn publish_observed_database_change(&self) {
        self.publish_after_commit();
        self.publish_simulation_data_after_commit(
            EventOfSimulationDataChanged::all_simulation_data(),
        );
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{EventOfSimulationDataChanged, ScopeOfSimulationDataChange};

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

    #[test]
    fn broad_simulation_change_event_omits_unknown_identifiers() {
        let event = EventOfSimulationDataChanged::all_simulation_data();
        assert_eq!(
            serde_json::to_value(event).unwrap(),
            json!({
                "scopes": ["queue", "simulation", "trials", "summary"]
            })
        );
    }
}
