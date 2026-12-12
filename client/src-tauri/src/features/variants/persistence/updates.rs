use std::collections::HashSet;

use sqlx::SqlitePool;

use crate::{
    features::variants::model::AnnotationsOfVariant,
    shared::domain::{
        canonical_name::key_of_canonical_name,
        ids::{IdOfPrototype, IdOfVariant},
    },
};

use super::{ChangeOfVariantActivation, ErrorOfVariantPersistence, mapping::map_write_error};

async fn update_annotations_internal(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
    annotations: AnnotationsOfVariant,
) -> Result<(), ErrorOfVariantPersistence> {
    let (name, notes) = annotations
        .into_validated()
        .map_err(ErrorOfVariantPersistence::InvalidAnnotations)?;
    let name_value = name.as_ref().map(|name| name.as_ref().to_owned());
    let key_of_name = name
        .as_ref()
        .map(|name| key_of_canonical_name(name.as_ref()));
    let result = sqlx::query(
        "UPDATE variants_of_prototype SET name = ?, key_of_name = ?, notes = ? WHERE id = ? AND id_of_prototype = ? AND (? IS NULL OR NOT EXISTS (SELECT 1 FROM variants_of_prototype AS sibling WHERE sibling.id_of_prototype = ? AND sibling.key_of_name = ? AND sibling.id <> ?))",
    )
    .bind(name_value)
    .bind(key_of_name.clone())
    .bind(notes.as_ref())
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .bind(key_of_name.clone())
    .bind(id_of_prototype.to_string())
    .bind(key_of_name.clone())
    .bind(id_of_variant.to_string())
    .execute(database)
    .await
    .map_err(map_write_error)?;

    if result.rows_affected() == 0 {
        let exists = sqlx::query_scalar::<_, i64>("SELECT EXISTS(SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?)")
            .bind(id_of_variant.to_string())
            .bind(id_of_prototype.to_string())
            .fetch_one(database)
            .await?;
        if exists == 0 {
            return Err(ErrorOfVariantPersistence::VariantNotFound);
        }
        if key_of_name.is_some() {
            return Err(ErrorOfVariantPersistence::DuplicateNameOfVariant);
        }
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "Variant annotations were not updated".to_owned(),
        ));
    }
    Ok(())
}

pub async fn update_annotations_of_variant(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
    annotations: AnnotationsOfVariant,
) -> Result<(), ErrorOfVariantPersistence> {
    update_annotations_internal(database, id_of_prototype, id_of_variant, annotations).await
}

pub async fn update_activations_of_variants(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    updates: &[ChangeOfVariantActivation],
) -> Result<(), ErrorOfVariantPersistence> {
    let mut seen_ids = HashSet::with_capacity(updates.len());
    for update in updates {
        if !seen_ids.insert(update.id_of_variant) {
            return Err(ErrorOfVariantPersistence::DuplicateUpdateOfActivation);
        }
    }
    if updates.is_empty() {
        return Ok(());
    }

    let mut transaction = database.begin().await?;
    for update in updates {
        let result = sqlx::query(
            "UPDATE activation_of_variant SET is_active = ? WHERE id_of_variant = ? AND EXISTS (SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?)",
        )
        .bind(if update.is_active { 1_i64 } else { 0_i64 })
        .bind(update.id_of_variant.to_string())
        .bind(update.id_of_variant.to_string())
        .bind(id_of_prototype.to_string())
        .execute(&mut *transaction)
        .await?;
        if result.rows_affected() == 0 {
            let exists = sqlx::query_scalar::<_, i64>("SELECT EXISTS(SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?)")
                .bind(update.id_of_variant.to_string())
                .bind(id_of_prototype.to_string())
                .fetch_one(&mut *transaction)
                .await?;
            if exists == 0 {
                return Err(ErrorOfVariantPersistence::VariantNotFound);
            }
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "Variant activation row is missing".to_owned(),
            ));
        }
    }
    transaction.commit().await?;
    Ok(())
}

pub async fn update_activation_of_variant(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
    is_active: bool,
) -> Result<(), ErrorOfVariantPersistence> {
    update_activations_of_variants(
        database,
        id_of_prototype,
        &[ChangeOfVariantActivation {
            id_of_variant,
            is_active,
        }],
    )
    .await
}
