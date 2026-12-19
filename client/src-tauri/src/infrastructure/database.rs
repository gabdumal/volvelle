use std::{
    fs,
    path::{Path, PathBuf},
};

use sqlx::{
    SqlitePool,
    migrate::Migrator,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
};
use thiserror::Error;

pub const DIRECTORY_NAME_OF_APPLICATION_DATA: &str = "volvelle-v2";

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

/// Opens the application's one SQLite database and applies its schema.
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

    if let Err(error) = MIGRATOR.run(&pool).await {
        pool.close().await;
        return Err(ErrorOfDatabaseInitialization::Migration(error));
    }

    Ok(pool)
}

pub fn migration_versions() -> Vec<i64> {
    MIGRATOR.iter().map(|migration| migration.version).collect()
}
