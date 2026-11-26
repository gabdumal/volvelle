use sqlx::SqlitePool;
use tempfile::TempDir;

use volvelle_lib::infrastructure::database::connect_database;

pub async fn temporary_database() -> (TempDir, SqlitePool) {
    let directory = tempfile::tempdir().expect("temporary database directory should be created");
    let path = directory.path().join("volvelle.sqlite3");
    let database = connect_database(&path)
        .await
        .expect("temporary SQLite database should be initialized");
    (directory, database)
}
