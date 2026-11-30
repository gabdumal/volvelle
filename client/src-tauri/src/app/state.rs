use sqlx::SqlitePool;

/// Shared application infrastructure managed by Tauri.
/// SQLx pools are already cheaply cloneable and internally synchronized.
pub struct StateOfApp {
    pub database: SqlitePool,
}
