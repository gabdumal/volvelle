use sqlx::SqlitePool;
use tokio::sync::Mutex;

use crate::infrastructure::database_changes::PublisherOfDatabaseChanges;

/// Rust owns both persistence files. Workspace writes never contend with Trial execution writes.
/// This lock serializes the workspace-snapshot/Simulation insert boundary with destructive
/// workspace operations, since SQLite cannot provide a transaction across the two files.
pub struct StateOfApp {
    pub workspace_database: SqlitePool,
    pub execution_database: SqlitePool,
    pub workspace_execution_lock: Mutex<()>,
    pub database_changes: PublisherOfDatabaseChanges,
}
