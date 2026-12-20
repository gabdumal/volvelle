use std::{
    fs,
    path::{Path, PathBuf},
};

use sqlx::{
    SqlitePool, raw_sql,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
};
use thiserror::Error;

pub const DIRECTORY_NAME_OF_DATABASE: &str = "database";

const INITIAL_SCHEMA: &str = include_str!("../../migrations/0001_initial.sql");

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
    #[error("Could not initialize the SQLite schema: {0}")]
    Schema(String),
}

/// Opens the application's one SQLite database and creates its initial schema.
/// Existing databases from earlier development snapshots must be deleted explicitly;
/// this application intentionally has no schema-versioning or upgrade path.
pub async fn connect_database(
    path: impl AsRef<Path>,
) -> Result<SqlitePool, ErrorOfDatabaseInitialization> {
    let path = path.as_ref();
    if let Some(directory) = path.parent()
        && !directory.as_os_str().is_empty()
    {
        fs::create_dir_all(directory).map_err(|source| {
            ErrorOfDatabaseInitialization::DirectoryCreation {
                path: directory.to_path_buf(),
                source,
            }
        })?;
    }

    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal);

    let pool = SqlitePoolOptions::new()
        .after_connect(|connection, _metadata| {
            Box::pin(async move {
                sqlx::query("PRAGMA trusted_schema = OFF")
                    .execute(connection)
                    .await?;
                Ok(())
            })
        })
        .connect_with(options)
        .await?;

    let has_project_table = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'projects')",
    )
    .fetch_one(&pool)
    .await?;
    if has_project_table == 0 {
        let mut transaction = pool.begin().await?;
        raw_sql(INITIAL_SCHEMA)
            .execute(&mut *transaction)
            .await
            .map_err(|error| ErrorOfDatabaseInitialization::Schema(error.to_string()))?;
        transaction.commit().await?;
    }

    Ok(pool)
}
