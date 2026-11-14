//! SQLite connection and migration setup for the application database.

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

/// Errors that can occur while opening the application database.
#[derive(Debug, Error)]
pub enum DatabaseInitializationError {
    #[error("Could not create database directory '{path}': {source}")]
    CreateDirectory {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },

    #[error("Could not connect to the SQLite database: {0}")]
    Connect(#[from] sqlx::Error),

    #[error("Could not apply SQLite database migrations: {0}")]
    Migrate(#[from] sqlx::migrate::MigrateError),
}

/// Opens the SQLite database at `path`, creates it when needed, and applies
/// all embedded migrations before returning the connection pool.
///
/// SQLite is bundled by SQLx's `sqlite` feature, so end users do not need
/// to install SQLite separately.
pub async fn connect_database(
    path: impl AsRef<Path>,
) -> Result<SqlitePool, DatabaseInitializationError> {
    let path = path.as_ref();

    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).map_err(|source| {
            DatabaseInitializationError::CreateDirectory {
                path: parent.to_path_buf(),
                source,
            }
        })?;
    }

    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_secs(5));

    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(options)
        .await?;

    if let Err(error) = MIGRATOR.run(&pool).await {
        pool.close().await;
        return Err(DatabaseInitializationError::Migrate(error));
    }

    Ok(pool)
}
