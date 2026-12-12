use crate::{
    features::simulations::test_support::database_with_variant,
    shared::domain::ids::{IdOfPrototype, IdOfSimulation, IdOfTrial, IdOfVariant},
};

use super::{ErrorOfVariantPersistence, delete_variant, mapping::map_write_error};

async fn id_of_prototype_for_variant(
    database: &sqlx::SqlitePool,
    id_of_variant: IdOfVariant,
) -> IdOfPrototype {
    let id = sqlx::query_scalar::<_, String>(
        "SELECT id_of_prototype FROM variants_of_prototype WHERE id = ?",
    )
    .bind(id_of_variant.to_string())
    .fetch_one(database)
    .await
    .unwrap();
    id.parse().unwrap()
}

#[tokio::test]
async fn deletes_variant_without_simulations() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_prototype = id_of_prototype_for_variant(&database, id_of_variant).await;

    delete_variant(&database, id_of_prototype, id_of_variant)
        .await
        .unwrap();

    let count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variants_of_prototype WHERE id = ?")
            .bind(id_of_variant.to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
async fn deletes_terminal_simulations_and_their_trial_history_with_variant() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_prototype = id_of_prototype_for_variant(&database, id_of_variant).await;
    let id_of_simulation = IdOfSimulation::new_v4();
    let id_of_trial = IdOfTrial::new_v4();

    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
          version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Simulation to delete', '', ?, 42, 'queued', 'fingerprint', 5, '{}', 1)",
    )
    .bind(id_of_simulation.to_string())
    .bind(id_of_variant.to_string())
    .execute(&database)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO trials_of_simulation (id, id_of_simulation, number_of_trial, status) \
         VALUES (?, ?, 1, 'pending')",
    )
    .bind(id_of_trial.to_string())
    .bind(id_of_simulation.to_string())
    .execute(&database)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE trials_of_simulation \
         SET status = 'cancelled', termination_reason = 'forceCancelled' \
         WHERE id = ?",
    )
    .bind(id_of_trial.to_string())
    .execute(&database)
    .await
    .unwrap();
    sqlx::query("UPDATE simulations SET status = 'cancelled' WHERE id = ?")
        .bind(id_of_simulation.to_string())
        .execute(&database)
        .await
        .unwrap();

    delete_variant(&database, id_of_prototype, id_of_variant)
        .await
        .unwrap();

    let simulation_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    let trial_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM trials_of_simulation WHERE id = ?")
            .bind(id_of_trial.to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    assert_eq!(simulation_count, 0);
    assert_eq!(trial_count, 0);
}

#[tokio::test]
async fn refuses_variant_deletion_while_a_simulation_is_non_terminal() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_prototype = id_of_prototype_for_variant(&database, id_of_variant).await;
    let id_of_simulation = IdOfSimulation::new_v4();

    sqlx::query(
        "INSERT INTO simulations \
         (id, name, notes, id_of_variant, master_seed, status, fingerprint_of_configuration, \
          version_of_fingerprint_algorithm, json_of_configuration, count_of_trials_requested) \
         VALUES (?, 'Queued simulation', '', ?, 42, 'queued', 'fingerprint', 5, '{}', 1)",
    )
    .bind(id_of_simulation.to_string())
    .bind(id_of_variant.to_string())
    .execute(&database)
    .await
    .unwrap();

    let result = delete_variant(&database, id_of_prototype, id_of_variant).await;

    assert!(matches!(
        result,
        Err(ErrorOfVariantPersistence::SimulationsRequireTeardown)
    ));
    let variant_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM variants_of_prototype WHERE id = ?")
            .bind(id_of_variant.to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    let simulation_count =
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM simulations WHERE id = ?")
            .bind(id_of_simulation.to_string())
            .fetch_one(&database)
            .await
            .unwrap();
    assert_eq!(variant_count, 1);
    assert_eq!(simulation_count, 1);
}

#[tokio::test]
async fn classifies_variant_name_fingerprint_and_identifier_conflicts_separately() {
    let (_directory, database, id_of_variant) = database_with_variant().await;
    let id_of_prototype = id_of_prototype_for_variant(&database, id_of_variant).await;
    let original_fingerprint = sqlx::query_scalar::<_, String>(
        "SELECT fingerprint FROM variants_of_prototype WHERE id = ?",
    )
    .bind(id_of_variant.to_string())
    .fetch_one(&database)
    .await
    .unwrap();

    sqlx::query(
        "UPDATE variants_of_prototype SET name = 'Chess', key_of_name = 'chess' WHERE id = ?",
    )
    .bind(id_of_variant.to_string())
    .execute(&database)
    .await
    .unwrap();

    let duplicate_name_error = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint) \
         VALUES (?, ?, 'CHESS', 'chess', '', 'fingerprint-for-name-conflict', 2)",
    )
    .bind(IdOfVariant::new_v4().to_string())
    .bind(id_of_prototype.to_string())
    .execute(&database)
    .await
    .expect_err("Variant names must be unique within a Prototype");
    assert!(matches!(
        map_write_error(duplicate_name_error),
        ErrorOfVariantPersistence::DuplicateNameOfVariant
    ));

    let duplicate_fingerprint_error = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint) \
         VALUES (?, ?, NULL, NULL, '', ?, 2)",
    )
    .bind(IdOfVariant::new_v4().to_string())
    .bind(id_of_prototype.to_string())
    .bind(&original_fingerprint)
    .execute(&database)
    .await
    .expect_err("A Prototype cannot store the same configuration fingerprint twice");
    assert!(matches!(
        map_write_error(duplicate_fingerprint_error),
        ErrorOfVariantPersistence::FingerprintCollision
    ));

    let duplicate_identifier_error = sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint) \
         VALUES (?, ?, NULL, NULL, '', 'different-fingerprint', 2)",
    )
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .execute(&database)
    .await
    .expect_err("Variant identifiers must be unique");
    assert!(matches!(
        map_write_error(duplicate_identifier_error),
        ErrorOfVariantPersistence::Storage(_)
    ));
}
