use sqlx::SqlitePool;
use tempfile::TempDir;

use super::connect_database;

pub(crate) async fn temporary_sqlite_database() -> (TempDir, SqlitePool) {
    let temporary_directory = tempfile::tempdir().expect("temporary directory");
    let database_path = temporary_directory
        .path()
        .join("nested")
        .join("volvelle.sqlite3");
    let connection_pool = connect_database(&database_path)
        .await
        .expect("SQLite database should be initialized");

    (temporary_directory, connection_pool)
}
