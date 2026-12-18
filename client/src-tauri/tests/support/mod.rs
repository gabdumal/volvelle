use sqlx::SqlitePool;
use tempfile::TempDir;
use volvelle_lib::infrastructure::database::connect_workspace_database;

pub async fn temporary_workspace_database() -> (TempDir, SqlitePool) {
    let directory = tempfile::tempdir().expect("temporary database directory should be created");
    let path = directory.path().join("workspace.sqlite3");
    let database = connect_workspace_database(&path)
        .await
        .expect("temporary workspace database should be initialized");
    (directory, database)
}
