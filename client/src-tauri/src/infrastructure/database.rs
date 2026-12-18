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

static WORKSPACE_MIGRATOR: Migrator = sqlx::migrate!("./migrations/workspace");
static EXECUTION_MIGRATOR: Migrator = sqlx::migrate!("./migrations/execution");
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

async fn connect_pool(path: &Path) -> Result<SqlitePool, ErrorOfDatabaseInitialization> {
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
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(Duration::from_secs(5));

    let pool = SqlitePoolOptions::new()
        .max_connections(MAXIMUM_COUNT_OF_DATABASE_CONNECTIONS)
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

    let journal_mode = sqlx::query_scalar::<_, String>("PRAGMA journal_mode")
        .fetch_one(&pool)
        .await?;
    if !journal_mode.eq_ignore_ascii_case("wal") {
        pool.close().await;
        return Err(ErrorOfDatabaseInitialization::Connection(
            sqlx::Error::Protocol(format!(
                "SQLite did not enable WAL mode for {}",
                path.display()
            )),
        ));
    }
    Ok(pool)
}

pub async fn connect_workspace_database(
    path: impl AsRef<Path>,
) -> Result<SqlitePool, ErrorOfDatabaseInitialization> {
    let pool = connect_pool(path.as_ref()).await?;
    if let Err(error) = WORKSPACE_MIGRATOR.run(&pool).await {
        pool.close().await;
        return Err(ErrorOfDatabaseInitialization::Migration(error));
    }
    Ok(pool)
}

pub async fn connect_execution_database(
    path: impl AsRef<Path>,
) -> Result<SqlitePool, ErrorOfDatabaseInitialization> {
    let pool = connect_pool(path.as_ref()).await?;
    if let Err(error) = EXECUTION_MIGRATOR.run(&pool).await {
        pool.close().await;
        return Err(ErrorOfDatabaseInitialization::Migration(error));
    }
    Ok(pool)
}

/// Test helper: combines both schemas in one isolated database for domain tests
/// that need to seed workspace and execution rows together. Production always
/// opens two files and runs each independent SQLx migration history separately.
#[cfg(test)]
pub async fn connect_database(
    path: impl AsRef<Path>,
) -> Result<SqlitePool, ErrorOfDatabaseInitialization> {
    let pool = connect_pool(path.as_ref()).await?;
    if let Err(error) = WORKSPACE_MIGRATOR.run(&pool).await {
        pool.close().await;
        return Err(ErrorOfDatabaseInitialization::Migration(error));
    }
    if let Err(error) = sqlx::raw_sql(include_str!(
        "../../migrations/execution/0001_initial_execution.sql"
    ))
    .execute(&pool)
    .await
    {
        pool.close().await;
        return Err(ErrorOfDatabaseInitialization::Connection(error));
    }
    Ok(pool)
}

#[cfg(test)]
mod tests {
    use super::{connect_database, connect_execution_database, connect_workspace_database};

    #[tokio::test]
    async fn production_database_files_are_independent_and_use_wal() {
        let directory =
            tempfile::tempdir().expect("temporary database directory should be created");
        let workspace = connect_workspace_database(directory.path().join("workspace.sqlite3"))
            .await
            .expect("workspace database should initialize");
        let execution =
            connect_execution_database(directory.path().join("simulation-runs.sqlite3"))
                .await
                .expect("execution database should initialize");

        let workspace_has_projects = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='projects'",
        )
        .fetch_one(&workspace)
        .await
        .unwrap();
        let workspace_has_simulations = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='simulations'",
        )
        .fetch_one(&workspace)
        .await
        .unwrap();
        let execution_has_simulations = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='simulations'",
        )
        .fetch_one(&execution)
        .await
        .unwrap();
        let execution_has_projects = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='projects'",
        )
        .fetch_one(&execution)
        .await
        .unwrap();
        let execution_foreign_key_count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM pragma_foreign_key_list('simulations')",
        )
        .fetch_one(&execution)
        .await
        .unwrap();

        assert_eq!(workspace_has_projects, 1);
        assert_eq!(workspace_has_simulations, 0);
        assert_eq!(execution_has_simulations, 1);
        assert_eq!(execution_has_projects, 0);
        assert_eq!(execution_foreign_key_count, 0);
    }

    #[tokio::test]
    async fn enables_wal_and_a_bounded_busy_wait() {
        let directory = tempfile::tempdir().unwrap();
        let database = connect_database(directory.path().join("test.sqlite3"))
            .await
            .unwrap();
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
}
