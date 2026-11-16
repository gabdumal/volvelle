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

pub async fn connect_database(
    database_path: impl AsRef<Path>,
) -> Result<SqlitePool, DatabaseInitializationError> {
    let database_path = database_path.as_ref();

    if let Some(database_directory) = database_path.parent()
        && !database_directory.as_os_str().is_empty()
    {
        fs::create_dir_all(database_directory).map_err(|source| {
            DatabaseInitializationError::CreateDirectory {
                path: database_directory.to_path_buf(),
                source,
            }
        })?;
    }

    let connection_options = SqliteConnectOptions::new()
        .filename(database_path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_secs(5));

    let connection_pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(connection_options)
        .await?;

    if let Err(error) = MIGRATOR.run(&connection_pool).await {
        connection_pool.close().await;
        return Err(DatabaseInitializationError::Migrate(error));
    }

    Ok(connection_pool)
}
