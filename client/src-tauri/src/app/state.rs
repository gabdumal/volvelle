use sqlx::SqlitePool;

/// Shared application infrastructure managed by Tauri.
/// SQLx pools are already cheaply cloneable and internally synchronized.
pub struct AppState {
    pub database: SqlitePool,
}
