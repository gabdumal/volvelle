use std::collections::HashSet;

use sqlx::SqlitePool;
use tempfile::TempDir;
use volvelle_lib::infrastructure::database::{
    connect_execution_database, connect_workspace_database,
};

struct Databases {
    _directory: TempDir,
    workspace: SqlitePool,
    execution: SqlitePool,
}

async fn databases() -> Databases {
    let directory = tempfile::tempdir().expect("temporary database directory should be created");
    let workspace = connect_workspace_database(directory.path().join("workspace.sqlite3"))
        .await
        .expect("workspace database should migrate");
    let execution = connect_execution_database(directory.path().join("simulation-runs.sqlite3"))
        .await
        .expect("execution database should migrate");
    Databases {
        _directory: directory,
        workspace,
        execution,
    }
}

async fn table_names(database: &SqlitePool) -> HashSet<String> {
    sqlx::query_scalar::<_, String>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .fetch_all(database)
    .await
    .unwrap()
    .into_iter()
    .collect()
}

#[tokio::test]
async fn workspace_and_execution_databases_have_separate_ownership() {
    let databases = databases().await;
    let workspace_tables = table_names(&databases.workspace).await;
    let execution_tables = table_names(&databases.execution).await;

    for table in [
        "projects",
        "prototypes",
        "variants_of_prototype",
        "options_of_prototype",
        "items_of_option",
    ] {
        assert!(
            workspace_tables.contains(table),
            "workspace is missing {table}"
        );
        assert!(
            !execution_tables.contains(table),
            "execution must not own {table}"
        );
    }
    for table in [
        "simulations",
        "trials_of_simulation",
        "trial_result_payloads",
        "trial_player_outcomes",
    ] {
        assert!(
            execution_tables.contains(table),
            "execution is missing {table}"
        );
        assert!(
            !workspace_tables.contains(table),
            "workspace must not own {table}"
        );
    }

    let foreign_keys_from_simulations =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM pragma_foreign_key_list('simulations')")
            .fetch_one(&databases.execution)
            .await
            .unwrap();
    assert_eq!(foreign_keys_from_simulations, 0);

    let workspace_violations = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&databases.workspace)
        .await
        .unwrap();
    let execution_violations = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&databases.execution)
        .await
        .unwrap();
    assert!(workspace_violations.is_empty());
    assert!(execution_violations.is_empty());
}

#[tokio::test]
async fn both_databases_use_wal_and_foreign_key_enforcement() {
    let databases = databases().await;
    for database in [&databases.workspace, &databases.execution] {
        let journal_mode = sqlx::query_scalar::<_, String>("PRAGMA journal_mode")
            .fetch_one(database)
            .await
            .unwrap();
        let foreign_keys = sqlx::query_scalar::<_, i64>("PRAGMA foreign_keys")
            .fetch_one(database)
            .await
            .unwrap();
        let busy_timeout = sqlx::query_scalar::<_, i64>("PRAGMA busy_timeout")
            .fetch_one(database)
            .await
            .unwrap();
        assert_eq!(journal_mode.to_ascii_lowercase(), "wal");
        assert_eq!(foreign_keys, 1);
        assert_eq!(busy_timeout, 5_000);
    }
}

#[tokio::test]
async fn execution_schema_has_no_workflow_triggers_queue_table_or_execution_lease_table() {
    let databases = databases().await;
    let objects = sqlx::query_scalar::<_, String>(
        "SELECT name FROM sqlite_master WHERE type IN ('table','trigger')",
    )
    .fetch_all(&databases.execution)
    .await
    .unwrap();
    assert!(!objects.iter().any(|name| name == "simulation_queue"));
    assert!(
        !objects
            .iter()
            .any(|name| name == "simulation_execution_lease")
    );
    assert!(!objects.iter().any(|name| name.contains("trigger")));

    let trigger_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger'")
            .fetch_one(&databases.execution)
            .await
            .unwrap();
    assert_eq!(trigger_count, 0);

    let active_index_exists = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name='ux_single_active_simulation'",
    )
    .fetch_one(&databases.execution)
    .await
    .unwrap();
    assert_eq!(active_index_exists, 1);
}

#[tokio::test]
async fn trial_history_schema_keeps_payloads_separate_and_indexes_compact_reads() {
    let databases = databases().await;
    let trial_columns = sqlx::query_scalar::<_, String>(
        "SELECT name FROM pragma_table_info('trials_of_simulation')",
    )
    .fetch_all(&databases.execution)
    .await
    .unwrap();
    assert!(
        !trial_columns
            .iter()
            .any(|column| column == "json_of_result")
    );
    assert!(
        trial_columns
            .iter()
            .any(|column| column == "number_of_winning_player")
    );
    assert!(
        trial_columns
            .iter()
            .any(|column| column == "duration_in_milliseconds")
    );
    assert!(
        trial_columns
            .iter()
            .any(|column| column == "count_of_moves")
    );

    let payload_columns = sqlx::query_scalar::<_, String>(
        "SELECT name FROM pragma_table_info('trial_result_payloads')",
    )
    .fetch_all(&databases.execution)
    .await
    .unwrap();
    assert!(
        payload_columns
            .iter()
            .any(|column| column == "json_of_result")
    );

    let indexes =
        sqlx::query_scalar::<_, String>("SELECT name FROM sqlite_master WHERE type='index'")
            .fetch_all(&databases.execution)
            .await
            .unwrap();
    assert!(
        indexes
            .iter()
            .any(|name| name == "ix_trials_by_simulation_number")
    );
    assert!(
        indexes
            .iter()
            .any(|name| name == "ix_trials_by_simulation_status")
    );
}

#[tokio::test]
async fn workspace_triggers_are_limited_to_domain_integrity() {
    let databases = databases().await;
    let trigger_names =
        sqlx::query_scalar::<_, String>("SELECT name FROM sqlite_master WHERE type='trigger'")
            .fetch_all(&databases.workspace)
            .await
            .unwrap();
    assert!(!trigger_names.is_empty());
    assert!(trigger_names.iter().all(|name| {
        !name.contains("simulation") && !name.contains("queue") && !name.contains("notify")
    }));
}
