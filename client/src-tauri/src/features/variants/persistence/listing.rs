use std::collections::HashMap;

use sqlx::{SqliteConnection, SqlitePool};

use crate::{
    features::variants::{
        inspection::{InspectionOfPrototype, OptionSelection, OriginOfVariant},
        model::Variant,
    },
    shared::domain::ids::{IdOfOption, IdOfOptionItem, IdOfOriginDefinition, IdOfPrototype},
};

use super::{
    ErrorOfVariantPersistence,
    inspection::get_inspection_of_prototype_from_connection,
    mapping::{
        RowOfOptionSelectionOfVariant, RowOfOriginOfVariant, RowOfVariant, parse_id,
        parse_origin_kind, variant_from_row,
    },
};

pub async fn list_variants_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<Variant>, ErrorOfVariantPersistence> {
    let mut transaction = database.begin().await?;
    let inspection =
        get_inspection_of_prototype_from_connection(&mut transaction, id_of_prototype).await?;
    let variants = load_variants(&mut transaction, id_of_prototype, &inspection).await?;
    transaction.commit().await?;
    Ok(variants)
}

async fn load_variants(
    connection: &mut SqliteConnection,
    id_of_prototype: IdOfPrototype,
    inspection: &InspectionOfPrototype,
) -> Result<Vec<Variant>, ErrorOfVariantPersistence> {
    let rows = sqlx::query_as::<_, RowOfVariant>(
        "SELECT variant.id, variant.id_of_prototype, variant.name, variant.key_of_name, variant.notes, variant.fingerprint, variant.version_of_fingerprint, activation.is_active FROM variants_of_prototype AS variant LEFT JOIN activation_of_variant AS activation ON activation.id_of_variant = variant.id WHERE variant.id_of_prototype = ? ORDER BY variant.key_of_name IS NULL, variant.key_of_name, variant.id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(&mut *connection)
    .await?;

    let selection_rows = sqlx::query_as::<_, RowOfOptionSelectionOfVariant>(
        "SELECT selection.id_of_variant, selection.id_of_option, selection.id_of_option_item FROM option_selections_of_variant AS selection INNER JOIN variants_of_prototype AS variant ON variant.id = selection.id_of_variant INNER JOIN options_of_prototype AS option ON option.id = selection.id_of_option WHERE variant.id_of_prototype = ? ORDER BY selection.id_of_variant, option.declaration_order, option.id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(&mut *connection)
    .await?;
    let mut selections_by_variant = HashMap::<String, Vec<OptionSelection>>::new();
    for row in selection_rows {
        selections_by_variant
            .entry(row.id_of_variant)
            .or_default()
            .push(OptionSelection {
                id_of_option: parse_id::<IdOfOption>(&row.id_of_option, "Option")?,
                id_of_option_item: parse_id::<IdOfOptionItem>(
                    &row.id_of_option_item,
                    "Option Item",
                )?,
            });
    }

    let origin_rows = sqlx::query_as::<_, RowOfOriginOfVariant>(
        "SELECT association.id_of_variant, origin.id AS id_of_origin_definition, origin.kind, origin.display_name FROM origins_of_variant AS association INNER JOIN origin_definitions_of_prototype AS origin ON origin.id = association.id_of_origin_definition AND origin.id_of_prototype = association.id_of_prototype INNER JOIN variants_of_prototype AS variant ON variant.id = association.id_of_variant WHERE variant.id_of_prototype = ? ORDER BY association.id_of_variant, origin.declaration_order, origin.id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(&mut *connection)
    .await?;
    let mut origins_by_variant = HashMap::<String, Vec<OriginOfVariant>>::new();
    for row in origin_rows {
        origins_by_variant
            .entry(row.id_of_variant)
            .or_default()
            .push(OriginOfVariant {
                id_of_origin_definition: parse_id::<IdOfOriginDefinition>(
                    &row.id_of_origin_definition,
                    "Origin definition",
                )?,
                kind: parse_origin_kind(&row.kind)?,
                display_name: row.display_name,
            });
    }

    rows.into_iter()
        .map(|row| {
            let id = row.id.clone();
            let selections = selections_by_variant.remove(&id).unwrap_or_default();
            let origins = origins_by_variant.remove(&id).unwrap_or_default();
            variant_from_row(row, selections, origins, inspection)
        })
        .collect()
}
