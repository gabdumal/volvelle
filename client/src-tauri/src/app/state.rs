use sqlx::SqlitePool;

use crate::infrastructure::database_changes::PublisherOfDatabaseChanges;

/// Shared application infrastructure managed by Tauri.
/// SQLx pools are already cheaply cloneable and internally synchronized.
pub struct StateOfApp {
    pub database: SqlitePool,
    pub database_changes: PublisherOfDatabaseChanges,
}
