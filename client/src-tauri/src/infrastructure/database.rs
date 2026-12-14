use std::{
    fs,
    path::{Path, PathBuf},
    time::Duration,
};

use sqlx::{
    SqlitePool,
    migrate::Migrator,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
};
use thiserror::Error;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");
// WAL permits concurrent readers while SQLite serializes the short write transactions
// used to claim Trials and persist results. Keep enough pooled connections for the UI,
// coordinator, and multiple Trial completions without treating connections as writers.
const MAXIMUM_COUNT_OF_DATABASE_CONNECTIONS: u32 = 8;

#[derive(Debug, Error)]
pub enum ErrorOfDatabaseInitialization {
    #[error("Could not create database directory '{path}': {source}")]
    DirectoryCreation {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("Could not connect to SQLite: {0}")]
    Connection(#[from] sqlx::Error),
    #[error("Could not apply SQLite migrations: {0}")]
    Migration(#[from] sqlx::migrate::MigrateError),
}

/// Opens a SQLite database, applies migrations, and returns its connection pool.
/// The caller owns database-path resolution so tests can use isolated directories.
pub async fn connect_database(
    path_of_database: impl AsRef<Path>,
) -> Result<SqlitePool, ErrorOfDatabaseInitialization> {
    let path_of_database = path_of_database.as_ref();

    if let Some(directory_of_database) = path_of_database.parent()
        && !directory_of_database.as_os_str().is_empty()
    {
        fs::create_dir_all(directory_of_database).map_err(|source| {
            ErrorOfDatabaseInitialization::DirectoryCreation {
                path: directory_of_database.to_path_buf(),
                source,
            }
        })?;
    }

    let options_of_connection = SqliteConnectOptions::new()
        .filename(path_of_database)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_secs(5));

    let pool_of_database = SqlitePoolOptions::new()
        .max_connections(MAXIMUM_COUNT_OF_DATABASE_CONNECTIONS)
        .after_connect(|connection, _metadata| {
            Box::pin(async move {
                // Treat schema objects as untrusted even though the schema uses
                // only built-in SQLite features and no application-defined functions.
                sqlx::query("PRAGMA trusted_schema = OFF")
                    .execute(connection)
                    .await?;
                Ok(())
            })
        })
        .connect_with(options_of_connection)
        .await?;

    if let Err(error) = MIGRATOR.run(&pool_of_database).await {
        pool_of_database.close().await;
        return Err(ErrorOfDatabaseInitialization::Migration(error));
    }

    Ok(pool_of_database)
}

#[cfg(test)]
mod tests {
    use super::connect_database;

    #[tokio::test]
    async fn enables_wal_and_a_bounded_busy_wait_for_concurrent_trial_persistence() {
        let directory =
            tempfile::tempdir().expect("temporary database directory should be created");
        let database = connect_database(directory.path().join("volvelle.sqlite3"))
            .await
            .expect("database should be initialized");

        let journal_mode = sqlx::query_scalar::<_, String>("PRAGMA journal_mode")
            .fetch_one(&database)
            .await
            .unwrap();
        let busy_timeout = sqlx::query_scalar::<_, i64>("PRAGMA busy_timeout")
            .fetch_one(&database)
            .await
            .unwrap();

        assert_eq!(journal_mode.to_ascii_lowercase(), "wal");
        assert_eq!(busy_timeout, 5_000);
    }

    #[tokio::test]
    async fn disables_trusted_schema_on_each_pool_connection() {
        let directory =
            tempfile::tempdir().expect("temporary database directory should be created");
        let database = connect_database(directory.path().join("volvelle.sqlite3"))
            .await
            .expect("database should be initialized");

        // Holding two connections simultaneously forces the pool to initialize both.
        let mut first = database.acquire().await.unwrap();
        let mut second = database.acquire().await.unwrap();

        let trusted_schema_of_first = sqlx::query_scalar::<_, i64>("PRAGMA trusted_schema")
            .fetch_one(&mut *first)
            .await
            .unwrap();
        let trusted_schema_of_second = sqlx::query_scalar::<_, i64>("PRAGMA trusted_schema")
            .fetch_one(&mut *second)
            .await
            .unwrap();

        assert_eq!(trusted_schema_of_first, 0);
        assert_eq!(trusted_schema_of_second, 0);
    }
}
