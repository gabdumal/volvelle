use std::{
    collections::HashSet,
    ffi::{OsStr, OsString},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::Duration,
};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher, event::ModifyKind};
use sqlx::{Sqlite, SqlitePool, pool::PoolConnection};
use thiserror::Error;
use tokio::{
    sync::mpsc::{self, UnboundedReceiver},
    time::{Instant, sleep_until},
};

use crate::{
    features::simulations::coordinator::CoordinatorOfSimulations,
    infrastructure::database_changes::PublisherOfDatabaseChanges,
};

const DEBOUNCE_OF_DATABASE_EVENTS: Duration = Duration::from_millis(75);

#[derive(Debug, Error)]
pub enum ErrorOfDatabaseWatcher {
    #[error("Could not acquire the SQLite observer connection: {0}")]
    DatabaseConnection(#[from] sqlx::Error),
    #[error("The SQLite database path has no parent directory: {0}")]
    MissingDatabaseDirectory(String),
    #[error("Could not create a filesystem watcher: {0}")]
    CreateWatcher(#[from] notify::Error),
}

/// Keeps a native watcher alive for the application lifetime. The observer
/// connection is held by its task so PRAGMA data_version is always compared on
/// the same SQLite connection.
pub struct WatcherOfDatabase {
    watcher: Arc<Mutex<Option<RecommendedWatcher>>>,
    task: Mutex<Option<tauri::async_runtime::JoinHandle<()>>>,
}

impl WatcherOfDatabase {
    pub async fn start(
        path_of_database: &Path,
        database: SqlitePool,
        publisher: PublisherOfDatabaseChanges,
        coordinator: CoordinatorOfSimulations,
    ) -> Result<Self, ErrorOfDatabaseWatcher> {
        let directory_of_database = path_of_database.parent().ok_or_else(|| {
            ErrorOfDatabaseWatcher::MissingDatabaseDirectory(path_of_database.display().to_string())
        })?;
        let Some(name_of_database) = path_of_database.file_name().map(ToOwned::to_owned) else {
            return Err(ErrorOfDatabaseWatcher::MissingDatabaseDirectory(
                path_of_database.display().to_string(),
            ));
        };

        // A dedicated connection makes data_version meaningful: SQLite increments
        // it when any other connection commits, and leaves it unchanged on rollback.
        // This can include this process's application pool; broad invalidation is safe.
        let mut connection_of_observer = database.acquire().await?;
        let mut last_observed_version = database_version(&mut connection_of_observer).await?;

        let (sender_of_events, receiver_of_events) =
            mpsc::unbounded_channel::<notify::Result<Event>>();
        let mut watcher = notify::recommended_watcher(move |event| {
            if sender_of_events.send(event).is_err() {
                tracing::debug!("The SQLite filesystem event receiver has stopped");
            }
        })?;
        watcher.watch(directory_of_database, RecursiveMode::NonRecursive)?;

        // A directory watch detects sidecar creation/replacement, but some native
        // backends report only directory-entry changes. Watch each existing SQLite
        // file directly as well so writes to an already-open WAL are observable.
        let mut paths_watched = HashSet::new();
        watch_database_files(
            &mut watcher,
            &mut paths_watched,
            directory_of_database,
            &name_of_database,
        )?;

        // Reconcile the small gap between taking the initial data_version reading
        // and successfully registering the directory watch.
        let version_after_watching = database_version(&mut connection_of_observer).await?;
        if version_after_watching != last_observed_version {
            last_observed_version = version_after_watching;
            publisher.publish_observed_database_change();
            coordinator.notify_database_changed();
        }

        let directory_of_database_for_task = directory_of_database.to_path_buf();
        let watcher = Arc::new(Mutex::new(Some(watcher)));
        let context_of_database_watcher = ContextOfDatabaseWatcher {
            receiver_of_events,
            watcher_of_database: watcher.clone(),
            paths_watched,
            directory_of_database: directory_of_database_for_task,
            name_of_database,
            connection_of_observer,
            last_observed_version,
            publisher,
            coordinator,
        };
        let task = tauri::async_runtime::spawn(async move {
            run_database_watcher(context_of_database_watcher).await;
        });

        Ok(Self {
            watcher,
            task: Mutex::new(Some(task)),
        })
    }

    pub async fn shutdown(&self) {
        // Dropping the native watcher closes its event sender. The async receiver
        // then drains and exits, allowing us to join the observer task cleanly.
        let watcher = self
            .watcher
            .lock()
            .ok()
            .and_then(|mut watcher| watcher.take());
        drop(watcher);

        let task = self.task.lock().ok().and_then(|mut task| task.take());
        if let Some(task) = task
            && let Err(error) = task.await
        {
            tracing::warn!(%error, "The SQLite filesystem watcher did not shut down cleanly");
        }
    }
}

struct ContextOfDatabaseWatcher {
    receiver_of_events: UnboundedReceiver<notify::Result<Event>>,
    watcher_of_database: Arc<Mutex<Option<RecommendedWatcher>>>,
    paths_watched: HashSet<PathBuf>,
    directory_of_database: PathBuf,
    name_of_database: OsString,
    connection_of_observer: PoolConnection<Sqlite>,
    last_observed_version: i64,
    publisher: PublisherOfDatabaseChanges,
    coordinator: CoordinatorOfSimulations,
}

async fn run_database_watcher(mut context: ContextOfDatabaseWatcher) {
    while let Some(burst) = wait_for_database_event_burst(
        &mut context.receiver_of_events,
        &context.directory_of_database,
        &context.name_of_database,
    )
    .await
    {
        // Re-arm direct file watches after WAL/SHM/journal files are created or
        // replaced, or when a backend requires a rescan. Ordinary data writes to
        // an existing file do not rebuild its watch. The parent watch remains active.
        if burst.requires_file_watch_refresh {
            match context.watcher_of_database.lock() {
                Ok(mut watcher) => {
                    if let Some(watcher) = watcher.as_mut()
                        && let Err(error) = watch_database_files(
                            watcher,
                            &mut context.paths_watched,
                            &context.directory_of_database,
                            &context.name_of_database,
                        )
                    {
                        tracing::warn!(%error, "Could not watch a SQLite database or sidecar file");
                    }
                }
                Err(error) => {
                    tracing::warn!(%error, "Could not lock the SQLite filesystem watcher");
                }
            }
        }

        match database_version(&mut context.connection_of_observer).await {
            Ok(current_version) if current_version != context.last_observed_version => {
                context.last_observed_version = current_version;
                context.publisher.publish_observed_database_change();
                // Another process may have inserted/resumed queue work while this
                // process's scheduler was asleep. Re-read SQLite; never mirror a queue.
                context.coordinator.notify_database_changed();
            }
            Ok(_) => {
                // File activity without a committed change includes rollback-only
                // WAL activity and SQLite sidecar creation/removal.
            }
            Err(error) => {
                tracing::warn!(%error, "Could not inspect SQLite data_version after a filesystem event");
            }
        }
    }
}

fn watch_database_files(
    watcher: &mut RecommendedWatcher,
    paths_watched: &mut HashSet<PathBuf>,
    directory_of_database: &Path,
    name_of_database: &OsStr,
) -> Result<(), notify::Error> {
    for suffix in ["", "-wal", "-shm", "-journal"] {
        let mut name_of_file = name_of_database.to_os_string();
        name_of_file.push(suffix);
        let path_of_file = directory_of_database.join(name_of_file);

        if path_of_file.is_file() {
            // A file may have been deleted and recreated within one coalesced event
            // burst. Refresh existing watches as well as adding newly created files.
            if paths_watched.remove(&path_of_file) {
                let _ = watcher.unwatch(&path_of_file);
            }
            watcher.watch(&path_of_file, RecursiveMode::NonRecursive)?;
            paths_watched.insert(path_of_file);
        } else if paths_watched.remove(&path_of_file) {
            // On inotify/kqueue a deleted file loses its watch. Unwatch is best
            // effort because some backends already discard it on deletion.
            let _ = watcher.unwatch(&path_of_file);
        }
    }

    Ok(())
}

async fn database_version(connection: &mut PoolConnection<Sqlite>) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar::<_, i64>("PRAGMA data_version")
        .fetch_one(&mut **connection)
        .await
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct BurstOfDatabaseEvents {
    requires_file_watch_refresh: bool,
}

async fn wait_for_database_event_burst(
    receiver: &mut UnboundedReceiver<notify::Result<Event>>,
    directory_of_database: &Path,
    name_of_database: &std::ffi::OsStr,
) -> Option<BurstOfDatabaseEvents> {
    let mut burst = BurstOfDatabaseEvents::default();

    loop {
        match receiver.recv().await {
            Some(Ok(event))
                if is_event_for_database(&event, directory_of_database, name_of_database) =>
            {
                burst.requires_file_watch_refresh =
                    event_requires_file_watch_refresh(&event, directory_of_database);
                break;
            }
            Some(Ok(_)) => {}
            Some(Err(error)) => {
                tracing::warn!(%error, "SQLite filesystem watcher reported an error");
                burst.requires_file_watch_refresh = true;
                break;
            }
            None => return None,
        }
    }

    let mut deadline = Instant::now() + DEBOUNCE_OF_DATABASE_EVENTS;
    loop {
        tokio::select! {
            _ = sleep_until(deadline) => return Some(burst),
            event = receiver.recv() => match event {
                Some(Ok(event))
                    if is_event_for_database(&event, directory_of_database, name_of_database) =>
                {
                    burst.requires_file_watch_refresh |= event_requires_file_watch_refresh(
                        &event,
                        directory_of_database,
                    );
                    deadline = Instant::now() + DEBOUNCE_OF_DATABASE_EVENTS;
                }
                Some(Ok(_)) => {}
                Some(Err(error)) => {
                    tracing::warn!(%error, "SQLite filesystem watcher reported an error");
                    burst.requires_file_watch_refresh = true;
                    deadline = Instant::now() + DEBOUNCE_OF_DATABASE_EVENTS;
                }
                None => return Some(burst),
            }
        }
    }
}

fn event_requires_file_watch_refresh(event: &Event, directory_of_database: &Path) -> bool {
    event.need_rescan()
        || event.paths.is_empty()
        || event.paths.iter().any(|path| path == directory_of_database)
        || matches!(
            event.kind,
            EventKind::Create(_) | EventKind::Remove(_) | EventKind::Modify(ModifyKind::Name(_))
        )
}

fn is_event_for_database(
    event: &Event,
    directory_of_database: &Path,
    name_of_database: &std::ffi::OsStr,
) -> bool {
    if event.need_rescan() {
        return true;
    }
    if matches!(event.kind, EventKind::Access(_)) {
        return false;
    }

    // Some native backends report the watched directory for a change rather
    // than the changed child path. An empty path list can also mean that the
    // backend cannot identify the affected path. In both cases, checking
    // PRAGMA data_version is cheap and lets SQLite decide whether anything
    // actually committed.
    if event.paths.is_empty() {
        return true;
    }

    let name_of_database = name_of_database.to_string_lossy();
    event.paths.iter().any(|path| {
        if path == directory_of_database {
            return true;
        }

        let Some(name) = path.file_name() else {
            return false;
        };
        let name = name.to_string_lossy();
        name == name_of_database.as_ref()
            || name
                .strip_prefix(name_of_database.as_ref())
                .is_some_and(|suffix| matches!(suffix, "-wal" | "-shm" | "-journal"))
    })
}

#[cfg(test)]
mod tests {
    use std::{ffi::OsStr, path::Path};

    use notify::{Event, EventKind};
    use sqlx::SqlitePool;
    use tempfile::tempdir;
    use tokio::sync::mpsc;

    use crate::infrastructure::database::connect_database;

    use super::{
        BurstOfDatabaseEvents, database_version, event_requires_file_watch_refresh,
        is_event_for_database, wait_for_database_event_burst,
    };

    #[test]
    fn recognizes_only_database_and_sqlite_sidecar_paths() {
        for suffix in ["", "-wal", "-shm", "-journal"] {
            let path = Path::new("/data").join(format!("volvelle.sqlite3{suffix}"));
            let event = Event::new(EventKind::Any).add_path(path);
            assert!(is_event_for_database(
                &event,
                Path::new("/data"),
                OsStr::new("volvelle.sqlite3")
            ));
        }

        let unrelated = Event::new(EventKind::Any).add_path("/data/preferences.json".into());
        assert!(!is_event_for_database(
            &unrelated,
            Path::new("/data"),
            OsStr::new("volvelle.sqlite3")
        ));

        let directory_event = Event::new(EventKind::Any).add_path("/data".into());
        assert!(is_event_for_database(
            &directory_event,
            Path::new("/data"),
            OsStr::new("volvelle.sqlite3")
        ));

        let ambiguous_event = Event::new(EventKind::Any);
        assert!(is_event_for_database(
            &ambiguous_event,
            Path::new("/data"),
            OsStr::new("volvelle.sqlite3")
        ));

        let access = Event::new(EventKind::Access(notify::event::AccessKind::Read))
            .add_path("/data/volvelle.sqlite3".into());
        assert!(!is_event_for_database(
            &access,
            Path::new("/data"),
            OsStr::new("volvelle.sqlite3")
        ));
    }

    #[test]
    fn refreshes_file_watches_for_sidecar_replacement_and_ambiguous_backend_events() {
        let directory_event = Event::new(EventKind::Any).add_path("/data".into());
        assert!(event_requires_file_watch_refresh(
            &directory_event,
            Path::new("/data")
        ));

        let removed_wal = Event::new(EventKind::Remove(notify::event::RemoveKind::File))
            .add_path("/data/volvelle.sqlite3-wal".into());
        assert!(event_requires_file_watch_refresh(
            &removed_wal,
            Path::new("/data")
        ));

        let modified_wal = Event::new(EventKind::Modify(notify::event::ModifyKind::Data(
            notify::event::DataChange::Any,
        )))
        .add_path("/data/volvelle.sqlite3-wal".into());
        assert!(!event_requires_file_watch_refresh(
            &modified_wal,
            Path::new("/data")
        ));

        let ambiguous_event = Event::new(EventKind::Any);
        assert!(event_requires_file_watch_refresh(
            &ambiguous_event,
            Path::new("/data")
        ));
    }

    #[tokio::test]
    async fn coalesces_database_file_event_bursts_into_one_invalidation() {
        let (sender, mut receiver) = mpsc::unbounded_channel();
        for _ in 0..5 {
            sender
                .send(Ok(
                    Event::new(EventKind::Any).add_path("/data/volvelle.sqlite3-wal".into())
                ))
                .unwrap();
        }
        drop(sender);

        assert_eq!(
            wait_for_database_event_burst(
                &mut receiver,
                Path::new("/data"),
                OsStr::new("volvelle.sqlite3")
            )
            .await,
            Some(BurstOfDatabaseEvents::default())
        );
        assert_eq!(
            wait_for_database_event_burst(
                &mut receiver,
                Path::new("/data"),
                OsStr::new("volvelle.sqlite3")
            )
            .await,
            None
        );
    }

    async fn database_with_path(path: &Path) -> SqlitePool {
        connect_database(path)
            .await
            .expect("database should initialize")
    }

    #[tokio::test]
    async fn data_version_changes_only_for_committed_writes_from_another_connection() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("volvelle.sqlite3");
        let database_of_observer = database_with_path(&path).await;
        let database_of_another_process = database_with_path(&path).await;
        let mut connection_of_observer = database_of_observer.acquire().await.unwrap();
        let mut last_observed_version =
            database_version(&mut connection_of_observer).await.unwrap();

        let mut transaction = database_of_another_process.begin().await.unwrap();
        sqlx::query(
            "INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, 'Rolled back', 'rolled back', '')",
        )
        .bind("00000000-0000-4000-8000-000000000001")
        .execute(&mut *transaction)
        .await
        .unwrap();
        transaction.rollback().await.unwrap();
        let version_after_rollback = database_version(&mut connection_of_observer).await.unwrap();
        assert_eq!(version_after_rollback, last_observed_version);

        sqlx::query(
            "INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, 'Committed', 'committed', '')",
        )
        .bind("00000000-0000-4000-8000-000000000002")
        .execute(&database_of_another_process)
        .await
        .unwrap();
        let version_after_commit = database_version(&mut connection_of_observer).await.unwrap();
        assert_ne!(version_after_commit, last_observed_version);
        last_observed_version = version_after_commit;

        let unchanged_version = database_version(&mut connection_of_observer).await.unwrap();
        assert_eq!(unchanged_version, last_observed_version);
    }
}
