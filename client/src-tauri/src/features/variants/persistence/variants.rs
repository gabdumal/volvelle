use std::collections::HashSet;

use sqlx::{SqliteConnection, SqlitePool};

use crate::{
    features::variants::{
        fingerprint::VERSION_OF_CONFIGURATION_FINGERPRINT,
        inspection::{InspectionOfPrototype, OptionSelection, OriginOfVariant},
        model::Variant,
    },
    shared::domain::{
        canonical_name::key_of_canonical_name,
        ids::{IdOfOption, IdOfOptionItem, IdOfPrototype, IdOfVariant},
    },
};

use super::{
    ErrorOfVariantPersistence,
    mapping::{map_write_error, parse_id},
};

pub(super) async fn insert_variant(
    connection: &mut SqliteConnection,
    variant: &Variant,
) -> Result<(), ErrorOfVariantPersistence> {
    sqlx::query(
        "INSERT INTO variants_of_prototype (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(variant.id().to_string())
    .bind(variant.id_of_prototype().to_string())
    .bind(variant.name().map(|name| name.as_ref().to_owned()))
    .bind(variant.name().map(|name| key_of_canonical_name(name.as_ref())))
    .bind(variant.notes().as_ref())
    .bind(variant.fingerprint().as_ref())
    .bind(VERSION_OF_CONFIGURATION_FINGERPRINT)
    .execute(&mut *connection)
    .await
    .map_err(map_write_error)?;

    for selection in variant.option_selections() {
        sqlx::query(
            "INSERT INTO option_selections_of_variant (id_of_variant, id_of_option, id_of_option_item, id_of_prototype) VALUES (?, ?, ?, ?)",
        )
        .bind(variant.id().to_string())
        .bind(selection.id_of_option.to_string())
        .bind(selection.id_of_option_item.to_string())
        .bind(variant.id_of_prototype().to_string())
        .execute(&mut *connection)
        .await?;
    }

    // Activation is the SQL completion boundary for a Variant's selections. The
    // Origin-attribution trigger intentionally accepts rows only after this boundary.
    sqlx::query("INSERT INTO activation_of_variant (id_of_variant, is_active) VALUES (?, ?)")
        .bind(variant.id().to_string())
        .bind(if variant.is_active() { 1_i64 } else { 0_i64 })
        .execute(&mut *connection)
        .await?;
    insert_origin_attributions(
        connection,
        variant.id_of_prototype(),
        *variant.id(),
        variant.origins(),
    )
    .await?;
    Ok(())
}

async fn insert_origin_attributions(
    connection: &mut SqliteConnection,
    id_of_prototype: &IdOfPrototype,
    id_of_variant: IdOfVariant,
    origins: &[OriginOfVariant],
) -> Result<(), ErrorOfVariantPersistence> {
    for origin in origins {
        sqlx::query("INSERT INTO origins_of_variant (id_of_variant, id_of_origin_definition, id_of_prototype) VALUES (?, ?, ?)")
            .bind(id_of_variant.to_string())
            .bind(origin.id_of_origin_definition.to_string())
            .bind(id_of_prototype.to_string())
            .execute(&mut *connection)
            .await?;
    }
    Ok(())
}

/// Reuses an exact configuration when present, reconciling its complete Origin set.
pub async fn insert_or_reuse_variant(
    database: &SqlitePool,
    variant: &Variant,
    inspection: &InspectionOfPrototype,
) -> Result<(IdOfVariant, bool), ErrorOfVariantPersistence> {
    let matching_origins = inspection.all_matching_origins(variant.option_selections());
    if matching_origins != variant.origins() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "Variant creation must supply all matching Origin definitions".to_owned(),
        ));
    }

    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let existing = sqlx::query_scalar::<_, String>(
        "SELECT id FROM variants_of_prototype WHERE id_of_prototype = ? AND fingerprint = ?",
    )
    .bind(variant.id_of_prototype().to_string())
    .bind(variant.fingerprint().as_ref())
    .fetch_optional(&mut *transaction)
    .await?;

    if let Some(id) = existing {
        let id_of_existing_variant = parse_id::<IdOfVariant>(&id, "Variant")?;
        let stored_selections = sqlx::query_as::<_, (String, String)>(
            "SELECT id_of_option, id_of_option_item FROM option_selections_of_variant WHERE id_of_variant = ?",
        )
        .bind(&id)
        .fetch_all(&mut *transaction)
        .await?
        .into_iter()
        .map(|(id_of_option, id_of_item)| {
            Ok(OptionSelection {
                id_of_option: parse_id::<IdOfOption>(&id_of_option, "Option")?,
                id_of_option_item: parse_id::<IdOfOptionItem>(&id_of_item, "Option Item")?,
            })
        })
        .collect::<Result<Vec<_>, ErrorOfVariantPersistence>>()?;
        if canonicalize_selections(stored_selections)
            != canonicalize_selections(variant.option_selections().to_vec())
        {
            return Err(ErrorOfVariantPersistence::FingerprintCollision);
        }

        let stored_origin_ids = sqlx::query_scalar::<_, String>(
            "SELECT id_of_origin_definition FROM origins_of_variant WHERE id_of_variant = ?",
        )
        .bind(&id)
        .fetch_all(&mut *transaction)
        .await?;
        let expected_origin_ids = matching_origins
            .iter()
            .map(|origin| origin.id_of_origin_definition.to_string())
            .collect::<HashSet<_>>();
        let stored_origin_ids = stored_origin_ids.into_iter().collect::<HashSet<_>>();
        if stored_origin_ids
            .iter()
            .any(|id| !expected_origin_ids.contains(id))
        {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "an existing Variant has an Origin attribution that does not match its Option–Item selections".to_owned(),
            ));
        }
        let missing_origins = matching_origins
            .into_iter()
            .filter(|origin| {
                !stored_origin_ids.contains(&origin.id_of_origin_definition.to_string())
            })
            .collect::<Vec<_>>();
        insert_origin_attributions(
            &mut transaction,
            variant.id_of_prototype(),
            id_of_existing_variant,
            &missing_origins,
        )
        .await?;
        transaction.commit().await?;
        return Ok((id_of_existing_variant, true));
    }

    insert_variant(&mut transaction, variant).await?;
    transaction.commit().await?;
    Ok((*variant.id(), false))
}

fn canonicalize_selections(mut selections: Vec<OptionSelection>) -> Vec<OptionSelection> {
    selections.sort_by_key(|selection| {
        (
            selection.id_of_option.to_string(),
            selection.id_of_option_item.to_string(),
        )
    });
    selections
}

pub async fn get_prototype_source(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<String, ErrorOfVariantPersistence> {
    sqlx::query_scalar::<_, String>("SELECT content FROM prototypes WHERE id = ?")
        .bind(id_of_prototype.to_string())
        .fetch_optional(database)
        .await?
        .ok_or(ErrorOfVariantPersistence::PrototypeNotFound)
}

/// Deletes a variant and its terminal simulation history atomically.
/// Active simulations must be cancelled by the coordinator before this operation.
pub async fn delete_variant(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
) -> Result<(), ErrorOfVariantPersistence> {
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;

    let prototype_exists =
        sqlx::query_scalar::<_, i64>("SELECT EXISTS(SELECT 1 FROM prototypes WHERE id = ?)")
            .bind(id_of_prototype.to_string())
            .fetch_one(&mut *transaction)
            .await?;
    if prototype_exists == 0 {
        return Err(ErrorOfVariantPersistence::PrototypeNotFound);
    }

    let variant_exists = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS(SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?)",
    )
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .fetch_one(&mut *transaction)
    .await?;
    if variant_exists == 0 {
        return Err(ErrorOfVariantPersistence::VariantNotFound);
    }

    // The command first tears down every simulation and waits for worker-control
    // release. Recheck under the write lock so a concurrent create cannot leave an
    // active or paused simulation behind and cause a partial cascade.
    let has_non_terminal_simulations = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS( \
            SELECT 1 FROM simulations \
            WHERE id_of_variant = ? \
              AND status NOT IN ('completed', 'cancelled', 'failed') \
        )",
    )
    .bind(id_of_variant.to_string())
    .fetch_one(&mut *transaction)
    .await?;
    if has_non_terminal_simulations != 0 {
        return Err(ErrorOfVariantPersistence::SimulationsRequireTeardown);
    }

    // Simulation rows reference variants with ON DELETE RESTRICT. Remove their
    // terminal history explicitly; each simulation's trial history cascades.
    sqlx::query("DELETE FROM simulations WHERE id_of_variant = ?")
        .bind(id_of_variant.to_string())
        .execute(&mut *transaction)
        .await?;

    let result =
        sqlx::query("DELETE FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?")
            .bind(id_of_variant.to_string())
            .bind(id_of_prototype.to_string())
            .execute(&mut *transaction)
            .await?;
    if result.rows_affected() == 0 {
        return Err(ErrorOfVariantPersistence::VariantNotFound);
    }

    transaction.commit().await?;
    Ok(())
}
