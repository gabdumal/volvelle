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
        .max_connections(5)
        .connect_with(options_of_connection)
        .await?;

    if let Err(error) = MIGRATOR.run(&pool_of_database).await {
        pool_of_database.close().await;
        return Err(ErrorOfDatabaseInitialization::Migration(error));
    }

    Ok(pool_of_database)
}
