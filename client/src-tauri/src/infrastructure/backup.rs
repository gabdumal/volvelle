//! User-managed backups of the application's SQLite database and machine settings.
//!
//! A backup is one consistent SQLite snapshot plus the small machine-local settings file.
//! Restore replaces the application-data directory before the database is opened.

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

const DIRECTORY_NAME_OF_PENDING_RESTORE: &str = ".volvelle.restore-pending";
const DIRECTORY_NAME_OF_RESTORE_ROLLBACK: &str = ".volvelle.restore-rollback";
const FILE_NAME_OF_RESTORE_MARKER: &str = ".volvelle.restore-in-progress";
const FILE_NAME_OF_MANIFEST: &str = "manifest.json";
const FILE_NAME_OF_DATABASE: &str = "volvelle.sqlite3";
const FILE_NAME_OF_MACHINE_SETTINGS: &str = machine_settings::FILE_NAME_OF_MACHINE_SETTINGS;
const VERSION_OF_BACKUP_FORMAT: u32 = 1;
const FILE_NAMES_OF_BACKUP_CONTENTS: [&str; 3] = [
    FILE_NAME_OF_MANIFEST,
    FILE_NAME_OF_DATABASE,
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

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptOfBackup {
    pub directory_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ManifestOfBackup {
    format_version: u32,
    application_version: String,
    created_at_unix_ms: u64,
    migration_versions: Vec<i64>,
    files: FilesOfBackup,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FilesOfBackup {
    database: MetadataOfBackupFile,
    machine_settings: MetadataOfBackupFile,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MetadataOfBackupFile {
    size_bytes: u64,
    sha256: String,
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

/// Creates a timestamped backup directory in the selected parent directory.
pub async fn create_backup(
    parent_directory: &Path,
    database: &SqlitePool,
    preference_of_trial_slots: PreferenceOfTrialSlots,
) -> Result<ReceiptOfBackup, ErrorOfBackup> {
    fs::create_dir_all(parent_directory)?;
    if !parent_directory.is_dir() {
        return Err(ErrorOfBackup::Invalid(
            "Choose an existing folder for the backup.".to_owned(),
        ));
    }

    let directory_name = format!("volvelle-backup-{}", unique_suffix());
    let temporary_directory = parent_directory.join(format!(".{directory_name}.tmp"));
    let destination_directory = parent_directory.join(&directory_name);
    fs::create_dir(&temporary_directory)?;

    let result = async {
        let path_of_database = temporary_directory.join(FILE_NAME_OF_DATABASE);
        create_database_snapshot(database, &path_of_database).await?;

        let path_of_settings = temporary_directory.join(FILE_NAME_OF_MACHINE_SETTINGS);
        let settings = machine_settings::serialize_backup(preference_of_trial_slots)
            .map_err(ErrorOfBackup::Invalid)?;
        fs::write(&path_of_settings, settings)?;
        sync_file(&path_of_database)?;
        sync_file(&path_of_settings)?;

        let manifest = ManifestOfBackup {
            format_version: VERSION_OF_BACKUP_FORMAT,
            application_version: env!("CARGO_PKG_VERSION").to_owned(),
            created_at_unix_ms: timestamp_unix_ms(),
            migration_versions: database::migration_versions(),
            files: FilesOfBackup {
                database: metadata_of_file(&path_of_database)?,
                machine_settings: metadata_of_file(&path_of_settings)?,
            },
        };
        let path_of_manifest = temporary_directory.join(FILE_NAME_OF_MANIFEST);
        let mut manifest_file = File::create(&path_of_manifest)?;
        manifest_file.write_all(&serde_json::to_vec_pretty(&manifest)?)?;
        manifest_file.sync_all()?;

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
        let integrity = sqlx::query_scalar::<_, String>("PRAGMA integrity_check")
            .fetch_all(&pool)
            .await?;
        if integrity.as_slice() != ["ok"] {
            return Err(ErrorOfBackup::Invalid(
                "The backup database failed SQLite integrity_check.".to_owned(),
            ));
        }
        if !sqlx::query("PRAGMA foreign_key_check")
            .fetch_all(&pool)
            .await?
            .is_empty()
        {
            return Err(ErrorOfBackup::Invalid(
                "The backup database contains foreign-key violations.".to_owned(),
            ));
        }

        let versions = sqlx::query_scalar::<_, i64>(
            "SELECT version FROM _sqlx_migrations WHERE success = 1 ORDER BY version",
        )
        .fetch_all(&pool)
        .await?;
        if versions != expected_migration_versions {
            return Err(ErrorOfBackup::Invalid(
                "The backup database schema is not compatible with this Volvelle build.".to_owned(),
            ));
        }

        let has_required_tables = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master \
             WHERE type = 'table' AND name IN ('projects', 'simulations', 'trials_of_simulation')",
        )
        .fetch_one(&pool)
        .await?;
        if has_required_tables != 3 {
            return Err(ErrorOfBackup::Invalid(
                "The backup database is missing required Volvelle tables.".to_owned(),
            ));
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
    let current_versions = database::migration_versions();
    if manifest.migration_versions != current_versions {
        return Err(ErrorOfBackup::Invalid(
            "This backup was created with a database schema that is not compatible with this Volvelle build."
                .to_owned(),
        ));
    }

    for (file_name, expected) in [
        (FILE_NAME_OF_DATABASE, &manifest.files.database),
        (
            FILE_NAME_OF_MACHINE_SETTINGS,
            &manifest.files.machine_settings,
        ),
    ] {
        let actual = metadata_of_file(&directory.join(file_name))?;
        if actual.size_bytes != expected.size_bytes || actual.sha256 != expected.sha256 {
            return Err(ErrorOfBackup::Invalid(format!(
                "The backup file '{file_name}' does not match its integrity information."
            )));
        }
    }

    machine_settings::validate_backup(&fs::read(directory.join(FILE_NAME_OF_MACHINE_SETTINGS))?)
        .map_err(ErrorOfBackup::Invalid)?;
    validate_database(&directory.join(FILE_NAME_OF_DATABASE), &current_versions).await?;
    Ok(manifest)
}

/// Prevents a backup from being placed inside the directory replaced by restore.
pub fn ensure_backup_is_outside_live_data(
    path: &Path,
    live_data_directory: &Path,
) -> Result<(), ErrorOfBackup> {
    let path = fs::canonicalize(path)?;
    let live_data_directory = fs::canonicalize(live_data_directory)?;
    if path.starts_with(&live_data_directory) {
        return Err(ErrorOfBackup::Invalid(
            "Choose a backup folder outside Volvelle's application data directory.".to_owned(),
        ));
    }
    Ok(())
}

fn application_data_paths(parent: &Path) -> (PathBuf, PathBuf, PathBuf, PathBuf) {
    (
        parent.join(database::DIRECTORY_NAME_OF_APPLICATION_DATA),
        parent.join(DIRECTORY_NAME_OF_PENDING_RESTORE),
        parent.join(DIRECTORY_NAME_OF_RESTORE_ROLLBACK),
        parent.join(FILE_NAME_OF_RESTORE_MARKER),
    )
}

/// Validates and stages a backup beside the live application-data directory.
pub async fn stage_restore(
    source_directory: &Path,
    application_data_parent: &Path,
) -> Result<ReceiptOfBackup, ErrorOfBackup> {
    validate_backup_directory(source_directory).await?;
    fs::create_dir_all(application_data_parent)?;
    let (_, pending, rollback, marker) = application_data_paths(application_data_parent);
    if marker.exists() || rollback.exists() {
        return Err(ErrorOfBackup::Invalid(
            "A previous restore is still being recovered. Restart Volvelle before trying again."
                .to_owned(),
        ));
    }
    if pending.exists() {
        fs::remove_dir_all(&pending)?;
    }
    fs::create_dir(&pending)?;

    let copy_result = (|| {
        for name in FILE_NAMES_OF_BACKUP_CONTENTS {
            let destination = pending.join(name);
            fs::copy(source_directory.join(name), &destination)?;
            sync_file(&destination)?;
        }
        Ok::<(), ErrorOfBackup>(())
    })();
    if let Err(error) = copy_result {
        let _ = fs::remove_dir_all(&pending);
        return Err(error);
    }
    if let Err(error) = validate_backup_directory(&pending).await {
        let _ = fs::remove_dir_all(&pending);
        return Err(error);
    }

    Ok(ReceiptOfBackup {
        directory_name: source_directory
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("Volvelle backup")
            .to_owned(),
    })
}

/// Installs a staged restore before SQLite is opened.
pub async fn apply_pending_restore(application_data_parent: &Path) -> Result<bool, ErrorOfBackup> {
    fs::create_dir_all(application_data_parent)?;
    let (live, pending, rollback, marker) = application_data_paths(application_data_parent);

    if !pending.exists() && !marker.exists() {
        if rollback.exists() {
            if live.exists() {
                fs::remove_dir_all(rollback)?;
            } else {
                fs::rename(rollback, live)?;
            }
        }
        return Ok(false);
    }

    if pending.exists() {
        validate_backup_directory(&pending).await?;
    }
    if !marker.exists() {
        File::create(&marker)?.sync_all()?;
    }

    if pending.exists() {
        if live.exists() {
            if rollback.exists() {
                return Err(ErrorOfBackup::Invalid(
                    "Restore recovery found both live and rollback data directories.".to_owned(),
                ));
            }
            fs::rename(&live, &rollback)?;
        }
        if let Err(error) = fs::rename(&pending, &live) {
            if rollback.exists() && !live.exists() {
                fs::rename(&rollback, &live)?;
            }
            return Err(error.into());
        }
    }

    let manifest = match validate_backup_directory(&live).await {
        Ok(manifest) => manifest,
        Err(error) => {
            if rollback.exists() {
                if live.exists() {
                    fs::remove_dir_all(&live)?;
                }
                fs::rename(&rollback, &live)?;
            }
            if marker.exists() {
                fs::remove_file(&marker)?;
            }
            return Err(error);
        }
    };

    if marker.exists() {
        fs::remove_file(&marker)?;
    }
    if rollback.exists() {
        fs::remove_dir_all(&rollback)?;
    }
    tracing::info!(
        application_version = %manifest.application_version,
        created_at_unix_ms = manifest.created_at_unix_ms,
        "Restored Volvelle database and machine settings"
    );
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manifest_json() -> serde_json::Value {
        serde_json::to_value(ManifestOfBackup {
            format_version: VERSION_OF_BACKUP_FORMAT,
            application_version: "0.2.0".to_owned(),
            created_at_unix_ms: 1,
            migration_versions: vec![1],
            files: FilesOfBackup {
                database: MetadataOfBackupFile {
                    size_bytes: 1,
                    sha256: "00".to_owned(),
                },
                machine_settings: MetadataOfBackupFile {
                    size_bytes: 1,
                    sha256: "11".to_owned(),
                },
            },
        })
        .expect("manifest should serialize")
    }

    #[test]
    fn backup_manifest_rejects_unknown_fields_at_every_object_level() {
        let mut manifest = manifest_json();
        manifest
            .as_object_mut()
            .expect("manifest object")
            .insert("legacyField".to_owned(), serde_json::Value::Null);
        assert!(serde_json::from_value::<ManifestOfBackup>(manifest).is_err());

        let mut manifest = manifest_json();
        manifest["files"]
            .as_object_mut()
            .expect("files object")
            .insert("legacyField".to_owned(), serde_json::Value::Null);
        assert!(serde_json::from_value::<ManifestOfBackup>(manifest).is_err());

        let mut manifest = manifest_json();
        manifest["files"]["database"]
            .as_object_mut()
            .expect("database metadata object")
            .insert("legacyField".to_owned(), serde_json::Value::Null);
        assert!(serde_json::from_value::<ManifestOfBackup>(manifest).is_err());
    }
}
