use std::collections::{HashMap, HashSet};

use sqlx::{FromRow, SqliteConnection, SqlitePool};
use thiserror::Error;

use crate::{
    features::variants::{
        errors::ErrorOfVariant,
        fingerprint::VERSION_OF_CONFIGURATION_FINGERPRINT,
        inspection::{
            InspectionOfPrototype, ItemOfOption, KindOfOriginDefinition, OptionDefinitionOfOrigin,
            OptionOfPrototype, OptionSelection, OriginDefinitionOfPrototype, OriginOfVariant,
            SelectionModeOfOriginDefinition,
        },
        materialization::PartsOfAutomaticVariantMaterialization,
        model::{AnnotationsOfVariant, AttributesOfVariant, Variant},
    },
    shared::domain::{
        canonical_name::key_of_canonical_name,
        ids::{IdOfOption, IdOfOptionItem, IdOfOriginDefinition, IdOfPrototype, IdOfVariant},
    },
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChangeOfVariantActivation {
    pub id_of_variant: IdOfVariant,
    pub is_active: bool,
}

#[derive(Debug, Error)]
pub enum ErrorOfVariantPersistence {
    #[error("Variant persistence operation failed: {0}")]
    Storage(#[from] sqlx::Error),
    #[error("Variant JSON serialization failed: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("Stored variant data is invalid: {0}")]
    InvalidStoredData(String),
    #[error("The requested prototype was not found.")]
    PrototypeNotFound,
    #[error("The requested variant was not found.")]
    VariantNotFound,
    #[error("The selected Option–Item configuration is invalid: {0}")]
    InvalidOptionSelection(String),
    #[error("Ludii could not compile this variant configuration: {0}")]
    CompilationFailure(String),
    #[error("The variant belongs to a different prototype.")]
    InvalidRelationshipOfPrototype,
    #[error("A variant with this name already exists in the prototype.")]
    DuplicateNameOfVariant,
    #[error(
        "A variant with this configuration already exists with different Option–Item selections."
    )]
    FingerprintCollision,
    #[error("The same variant appears more than once in an activation update.")]
    DuplicateUpdateOfActivation,
    #[error("The variant has simulations that must be cancelled before deletion.")]
    SimulationsRequireCancellation,
    #[error("Stored variant data uses unsupported fingerprint version {0}.")]
    UnsupportedVersionOfFingerprint(i64),
    #[error("Variant annotations are invalid: {0}")]
    InvalidAnnotations(#[from] ErrorOfVariant),
}

#[derive(Debug, FromRow)]
struct RowOfVariant {
    id: String,
    id_of_prototype: String,
    name: Option<String>,
    key_of_name: Option<String>,
    notes: String,
    fingerprint: String,
    version_of_fingerprint: i64,
    is_active: Option<i64>,
}

#[derive(Debug, FromRow)]
struct RowOfOption {
    id: String,
    id_of_prototype: String,
    name: String,
    declaration_order: i64,
}

#[derive(Debug, FromRow)]
struct RowOfOptionItem {
    id: String,
    id_of_option: String,
    name: String,
    description: Option<String>,
    declaration_order: i64,
}

#[derive(Debug, FromRow)]
struct RowOfOriginDefinition {
    id: String,
    id_of_prototype: String,
    kind: String,
    display_name: String,
    declaration_order: i64,
}

#[derive(Debug, FromRow)]
struct RowOfOptionDefinitionOfOrigin {
    id_of_origin_definition: String,
    id_of_option: String,
    selection_mode: String,
    id_of_base_item: String,
}

#[derive(Debug, FromRow)]
struct RowOfAllowedItemOfOrigin {
    id_of_origin_definition: String,
    id_of_option: String,
    id_of_option_item: String,
}

#[derive(Debug, FromRow)]
struct RowOfOptionSelectionOfVariant {
    id_of_variant: String,
    id_of_option: String,
    id_of_option_item: String,
}

#[derive(Debug, FromRow)]
struct RowOfOriginOfVariant {
    id_of_variant: String,
    id_of_origin_definition: String,
    kind: String,
    display_name: String,
}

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

async fn insert_variant(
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

/// Reconstructs the immutable inspection from normalized database rows.
pub async fn get_inspection_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<InspectionOfPrototype, ErrorOfVariantPersistence> {
    let mut transaction = database.begin().await?;
    let inspection =
        get_inspection_of_prototype_from_connection(&mut transaction, id_of_prototype).await?;
    transaction.commit().await?;
    Ok(inspection)
}

async fn get_inspection_of_prototype_from_connection(
    connection: &mut SqliteConnection,
    id_of_prototype: IdOfPrototype,
) -> Result<InspectionOfPrototype, ErrorOfVariantPersistence> {
    let prototype_id = id_of_prototype.to_string();
    let prototype_exists =
        sqlx::query_scalar::<_, i64>("SELECT EXISTS(SELECT 1 FROM prototypes WHERE id = ?)")
            .bind(&prototype_id)
            .fetch_one(&mut *connection)
            .await?;
    if prototype_exists == 0 {
        return Err(ErrorOfVariantPersistence::PrototypeNotFound);
    }

    let option_rows = sqlx::query_as::<_, RowOfOption>(
        "SELECT id, id_of_prototype, name, declaration_order FROM options_of_prototype WHERE id_of_prototype = ? ORDER BY declaration_order, id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let item_rows = sqlx::query_as::<_, RowOfOptionItem>(
        "SELECT id, id_of_option, name, description, declaration_order FROM items_of_option WHERE id_of_prototype = ? ORDER BY id_of_option, declaration_order, id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let mut items_by_option = HashMap::<String, Vec<ItemOfOption>>::new();
    for row in item_rows {
        items_by_option
            .entry(row.id_of_option)
            .or_default()
            .push(ItemOfOption {
                id: parse_id::<IdOfOptionItem>(&row.id, "Option Item")?,
                name: row.name,
                description: row.description,
                declaration_order: parse_u32(row.declaration_order, "Item declaration order")?,
            });
    }

    let mut options = Vec::with_capacity(option_rows.len());
    for row in option_rows {
        let id = parse_id::<IdOfOption>(&row.id, "Option")?;
        options.push(OptionOfPrototype {
            id,
            id_of_prototype: parse_id::<IdOfPrototype>(&row.id_of_prototype, "Prototype")?,
            name: row.name,
            declaration_order: parse_u32(row.declaration_order, "Option declaration order")?,
            items: items_by_option.remove(&row.id).unwrap_or_default(),
        });
    }
    if !items_by_option.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an Item refers to an unknown Option".to_owned(),
        ));
    }

    let origin_rows = sqlx::query_as::<_, RowOfOriginDefinition>(
        "SELECT id, id_of_prototype, kind, display_name, declaration_order FROM origin_definitions_of_prototype WHERE id_of_prototype = ? ORDER BY declaration_order, id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let allowed_rows = sqlx::query_as::<_, RowOfAllowedItemOfOrigin>(
        "SELECT allowed.id_of_origin_definition, allowed.id_of_option, allowed.id_of_option_item FROM items_allowed_by_origin_option AS allowed INNER JOIN origin_definitions_of_prototype AS origin ON origin.id = allowed.id_of_origin_definition INNER JOIN options_of_prototype AS option ON option.id = allowed.id_of_option INNER JOIN items_of_option AS item ON item.id = allowed.id_of_option_item WHERE allowed.id_of_prototype = ? ORDER BY origin.declaration_order, option.declaration_order, item.declaration_order, item.id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let mut allowed_by_origin_option = HashMap::<(String, String), Vec<IdOfOptionItem>>::new();
    for row in allowed_rows {
        allowed_by_origin_option
            .entry((row.id_of_origin_definition, row.id_of_option))
            .or_default()
            .push(parse_id::<IdOfOptionItem>(
                &row.id_of_option_item,
                "allowed Option Item",
            )?);
    }

    let definition_rows = sqlx::query_as::<_, RowOfOptionDefinitionOfOrigin>(
        "SELECT definition.id_of_origin_definition, definition.id_of_option, definition.selection_mode, definition.id_of_base_item FROM options_of_origin_definition AS definition INNER JOIN origin_definitions_of_prototype AS origin ON origin.id = definition.id_of_origin_definition INNER JOIN options_of_prototype AS option ON option.id = definition.id_of_option WHERE definition.id_of_prototype = ? ORDER BY origin.declaration_order, option.declaration_order, option.id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let mut options_by_origin = HashMap::<String, Vec<OptionDefinitionOfOrigin>>::new();
    for row in definition_rows {
        let key = (
            row.id_of_origin_definition.clone(),
            row.id_of_option.clone(),
        );
        let ids_of_allowed_items = allowed_by_origin_option.remove(&key).unwrap_or_default();
        let id_of_base_item = parse_id::<IdOfOptionItem>(&row.id_of_base_item, "base Item")?;
        if !ids_of_allowed_items.contains(&id_of_base_item) {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "an Origin base Item is not among its allowed Items".to_owned(),
            ));
        }
        options_by_origin
            .entry(row.id_of_origin_definition)
            .or_default()
            .push(OptionDefinitionOfOrigin {
                id_of_option: parse_id::<IdOfOption>(&row.id_of_option, "Origin Option")?,
                selection_mode: parse_selection_mode(&row.selection_mode)?,
                id_of_base_item,
                ids_of_allowed_items,
            });
    }
    if !allowed_by_origin_option.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an allowed Item has no Origin Option definition".to_owned(),
        ));
    }

    let mut origin_definitions = Vec::with_capacity(origin_rows.len());
    for row in origin_rows {
        origin_definitions.push(OriginDefinitionOfPrototype {
            id: parse_id::<IdOfOriginDefinition>(&row.id, "Origin definition")?,
            id_of_prototype: parse_id::<IdOfPrototype>(&row.id_of_prototype, "Prototype")?,
            kind: parse_origin_kind(&row.kind)?,
            display_name: row.display_name,
            declaration_order: parse_u32(row.declaration_order, "Origin declaration order")?,
            options: options_by_origin.remove(&row.id).unwrap_or_default(),
        });
    }
    if !options_by_origin.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an Origin Option definition refers to an unknown Origin".to_owned(),
        ));
    }

    let inspection = InspectionOfPrototype {
        options,
        origin_definitions,
    };
    validate_inspection_relationships(id_of_prototype, &inspection)?;
    Ok(inspection)
}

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

    // The command first cancels every simulation and waits for worker-control
    // release. Recheck under the write lock so a concurrently created simulation
    // cannot leave an active worker or a restrictive foreign key behind.
    let has_non_terminal_simulations = sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS( \
            SELECT 1 FROM simulations \
            WHERE id_of_variant = ? \
              AND status NOT IN ('completed', 'stopped', 'cancelled', 'failed') \
        )",
    )
    .bind(id_of_variant.to_string())
    .fetch_one(&mut *transaction)
    .await?;
    if has_non_terminal_simulations != 0 {
        return Err(ErrorOfVariantPersistence::SimulationsRequireCancellation);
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

fn variant_from_row(
    row: RowOfVariant,
    option_selections: Vec<OptionSelection>,
    origins: Vec<OriginOfVariant>,
    inspection: &InspectionOfPrototype,
) -> Result<Variant, ErrorOfVariantPersistence> {
    if row.version_of_fingerprint != VERSION_OF_CONFIGURATION_FINGERPRINT {
        return Err(ErrorOfVariantPersistence::UnsupportedVersionOfFingerprint(
            row.version_of_fingerprint,
        ));
    }
    inspection
        .validate_selection(&option_selections)
        .map_err(|error| ErrorOfVariantPersistence::InvalidStoredData(error.to_string()))?;
    let id_of_variant = parse_id::<IdOfVariant>(&row.id, "Variant")?;
    let id_of_prototype = parse_id::<IdOfPrototype>(&row.id_of_prototype, "Prototype")?;
    let is_active = match row.is_active {
        Some(0) => false,
        Some(1) => true,
        None => {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "Variant activation row is missing".to_owned(),
            ));
        }
        Some(value) => {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(format!(
                "Variant activation value must be 0 or 1, received {value}"
            )));
        }
    };

    let variant = Variant::reconstitute(
        id_of_variant,
        AttributesOfVariant {
            id_of_prototype,
            name: row.name.clone(),
            notes: row.notes,
            option_selections,
            origins: origins.clone(),
            is_active,
        },
    )
    .map_err(|error| ErrorOfVariantPersistence::InvalidStoredData(error.to_string()))?;

    if variant.name().map(|name| name.as_ref()) != row.name.as_deref()
        || row.name.as_deref().map(key_of_canonical_name) != row.key_of_name
        || variant.fingerprint().as_ref() != row.fingerprint
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored Variant annotations or fingerprint are inconsistent".to_owned(),
        ));
    }
    let expected_origins = inspection.all_matching_origins(variant.option_selections());
    if expected_origins != origins {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored Variant attribution is not the complete set of matching Origin definitions"
                .to_owned(),
        ));
    }
    Ok(variant)
}

fn validate_inspection_relationships(
    id_of_prototype: IdOfPrototype,
    inspection: &InspectionOfPrototype,
) -> Result<(), ErrorOfVariantPersistence> {
    if inspection
        .options
        .iter()
        .any(|option| option.id_of_prototype != id_of_prototype)
        || inspection
            .origin_definitions
            .iter()
            .any(|origin| origin.id_of_prototype != id_of_prototype)
    {
        return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
    }
    if inspection
        .origin_definitions
        .iter()
        .filter(|origin| origin.kind == KindOfOriginDefinition::DefaultGame)
        .count()
        != 1
        || inspection.origin_definitions.iter().any(|origin| {
            origin.options.len() != inspection.options.len()
                || inspection.options.iter().any(|option| {
                    origin
                        .options
                        .iter()
                        .filter(|definition| definition.id_of_option == option.id)
                        .count()
                        != 1
                })
                || origin.options.iter().any(|definition| {
                    let option = inspection
                        .options
                        .iter()
                        .find(|option| option.id == definition.id_of_option);
                    option.is_none_or(|option| {
                        !option
                            .items
                            .iter()
                            .any(|item| item.id == definition.id_of_base_item)
                            || definition
                                .ids_of_allowed_items
                                .iter()
                                .any(|id| !option.items.iter().any(|item| item.id == *id))
                            || !definition
                                .ids_of_allowed_items
                                .contains(&definition.id_of_base_item)
                            || definition
                                .ids_of_allowed_items
                                .iter()
                                .collect::<HashSet<_>>()
                                .len()
                                != definition.ids_of_allowed_items.len()
                            || (origin.kind == KindOfOriginDefinition::DefaultGame
                                && definition.selection_mode
                                    != SelectionModeOfOriginDefinition::Fixed)
                            || match definition.selection_mode {
                                SelectionModeOfOriginDefinition::Fixed => {
                                    definition.ids_of_allowed_items.as_slice()
                                        != [definition.id_of_base_item]
                                }
                                SelectionModeOfOriginDefinition::Variation => false,
                            }
                    })
                })
        })
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "the inspection must contain one Default game Origin and exactly one valid definition for every Option".to_owned(),
        ));
    }
    Ok(())
}

fn kind_for_database(kind: KindOfOriginDefinition) -> &'static str {
    match kind {
        KindOfOriginDefinition::DefaultGame => "defaultGame",
        KindOfOriginDefinition::Ruleset => "ruleset",
    }
}

fn parse_u32(value: i64, field: &str) -> Result<u32, ErrorOfVariantPersistence> {
    u32::try_from(value).map_err(|_| {
        ErrorOfVariantPersistence::InvalidStoredData(format!(
            "{field} must be a nonnegative 32-bit integer"
        ))
    })
}

fn parse_selection_mode(
    value: &str,
) -> Result<SelectionModeOfOriginDefinition, ErrorOfVariantPersistence> {
    match value {
        "fixed" => Ok(SelectionModeOfOriginDefinition::Fixed),
        "variation" => Ok(SelectionModeOfOriginDefinition::Variation),
        other => Err(ErrorOfVariantPersistence::InvalidStoredData(format!(
            "unknown Origin selection mode '{other}'"
        ))),
    }
}

fn parse_origin_kind(value: &str) -> Result<KindOfOriginDefinition, ErrorOfVariantPersistence> {
    match value {
        "defaultGame" => Ok(KindOfOriginDefinition::DefaultGame),
        "ruleset" => Ok(KindOfOriginDefinition::Ruleset),
        other => Err(ErrorOfVariantPersistence::InvalidStoredData(format!(
            "unknown Origin kind '{other}'"
        ))),
    }
}

fn selection_mode_for_database(mode: SelectionModeOfOriginDefinition) -> &'static str {
    match mode {
        SelectionModeOfOriginDefinition::Fixed => "fixed",
        SelectionModeOfOriginDefinition::Variation => "variation",
    }
}

fn parse_id<T>(value: &str, field: &str) -> Result<T, ErrorOfVariantPersistence>
where
    T: std::str::FromStr,
    T::Err: std::fmt::Display,
{
    value.parse::<T>().map_err(|error| {
        ErrorOfVariantPersistence::InvalidStoredData(format!("invalid {field} identifier: {error}"))
    })
}

fn map_write_error(error: sqlx::Error) -> ErrorOfVariantPersistence {
    if let Some(database_error) = error.as_database_error() {
        if database_error.is_unique_violation() {
            return ErrorOfVariantPersistence::DuplicateNameOfVariant;
        }
        if database_error.is_foreign_key_violation() {
            return ErrorOfVariantPersistence::InvalidRelationshipOfPrototype;
        }
    }
    ErrorOfVariantPersistence::Storage(error)
}

#[cfg(test)]
mod tests;
