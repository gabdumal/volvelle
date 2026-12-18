//! User-managed backups for Volvelle's two SQLite databases and machine settings.
//!
//! SQLite's `VACUUM INTO` creates consistent database snapshots, including committed WAL
//! content. Restore stages a complete replacement directory and swaps directories before
//! either SQLx pool is opened; a small marker makes an interrupted swap restartable.

use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::{
    SqlitePool,
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
};
use thiserror::Error;

use crate::infrastructure::{
    database,
    machine_settings::{self, PreferenceOfTrialSlots},
};

const DIRECTORY_NAME_OF_APPLICATION_DATA: &str = "volvelle-v1";
const DIRECTORY_NAME_OF_PENDING_RESTORE: &str = ".volvelle-v1.restore-pending";
const DIRECTORY_NAME_OF_RESTORE_ROLLBACK: &str = ".volvelle-v1.restore-rollback";
const FILE_NAME_OF_RESTORE_MARKER: &str = ".volvelle-v1.restore-in-progress";
const FILE_NAME_OF_MANIFEST: &str = "manifest.json";
const FILE_NAME_OF_WORKSPACE_DATABASE: &str = "workspace.sqlite3";
const FILE_NAME_OF_EXECUTION_DATABASE: &str = "simulation-runs.sqlite3";
const FILE_NAME_OF_MACHINE_SETTINGS: &str = machine_settings::FILE_NAME_OF_MACHINE_SETTINGS;
const VERSION_OF_BACKUP_FORMAT: u32 = 1;
const FILE_NAMES_OF_BACKUP_CONTENTS: [&str; 4] = [
    FILE_NAME_OF_MANIFEST,
    FILE_NAME_OF_WORKSPACE_DATABASE,
    FILE_NAME_OF_EXECUTION_DATABASE,
    FILE_NAME_OF_MACHINE_SETTINGS,
];

#[derive(Debug, Error)]
pub enum ErrorOfBackup {
    #[error("Could not access backup files: {0}")]
    Io(#[from] std::io::Error),
    #[error("SQLite backup operation failed: {0}")]
    Database(#[from] sqlx::Error),
    #[error("Backup manifest is invalid: {0}")]
    Manifest(#[from] serde_json::Error),
    #[error("Backup is invalid: {0}")]
    Invalid(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptOfBackup {
    pub directory_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestOfBackup {
    format_version: u32,
    application_version: String,
    created_at_unix_ms: u64,
    migration_versions: MigrationVersionsOfBackup,
    files: FilesOfBackup,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MigrationVersionsOfBackup {
    workspace: Vec<i64>,
    execution: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FilesOfBackup {
    workspace_database: MetadataOfBackupFile,
    execution_database: MetadataOfBackupFile,
    machine_settings: MetadataOfBackupFile,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MetadataOfBackupFile {
    size_bytes: u64,
    sha256: String,
}

fn current_migration_versions() -> MigrationVersionsOfBackup {
    MigrationVersionsOfBackup {
        workspace: database::workspace_migration_versions(),
        execution: database::execution_migration_versions(),
    }
}

fn timestamp_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .try_into()
        .unwrap_or(u64::MAX)
}

fn unique_suffix() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
}

fn metadata_of_file(path: &Path) -> Result<MetadataOfBackupFile, ErrorOfBackup> {
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    let mut size_bytes = 0_u64;

    loop {
        let count = file.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        hash.update(&buffer[..count]);
        size_bytes = size_bytes.saturating_add(count as u64);
    }

    Ok(MetadataOfBackupFile {
        size_bytes,
        sha256: hex::encode(hash.finalize()),
    })
}

fn sync_file(path: &Path) -> Result<(), ErrorOfBackup> {
    OpenOptions::new().write(true).open(path)?.sync_all()?;
    Ok(())
}

async fn create_database_snapshot(
    database: &SqlitePool,
    destination: &Path,
) -> Result<(), ErrorOfBackup> {
    let destination = destination.to_string_lossy().into_owned();
    sqlx::query("VACUUM INTO ?")
        .bind(destination)
        .execute(database)
        .await?;
    Ok(())
}

/// Creates a timestamped backup directory inside the selected parent directory.
pub async fn create_backup(
    parent_directory: &Path,
    workspace_database: &SqlitePool,
    execution_database: &SqlitePool,
    preference_of_trial_slots: PreferenceOfTrialSlots,
) -> Result<ReceiptOfBackup, ErrorOfBackup> {
    fs::create_dir_all(parent_directory)?;
    if !parent_directory.is_dir() {
        return Err(ErrorOfBackup::Invalid(
            "Choose an existing folder for the backup.".to_owned(),
        ));
    }

    let created_at_unix_ms = timestamp_unix_ms();
    let directory_name = format!("volvelle-backup-{}", unique_suffix());
    let temporary_directory = parent_directory.join(format!(".{directory_name}.tmp"));
    let destination_directory = parent_directory.join(&directory_name);
    fs::create_dir(&temporary_directory)?;

    let result = async {
        create_database_snapshot(
            workspace_database,
            &temporary_directory.join(FILE_NAME_OF_WORKSPACE_DATABASE),
        )
        .await?;
        create_database_snapshot(
            execution_database,
            &temporary_directory.join(FILE_NAME_OF_EXECUTION_DATABASE),
        )
        .await?;

        let settings = machine_settings::serialize_backup(preference_of_trial_slots)
            .map_err(ErrorOfBackup::Invalid)?;
        let path_of_settings = temporary_directory.join(FILE_NAME_OF_MACHINE_SETTINGS);
        fs::write(&path_of_settings, settings)?;

        for file_name in [
            FILE_NAME_OF_WORKSPACE_DATABASE,
            FILE_NAME_OF_EXECUTION_DATABASE,
            FILE_NAME_OF_MACHINE_SETTINGS,
        ] {
            sync_file(&temporary_directory.join(file_name))?;
        }

        let manifest = ManifestOfBackup {
            format_version: VERSION_OF_BACKUP_FORMAT,
            application_version: env!("CARGO_PKG_VERSION").to_owned(),
            created_at_unix_ms,
            migration_versions: current_migration_versions(),
            files: FilesOfBackup {
                workspace_database: metadata_of_file(
                    &temporary_directory.join(FILE_NAME_OF_WORKSPACE_DATABASE),
                )?,
                execution_database: metadata_of_file(
                    &temporary_directory.join(FILE_NAME_OF_EXECUTION_DATABASE),
                )?,
                machine_settings: metadata_of_file(&path_of_settings)?,
            },
        };
        let path_of_manifest = temporary_directory.join(FILE_NAME_OF_MANIFEST);
        let mut manifest_file = File::create(&path_of_manifest)?;
        manifest_file.write_all(&serde_json::to_vec_pretty(&manifest)?)?;
        manifest_file.sync_all()?;

        // Do not publish a backup until the completed snapshots pass the same checks used by
        // restore. This catches truncated writes and unsupported schema state at creation.
        validate_backup_directory(&temporary_directory).await?;
        Ok::<(), ErrorOfBackup>(())
    }
    .await;

    if let Err(error) = result {
        let _ = fs::remove_dir_all(&temporary_directory);
        return Err(error);
    }
    if let Err(error) = fs::rename(&temporary_directory, &destination_directory) {
        let _ = fs::remove_dir_all(&temporary_directory);
        return Err(error.into());
    }

    Ok(ReceiptOfBackup { directory_name })
}

async fn validate_database(
    path: &Path,
    expected_migration_versions: &[i64],
    table_owned_by_database: &str,
    table_owned_by_other_database: &str,
) -> Result<(), ErrorOfBackup> {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await?;

    let result = async {
        let integrity_results = sqlx::query_scalar::<_, String>("PRAGMA integrity_check")
            .fetch_all(&pool)
            .await?;
        if integrity_results.len() != 1 || integrity_results[0] != "ok" {
            return Err(ErrorOfBackup::Invalid(format!(
                "{} failed SQLite integrity_check.",
                path.file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or("A database")
            )));
        }
        if !sqlx::query("PRAGMA foreign_key_check")
            .fetch_all(&pool)
            .await?
            .is_empty()
        {
            return Err(ErrorOfBackup::Invalid(format!(
                "{} contains foreign-key violations.",
                path.file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or("A database")
            )));
        }

        let migration_versions = sqlx::query_scalar::<_, i64>(
            "SELECT version FROM _sqlx_migrations WHERE success = 1 ORDER BY version",
        )
        .fetch_all(&pool)
        .await?;
        if migration_versions != expected_migration_versions {
            return Err(ErrorOfBackup::Invalid(format!(
                "The schema version of {} is not supported by this Volvelle build.",
                path.file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or("a backup database")
            )));
        }

        let owns_expected_table = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .bind(table_owned_by_database)
        .fetch_one(&pool)
        .await?;
        let contains_foreign_table = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .bind(table_owned_by_other_database)
        .fetch_one(&pool)
        .await?;
        if owns_expected_table != 1 || contains_foreign_table != 0 {
            return Err(ErrorOfBackup::Invalid(format!(
                "{} is not a Volvelle {table_owned_by_database} database.",
                path.file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or("backup file")
            )));
        }
        Ok::<(), ErrorOfBackup>(())
    }
    .await;

    pool.close().await;
    result
}

async fn validate_backup_directory(directory: &Path) -> Result<ManifestOfBackup, ErrorOfBackup> {
    if !directory.is_dir() {
        return Err(ErrorOfBackup::Invalid(
            "Select a Volvelle backup folder.".to_owned(),
        ));
    }

    let manifest: ManifestOfBackup =
        serde_json::from_slice(&fs::read(directory.join(FILE_NAME_OF_MANIFEST))?)?;
    if manifest.format_version != VERSION_OF_BACKUP_FORMAT {
        return Err(ErrorOfBackup::Invalid(format!(
            "Backup format version {} is not supported.",
            manifest.format_version
        )));
    }

    let migration_versions = current_migration_versions();
    if manifest.migration_versions != migration_versions {
        return Err(ErrorOfBackup::Invalid(
            "This backup was created with a database schema that is not compatible with this Volvelle build."
                .to_owned(),
        ));
    }

    for (file_name, expected_metadata) in [
        (
            FILE_NAME_OF_WORKSPACE_DATABASE,
            &manifest.files.workspace_database,
        ),
        (
            FILE_NAME_OF_EXECUTION_DATABASE,
            &manifest.files.execution_database,
        ),
        (
            FILE_NAME_OF_MACHINE_SETTINGS,
            &manifest.files.machine_settings,
        ),
    ] {
        let actual_metadata = metadata_of_file(&directory.join(file_name))?;
        if actual_metadata.size_bytes != expected_metadata.size_bytes
            || actual_metadata.sha256 != expected_metadata.sha256
        {
            return Err(ErrorOfBackup::Invalid(format!(
                "The backup file '{file_name}' does not match its integrity information."
            )));
        }
    }

    machine_settings::validate_backup(&fs::read(directory.join(FILE_NAME_OF_MACHINE_SETTINGS))?)
        .map_err(ErrorOfBackup::Invalid)?;
    validate_database(
        &directory.join(FILE_NAME_OF_WORKSPACE_DATABASE),
        &migration_versions.workspace,
        "projects",
        "simulations",
    )
    .await?;
    validate_database(
        &directory.join(FILE_NAME_OF_EXECUTION_DATABASE),
        &migration_versions.execution,
        "simulations",
        "projects",
    )
    .await?;

    Ok(manifest)
}

/// Prevents a backup source or destination from living inside the directory that restore
/// replaces. Canonical paths also catch symlink aliases.
pub fn ensure_backup_is_outside_live_data(
    path: &Path,
    live_data_directory: &Path,
) -> Result<(), ErrorOfBackup> {
    let path = fs::canonicalize(path)?;
    let live_data_directory = fs::canonicalize(live_data_directory)?;
    if path.starts_with(&live_data_directory) {
        return Err(ErrorOfBackup::Invalid(
            "Keep Volvelle backups outside its application data folder so restoring one does not remove the backup itself."
                .to_owned(),
        ));
    }
    Ok(())
}

fn application_data_paths(parent: &Path) -> (PathBuf, PathBuf, PathBuf, PathBuf) {
    (
        parent.join(DIRECTORY_NAME_OF_APPLICATION_DATA),
        parent.join(DIRECTORY_NAME_OF_PENDING_RESTORE),
        parent.join(DIRECTORY_NAME_OF_RESTORE_ROLLBACK),
        parent.join(FILE_NAME_OF_RESTORE_MARKER),
    )
}

/// Validates and stages a backup beside the live data directory. The application restarts
/// before the staged directory replaces the live directory.
pub async fn stage_restore(
    source_directory: &Path,
    application_data_parent: &Path,
) -> Result<ReceiptOfBackup, ErrorOfBackup> {
    validate_backup_directory(source_directory).await?;
    fs::create_dir_all(application_data_parent)?;
    let (_, path_of_pending_restore, path_of_rollback, path_of_marker) =
        application_data_paths(application_data_parent);

    if path_of_marker.exists() || path_of_rollback.exists() {
        return Err(ErrorOfBackup::Invalid(
            "A previous restore is still being recovered. Restart Volvelle before trying again."
                .to_owned(),
        ));
    }
    if path_of_pending_restore.exists() {
        fs::remove_dir_all(&path_of_pending_restore)?;
    }
    fs::create_dir(&path_of_pending_restore)?;

    let copy_result = (|| {
        for file_name in FILE_NAMES_OF_BACKUP_CONTENTS {
            let destination = path_of_pending_restore.join(file_name);
            fs::copy(source_directory.join(file_name), &destination)?;
            sync_file(&destination)?;
        }
        Ok::<(), ErrorOfBackup>(())
    })();
    if let Err(error) = copy_result {
        let _ = fs::remove_dir_all(&path_of_pending_restore);
        return Err(error);
    }

    if let Err(error) = validate_backup_directory(&path_of_pending_restore).await {
        let _ = fs::remove_dir_all(&path_of_pending_restore);
        return Err(error);
    }

    // Startup publishes the marker and completes the directory swap before opening SQLite.
    Ok(ReceiptOfBackup {
        directory_name: source_directory
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("Volvelle backup")
            .to_owned(),
    })
}

/// Completes a staged directory swap before either SQLite pool is opened.
///
/// The live application-data directory currently contains only the two databases and machine
/// settings. Renaming whole directories keeps the two databases and settings together and
/// avoids custom per-file/SQLite-sidecar replacement logic.
pub async fn apply_pending_restore(application_data_parent: &Path) -> Result<bool, ErrorOfBackup> {
    fs::create_dir_all(application_data_parent)?;
    let (path_of_live_data, path_of_pending_restore, path_of_rollback, path_of_marker) =
        application_data_paths(application_data_parent);

    if !path_of_pending_restore.exists() && !path_of_marker.exists() {
        // A crash after committing the new directory but before deleting the old one leaves
        // only the rollback directory. Keep the live data if present; otherwise recover it.
        if path_of_rollback.exists() {
            if path_of_live_data.exists() {
                fs::remove_dir_all(&path_of_rollback)?;
            } else {
                fs::rename(&path_of_rollback, &path_of_live_data)?;
            }
        }
        return Ok(false);
    }

    // If the process stopped while rolling back a failed post-install validation, the old
    // directory has already been renamed back and the pending directory is gone. The old
    // application-data layout has no backup manifest, so this state is safe to resume.
    if !path_of_pending_restore.exists()
        && !path_of_rollback.exists()
        && path_of_live_data.is_dir()
        && !path_of_live_data.join(FILE_NAME_OF_MANIFEST).exists()
    {
        fs::remove_file(&path_of_marker)?;
        return Ok(false);
    }

    if !path_of_marker.exists() {
        File::create(&path_of_marker)?.sync_all()?;
    }
    if path_of_pending_restore.exists()
        && let Err(error) = validate_backup_directory(&path_of_pending_restore).await {
            if path_of_rollback.exists() && !path_of_live_data.exists() {
                fs::rename(&path_of_rollback, &path_of_live_data)?;
            }
            let _ = fs::remove_dir_all(&path_of_pending_restore);
            let _ = fs::remove_file(&path_of_marker);
            tracing::error!(%error, "The staged Volvelle backup failed validation; the current data was left unchanged");
            return Ok(false);
        }

    if path_of_pending_restore.exists() {
        // If this rename completed before a crash, the rollback directory exists and the
        // pending directory does not. Otherwise, preserve the old directory first.
        if path_of_live_data.exists() {
            if path_of_rollback.exists() {
                return Err(ErrorOfBackup::Invalid(
                    "Restore recovery found both live and rollback data directories. No files were changed."
                        .to_owned(),
                ));
            }
            fs::rename(&path_of_live_data, &path_of_rollback)?;
        }
        fs::rename(&path_of_pending_restore, &path_of_live_data)?;
    }

    let manifest = match validate_backup_directory(&path_of_live_data).await {
        Ok(manifest) => manifest,
        Err(error) => {
            if path_of_rollback.exists() {
                if path_of_live_data.exists() {
                    fs::remove_dir_all(&path_of_live_data)?;
                }
                fs::rename(&path_of_rollback, &path_of_live_data)?;
                tracing::error!(%error, "Restore failed validation; the previous Volvelle data directory was recovered");
            } else {
                if path_of_live_data.exists() {
                    fs::remove_dir_all(&path_of_live_data)?;
                }
                tracing::error!(%error, "Restore failed validation; there was no previous application data to recover");
            }
            fs::remove_file(&path_of_marker)?;
            return Ok(false);
        }
    };

    // Removing the marker is the commit point. On a later launch, a leftover rollback
    // directory is simply obsolete and can be removed safely.
    fs::remove_file(&path_of_marker)?;
    if path_of_rollback.exists() {
        fs::remove_dir_all(&path_of_rollback)?;
    }
    tracing::info!(
        application_version = %manifest.application_version,
        created_at_unix_ms = manifest.created_at_unix_ms,
        "Restored Volvelle workspace, execution history, and machine settings"
    );
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::database::{connect_execution_database, connect_workspace_database};

    async fn databases_in(directory: &Path) -> (SqlitePool, SqlitePool) {
        let workspace = connect_workspace_database(directory.join(FILE_NAME_OF_WORKSPACE_DATABASE))
            .await
            .unwrap();
        let execution = connect_execution_database(directory.join(FILE_NAME_OF_EXECUTION_DATABASE))
            .await
            .unwrap();
        (workspace, execution)
    }

    async fn insert_backup_markers(workspace: &SqlitePool, execution: &SqlitePool, value: &str) {
        for database in [workspace, execution] {
            sqlx::query("CREATE TABLE IF NOT EXISTS backup_marker (value TEXT NOT NULL)")
                .execute(database)
                .await
                .unwrap();
            sqlx::query("DELETE FROM backup_marker")
                .execute(database)
                .await
                .unwrap();
            sqlx::query("INSERT INTO backup_marker (value) VALUES (?)")
                .bind(value)
                .execute(database)
                .await
                .unwrap();
        }
    }

    #[test]
    fn metadata_uses_lowercase_sha256_hex() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("known-content.txt");
        fs::write(&path, b"abc").unwrap();

        let metadata = metadata_of_file(&path).unwrap();

        assert_eq!(metadata.size_bytes, 3);
        assert_eq!(
            metadata.sha256,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn backup_locations_must_be_outside_live_application_data() {
        let application_data_parent = tempfile::tempdir().unwrap();
        let (live_data, _, _, _) = application_data_paths(application_data_parent.path());
        let nested_backup_parent = live_data.join("backups");
        fs::create_dir_all(&nested_backup_parent).unwrap();
        assert!(ensure_backup_is_outside_live_data(&nested_backup_parent, &live_data).is_err());

        let external_backup_parent = application_data_parent.path().join("backups");
        fs::create_dir_all(&external_backup_parent).unwrap();
        assert!(ensure_backup_is_outside_live_data(&external_backup_parent, &live_data).is_ok());
    }

    #[tokio::test]
    async fn backup_contains_committed_wal_data_and_validates_both_databases() {
        let source_directory = tempfile::tempdir().unwrap();
        let backup_parent = tempfile::tempdir().unwrap();
        let (workspace, execution) = databases_in(source_directory.path()).await;
        insert_backup_markers(&workspace, &execution, "before").await;

        let receipt = create_backup(
            backup_parent.path(),
            &workspace,
            &execution,
            PreferenceOfTrialSlots::AllAvailable,
        )
        .await
        .unwrap();
        let backup_directory = backup_parent.path().join(&receipt.directory_name);
        validate_backup_directory(&backup_directory).await.unwrap();

        let (backup_workspace, backup_execution) = databases_in(&backup_directory).await;
        for database in [&backup_workspace, &backup_execution] {
            let value = sqlx::query_scalar::<_, String>("SELECT value FROM backup_marker")
                .fetch_one(database)
                .await
                .unwrap();
            assert_eq!(value, "before");
        }
        backup_workspace.close().await;
        backup_execution.close().await;
        workspace.close().await;
        execution.close().await;
    }

    #[tokio::test]
    async fn restore_swaps_both_databases_and_machine_settings_as_one_directory() {
        let application_data_parent = tempfile::tempdir().unwrap();
        let backup_parent = tempfile::tempdir().unwrap();
        let (path_of_live_data, _, _, _) = application_data_paths(application_data_parent.path());
        let (workspace, execution) = databases_in(&path_of_live_data).await;
        insert_backup_markers(&workspace, &execution, "before").await;

        let receipt = create_backup(
            backup_parent.path(),
            &workspace,
            &execution,
            PreferenceOfTrialSlots::Limited { limit: 2 },
        )
        .await
        .unwrap();
        let backup_directory = backup_parent.path().join(receipt.directory_name);
        insert_backup_markers(&workspace, &execution, "after").await;
        workspace.close().await;
        execution.close().await;

        stage_restore(&backup_directory, application_data_parent.path())
            .await
            .unwrap();
        assert!(
            apply_pending_restore(application_data_parent.path())
                .await
                .unwrap()
        );

        let restored_settings = machine_settings::StateOfMachineSettings::load(
            path_of_live_data.join(FILE_NAME_OF_MACHINE_SETTINGS),
        );
        assert_eq!(
            restored_settings.preference(),
            PreferenceOfTrialSlots::Limited { limit: 2 }
        );
        let (restored_workspace, restored_execution) = databases_in(&path_of_live_data).await;
        for database in [&restored_workspace, &restored_execution] {
            let value = sqlx::query_scalar::<_, String>("SELECT value FROM backup_marker")
                .fetch_one(database)
                .await
                .unwrap();
            assert_eq!(value, "before");
        }
        restored_workspace.close().await;
        restored_execution.close().await;
    }

    #[tokio::test]
    async fn interrupted_directory_swap_recovers_and_completes_on_next_startup() {
        let application_data_parent = tempfile::tempdir().unwrap();
        let backup_parent = tempfile::tempdir().unwrap();
        let (path_of_live_data, path_of_pending, path_of_rollback, path_of_marker) =
            application_data_paths(application_data_parent.path());
        let (workspace, execution) = databases_in(&path_of_live_data).await;
        insert_backup_markers(&workspace, &execution, "original").await;
        let receipt = create_backup(
            backup_parent.path(),
            &workspace,
            &execution,
            PreferenceOfTrialSlots::AllAvailable,
        )
        .await
        .unwrap();
        insert_backup_markers(&workspace, &execution, "changed").await;
        workspace.close().await;
        execution.close().await;

        stage_restore(
            &backup_parent.path().join(receipt.directory_name),
            application_data_parent.path(),
        )
        .await
        .unwrap();
        File::create(&path_of_marker).unwrap().sync_all().unwrap();
        fs::rename(&path_of_live_data, &path_of_rollback).unwrap();
        // Simulate process exit after moving the live directory but before publishing the new one.
        assert!(path_of_pending.exists());
        assert!(
            apply_pending_restore(application_data_parent.path())
                .await
                .unwrap()
        );
        assert!(!path_of_marker.exists());
        assert!(!path_of_rollback.exists());

        let (restored_workspace, restored_execution) = databases_in(&path_of_live_data).await;
        for database in [&restored_workspace, &restored_execution] {
            let value = sqlx::query_scalar::<_, String>("SELECT value FROM backup_marker")
                .fetch_one(database)
                .await
                .unwrap();
            assert_eq!(value, "original");
        }
        restored_workspace.close().await;
        restored_execution.close().await;
    }

    #[tokio::test]
    async fn failed_post_install_validation_restores_the_previous_directory() {
        let application_data_parent = tempfile::tempdir().unwrap();
        let backup_source = tempfile::tempdir().unwrap();
        let backup_parent = tempfile::tempdir().unwrap();
        let (path_of_live_data, path_of_pending, path_of_rollback, path_of_marker) =
            application_data_paths(application_data_parent.path());
        let (workspace, execution) = databases_in(&path_of_live_data).await;
        insert_backup_markers(&workspace, &execution, "preserved").await;
        let (source_workspace, source_execution) = databases_in(backup_source.path()).await;
        insert_backup_markers(&source_workspace, &source_execution, "replacement").await;
        let receipt = create_backup(
            backup_parent.path(),
            &source_workspace,
            &source_execution,
            PreferenceOfTrialSlots::AllAvailable,
        )
        .await
        .unwrap();
        workspace.close().await;
        execution.close().await;
        source_workspace.close().await;
        source_execution.close().await;

        stage_restore(
            &backup_parent.path().join(receipt.directory_name),
            application_data_parent.path(),
        )
        .await
        .unwrap();
        File::create(&path_of_marker).unwrap().sync_all().unwrap();
        fs::rename(&path_of_live_data, &path_of_rollback).unwrap();
        fs::rename(&path_of_pending, &path_of_live_data).unwrap();
        fs::write(
            path_of_live_data.join(FILE_NAME_OF_WORKSPACE_DATABASE),
            b"corrupt after install",
        )
        .unwrap();

        assert!(
            !apply_pending_restore(application_data_parent.path())
                .await
                .unwrap()
        );
        assert!(!path_of_marker.exists());
        assert!(!path_of_rollback.exists());
        let (workspace, execution) = databases_in(&path_of_live_data).await;
        for database in [&workspace, &execution] {
            let value = sqlx::query_scalar::<_, String>("SELECT value FROM backup_marker")
                .fetch_one(database)
                .await
                .unwrap();
            assert_eq!(value, "preserved");
        }
        workspace.close().await;
        execution.close().await;
    }

    #[tokio::test]
    async fn modified_backup_file_is_rejected_before_restore_is_staged() {
        let source_directory = tempfile::tempdir().unwrap();
        let backup_parent = tempfile::tempdir().unwrap();
        let app_data_parent = tempfile::tempdir().unwrap();
        let (workspace, execution) = databases_in(source_directory.path()).await;
        let receipt = create_backup(
            backup_parent.path(),
            &workspace,
            &execution,
            PreferenceOfTrialSlots::AllAvailable,
        )
        .await
        .unwrap();
        let backup_directory = backup_parent.path().join(receipt.directory_name);
        fs::write(
            backup_directory.join(FILE_NAME_OF_WORKSPACE_DATABASE),
            b"modified",
        )
        .unwrap();

        let error = stage_restore(&backup_directory, app_data_parent.path())
            .await
            .unwrap_err();
        assert!(error.to_string().contains("integrity information"));
        assert!(!application_data_paths(app_data_parent.path()).1.exists());

        workspace.close().await;
        execution.close().await;
    }
}
