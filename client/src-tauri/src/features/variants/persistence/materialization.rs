use std::collections::HashSet;

use sqlx::SqliteConnection;

use crate::features::variants::materialization::PartsOfAutomaticVariantMaterialization;

use super::{
    ErrorOfVariantPersistence,
    inspection::validate_inspection_relationships,
    mapping::{kind_for_database, selection_mode_for_database},
    variants::insert_variant,
};

/// Persists the immutable Option/Item/Origin inspection and its successful base Variants.
pub async fn insert_automatic_materialization(
    connection: &mut SqliteConnection,
    materialization: &PartsOfAutomaticVariantMaterialization,
) -> Result<(), ErrorOfVariantPersistence> {
    validate_generated_materialization(materialization)?;
    insert_options_and_origin_definitions(connection, materialization).await?;
    for variant in &materialization.variants {
        insert_variant(connection, variant).await?;
    }
    Ok(())
}

async fn insert_options_and_origin_definitions(
    connection: &mut SqliteConnection,
    materialization: &PartsOfAutomaticVariantMaterialization,
) -> Result<(), ErrorOfVariantPersistence> {
    for option in &materialization.inspection.options {
        if option.id_of_prototype != materialization.id_of_prototype {
            return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
        }
        sqlx::query(
            "INSERT INTO options_of_prototype (id, id_of_prototype, name, declaration_order) VALUES (?, ?, ?, ?)",
        )
        .bind(option.id.to_string())
        .bind(option.id_of_prototype.to_string())
        .bind(&option.name)
        .bind(i64::from(option.declaration_order))
        .execute(&mut *connection)
        .await?;

        for item in &option.items {
            sqlx::query(
                "INSERT INTO items_of_option (id, id_of_option, id_of_prototype, name, description, declaration_order) VALUES (?, ?, ?, ?, ?, ?)",
            )
            .bind(item.id.to_string())
            .bind(option.id.to_string())
            .bind(option.id_of_prototype.to_string())
            .bind(&item.name)
            .bind(item.description.as_deref())
            .bind(i64::from(item.declaration_order))
            .execute(&mut *connection)
            .await?;
        }
    }

    for origin in &materialization.inspection.origin_definitions {
        if origin.id_of_prototype != materialization.id_of_prototype {
            return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
        }
        sqlx::query(
            "INSERT INTO origin_definitions_of_prototype (id, id_of_prototype, kind, display_name, declaration_order) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(origin.id.to_string())
        .bind(origin.id_of_prototype.to_string())
        .bind(kind_for_database(origin.kind))
        .bind(&origin.display_name)
        .bind(i64::from(origin.declaration_order))
        .execute(&mut *connection)
        .await?;

        for option_definition in &origin.options {
            sqlx::query(
                "INSERT INTO options_of_origin_definition (id_of_origin_definition, id_of_option, id_of_prototype, selection_mode, id_of_base_item) VALUES (?, ?, ?, ?, ?)",
            )
            .bind(origin.id.to_string())
            .bind(option_definition.id_of_option.to_string())
            .bind(origin.id_of_prototype.to_string())
            .bind(selection_mode_for_database(option_definition.selection_mode))
            .bind(option_definition.id_of_base_item.to_string())
            .execute(&mut *connection)
            .await?;

            for id_of_item in option_definition
                .ids_of_allowed_items
                .iter()
                .filter(|id_of_item| **id_of_item != option_definition.id_of_base_item)
            {
                sqlx::query(
                    "INSERT INTO items_allowed_by_origin_option (id_of_origin_definition, id_of_option, id_of_option_item, id_of_prototype) VALUES (?, ?, ?, ?)",
                )
                .bind(origin.id.to_string())
                .bind(option_definition.id_of_option.to_string())
                .bind(id_of_item.to_string())
                .bind(origin.id_of_prototype.to_string())
                .execute(&mut *connection)
                .await?;
            }
        }
    }
    Ok(())
}

fn validate_generated_materialization(
    materialization: &PartsOfAutomaticVariantMaterialization,
) -> Result<(), ErrorOfVariantPersistence> {
    if materialization
        .inspection
        .options
        .iter()
        .any(|option| option.id_of_prototype != materialization.id_of_prototype)
        || materialization
            .inspection
            .origin_definitions
            .iter()
            .any(|origin| origin.id_of_prototype != materialization.id_of_prototype)
        || materialization
            .variants
            .iter()
            .any(|variant| variant.id_of_prototype() != &materialization.id_of_prototype)
    {
        return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
    }
    validate_inspection_relationships(
        materialization.id_of_prototype,
        &materialization.inspection,
    )?;

    let mut identifiers = HashSet::new();
    let mut fingerprints = HashSet::new();
    for variant in &materialization.variants {
        materialization
            .inspection
            .validate_selection(variant.option_selections())
            .map_err(|error| ErrorOfVariantPersistence::InvalidStoredData(error.to_string()))?;
        if !identifiers.insert(*variant.id())
            || !fingerprints.insert(variant.fingerprint().to_string())
        {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "automatically generated Variant identifiers and configurations must be unique"
                    .to_owned(),
            ));
        }
        let expected_origins = materialization
            .inspection
            .all_matching_origins(variant.option_selections());
        if expected_origins != variant.origins() {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "a Variant does not contain the complete set of matching Origin definitions"
                    .to_owned(),
            ));
        }
    }
    Ok(())
}
