//! Shared fixtures for simulation feature tests.

use sqlx::SqlitePool;
use tempfile::{TempDir, tempdir};

use crate::{
    features::variants::{fingerprint::FingerprintOfConfiguration, inspection::OptionSelection},
    infrastructure::database::{connect_execution_database, connect_workspace_database},
    shared::domain::ids::{
        IdOfOption, IdOfOptionItem, IdOfOriginDefinition, IdOfPrototype, IdOfVariant,
    },
};

/// A test fixture with genuinely independent workspace and execution databases.
/// Test call sites must name the owning pool explicitly to catch boundary mistakes.
pub(crate) struct DatabaseFixture {
    pub workspace_database: SqlitePool,
    pub execution_database: SqlitePool,
}

/// Creates the minimal project/prototype/default-origin-definition/variant graph
/// required by simulation tests, keeping workspace and execution data in separate files.
pub(crate) async fn database_with_variant() -> (TempDir, DatabaseFixture, IdOfVariant) {
    database_with_variant_using_source("(game \"test\")").await
}

pub(crate) async fn database_with_variant_using_source(
    content_of_source: &str,
) -> (TempDir, DatabaseFixture, IdOfVariant) {
    database_with_variant_using_source_and_selections(content_of_source, &[]).await
}

pub(crate) async fn database_with_variant_using_source_and_selections(
    content_of_source: &str,
    selections: &[(&str, &str)],
) -> (TempDir, DatabaseFixture, IdOfVariant) {
    let directory = tempdir().unwrap();
    let workspace_database = connect_workspace_database(directory.path().join("workspace.sqlite3"))
        .await
        .unwrap();
    let execution_database =
        connect_execution_database(directory.path().join("simulation-runs.sqlite3"))
            .await
            .unwrap();
    let id_of_project = "00000000-0000-4000-8000-000000000001";
    let id_of_prototype = IdOfPrototype::new_v4();
    let id_of_variant = IdOfVariant::new_v4();
    let id_of_origin_definition = IdOfOriginDefinition::new_v4();

    sqlx::query(
        "INSERT INTO projects (id, name, key_of_name, notes) VALUES (?, 'Project', 'project', '')",
    )
    .bind(id_of_project)
    .execute(&workspace_database)
    .await
    .unwrap();
    sqlx::query("INSERT INTO prototypes (id, id_of_project, name, key_of_name, notes, name_of_source_file, content) VALUES (?, ?, 'Prototype', 'prototype', '', 'game.lud', ?)")
        .bind(id_of_prototype.to_string())
        .bind(id_of_project)
        .bind(content_of_source)
        .execute(&workspace_database)
        .await
        .unwrap();

    let mut persisted_selections = Vec::with_capacity(selections.len());
    for (index, (name_of_option, name_of_item)) in selections.iter().enumerate() {
        let id_of_option = IdOfOption::new_v4();
        let id_of_option_item = IdOfOptionItem::new_v4();
        sqlx::query(
            "INSERT INTO options_of_prototype \
             (id, id_of_prototype, name, declaration_order) VALUES (?, ?, ?, ?)",
        )
        .bind(id_of_option.to_string())
        .bind(id_of_prototype.to_string())
        .bind(name_of_option)
        .bind(i64::try_from(index).unwrap())
        .execute(&workspace_database)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO items_of_option \
             (id, id_of_option, id_of_prototype, name, description, declaration_order) \
             VALUES (?, ?, ?, ?, NULL, 0)",
        )
        .bind(id_of_option_item.to_string())
        .bind(id_of_option.to_string())
        .bind(id_of_prototype.to_string())
        .bind(name_of_item)
        .execute(&workspace_database)
        .await
        .unwrap();
        persisted_selections.push((id_of_option, id_of_option_item));
    }

    sqlx::query("INSERT INTO origin_definitions_of_prototype (id, id_of_prototype, kind, display_name, declaration_order) VALUES (?, ?, 'defaultGame', 'Default game', 0)")
        .bind(id_of_origin_definition.to_string()).bind(id_of_prototype.to_string()).execute(&workspace_database).await.unwrap();

    for (id_of_option, id_of_option_item) in &persisted_selections {
        sqlx::query(
            "INSERT INTO options_of_origin_definition (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) VALUES (?, ?, ?, 'fixed', ?)",
        )
        .bind(id_of_origin_definition.to_string())
        .bind(id_of_option.to_string())
        .bind(id_of_prototype.to_string())
        .bind(id_of_option_item.to_string())
        .execute(&workspace_database)
        .await
        .unwrap();
        // The insert_base_item_into_allowed_items SQLite trigger inserts the
        // fixed base item into items_allowed_by_origin_option automatically.
    }

    let option_selections = persisted_selections
        .iter()
        .map(|(id_of_option, id_of_option_item)| OptionSelection {
            id_of_option: *id_of_option,
            id_of_option_item: *id_of_option_item,
        })
        .collect::<Vec<_>>();
    let fingerprint = FingerprintOfConfiguration::from_selections(&option_selections).to_string();
    sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint) \
         VALUES (?, ?, NULL, NULL, '', ?)",
    )
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .bind(fingerprint)
    .execute(&workspace_database)
    .await
    .unwrap();

    for (id_of_option, id_of_option_item) in &persisted_selections {
        sqlx::query(
            "INSERT INTO option_selections_of_variant (id_of_variant, id_of_option, id_of_option_item, id_of_prototype) VALUES (?, ?, ?, ?)",
        )
        .bind(id_of_variant.to_string())
        .bind(id_of_option.to_string())
        .bind(id_of_option_item.to_string())
        .bind(id_of_prototype.to_string())
        .execute(&workspace_database)
        .await
        .unwrap();
    }
    sqlx::query("INSERT INTO origins_of_variant (id_of_variant, id_of_origin_definition, id_of_prototype) VALUES (?, ?, ?)")
        .bind(id_of_variant.to_string()).bind(id_of_origin_definition.to_string()).bind(id_of_prototype.to_string()).execute(&workspace_database).await.unwrap();
    sqlx::query("UPDATE variants_of_prototype SET is_active = 1 WHERE id = ?")
        .bind(id_of_variant.to_string())
        .execute(&workspace_database)
        .await
        .unwrap();

    (
        directory,
        DatabaseFixture {
            workspace_database,
            execution_database,
        },
        id_of_variant,
    )
}

#[cfg(test)]
mod tests {
    use super::database_with_variant_using_source_and_selections;

    #[tokio::test]
    async fn selected_origin_option_persists_its_base_item_once() {
        let (_directory, database, _variant_id) =
            database_with_variant_using_source_and_selections(
                "(game \"test\")",
                &[("Modelisation", "1D")],
            )
            .await;

        let allowed_item_count =
            sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM items_allowed_by_origin_option")
                .fetch_one(&database.workspace_database)
                .await
                .unwrap();

        assert_eq!(allowed_item_count, 1);
    }
}
