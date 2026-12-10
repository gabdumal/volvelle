use std::collections::{HashMap, HashSet};

use sqlx::{FromRow, SqliteConnection, SqlitePool};
use thiserror::Error;

use crate::{
    features::variants::{
        errors::ErrorOfVariant,
        fingerprint::VERSION_OF_CONFIGURATION_FINGERPRINT,
        inspection::{
            ArgumentOfOptionItem, CategoryOfOriginDefinition, InspectionOfPrototype,
            KindOfOriginDefinition, OptionCategoryOfPrototype, OptionItemOfCategory,
            OptionSelection, OriginDefinitionOfPrototype, OriginOfVariant,
            SelectionModeOfOriginDefinition,
        },
        materialization::PartsOfAutomaticVariantMaterialization,
        model::{AnnotationsOfVariant, AttributesOfVariant, Variant},
    },
    shared::domain::{
        canonical_name::key_of_canonical_name,
        ids::{
            IdOfOptionCategory, IdOfOptionItem, IdOfOriginDefinition, IdOfPrototype, IdOfVariant,
        },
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
    #[error("The selected option configuration is invalid: {0}")]
    InvalidOptionSelection(String),
    #[error("Ludii could not compile this variant configuration: {0}")]
    CompilationFailure(String),
    #[error("The variant belongs to a different prototype.")]
    InvalidRelationshipOfPrototype,
    #[error("A variant with this name already exists in the prototype.")]
    DuplicateNameOfVariant,
    #[error("A variant with this configuration already exists with different option selections.")]
    FingerprintCollision,
    #[error("The same variant appears more than once in an activation update.")]
    DuplicateUpdateOfActivation,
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
struct RowOfOptionCategory {
    id: String,
    id_of_prototype: String,
    tag: String,
    heading: String,
    declaration_order: i64,
    json_of_argument_tags: String,
}

#[derive(Debug, FromRow)]
struct RowOfOptionItem {
    id: String,
    id_of_option_category: String,
    selection: String,
    json_of_headings_of_menu: String,
    description: Option<String>,
    priority: i64,
    declaration_order: i64,
    json_of_arguments: String,
}

#[derive(Debug, FromRow)]
struct RowOfOriginDefinition {
    id: String,
    id_of_prototype: String,
    kind: String,
    display_name: String,
    declaration_order: i64,
    priority: i64,
}

#[derive(Debug, FromRow)]
struct RowOfCategoryOfOriginDefinition {
    id_of_origin_definition: String,
    id_of_option_category: String,
    selection_mode: String,
    id_of_base_option_item: String,
}

#[derive(Debug, FromRow)]
struct RowOfItemOfOriginDefinition {
    id_of_origin_definition: String,
    id_of_option_category: String,
    id_of_option_item: String,
}

#[derive(Debug, FromRow)]
struct RowOfOptionSelectionOfVariant {
    id_of_variant: String,
    id_of_option_category: String,
    id_of_option_item: String,
}

#[derive(Debug, FromRow)]
struct RowOfOriginOfVariant {
    id_of_variant: String,
    id_of_origin_definition: String,
    kind: String,
    display_name: String,
}

/// Persists the normalized Ludii inspection relationships and successfully compiled
/// automatic base variants in the prototype transaction.
pub async fn insert_automatic_materialization(
    connection: &mut SqliteConnection,
    materialization: &PartsOfAutomaticVariantMaterialization,
) -> Result<(), ErrorOfVariantPersistence> {
    validate_generated_materialization(materialization)?;
    insert_option_and_origin_definitions(connection, materialization).await?;

    for variant in &materialization.variants {
        insert_variant(connection, variant).await?;
    }

    Ok(())
}

async fn insert_option_and_origin_definitions(
    connection: &mut SqliteConnection,
    materialization: &PartsOfAutomaticVariantMaterialization,
) -> Result<(), ErrorOfVariantPersistence> {
    for category in &materialization.inspection.categories_of_options {
        if category.id_of_prototype != materialization.id_of_prototype {
            return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
        }
        sqlx::query(
            "INSERT INTO option_categories_of_prototype \
             (id, id_of_prototype, tag, heading, declaration_order, json_of_argument_tags) \
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(category.id.to_string())
        .bind(category.id_of_prototype.to_string())
        .bind(&category.tag)
        .bind(&category.heading)
        .bind(i64::from(category.declaration_order))
        .bind(serde_json::to_string(&category.tags_of_arguments)?)
        .execute(&mut *connection)
        .await?;

        for item in &category.items {
            sqlx::query(
                "INSERT INTO option_items_of_category \
                 (id, id_of_option_category, id_of_prototype, selection, json_of_headings_of_menu, description, priority, declaration_order, json_of_arguments) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(item.id.to_string())
            .bind(category.id.to_string())
            .bind(category.id_of_prototype.to_string())
            .bind(&item.selection)
            .bind(serde_json::to_string(&item.headings_of_menu)?)
            .bind(item.description.as_deref())
            .bind(i64::from(item.priority))
            .bind(i64::from(item.declaration_order))
            .bind(serde_json::to_string(&item.arguments)?)
            .execute(&mut *connection)
            .await?;
        }
    }

    for origin in &materialization.inspection.origin_definitions {
        if origin.id_of_prototype != materialization.id_of_prototype {
            return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
        }
        sqlx::query(
            "INSERT INTO origin_definitions_of_prototype \
             (id, id_of_prototype, kind, display_name, declaration_order, priority) \
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(origin.id.to_string())
        .bind(origin.id_of_prototype.to_string())
        .bind(kind_for_database(origin.kind))
        .bind(&origin.display_name)
        .bind(i64::from(origin.declaration_order))
        .bind(i64::from(origin.priority))
        .execute(&mut *connection)
        .await?;

        for category in &origin.categories {
            sqlx::query(
                "INSERT INTO categories_of_origin_definition \
                 (id_of_origin_definition, id_of_option_category, id_of_prototype, selection_mode, id_of_base_option_item) \
                 VALUES (?, ?, ?, ?, ?)",
            )
            .bind(origin.id.to_string())
            .bind(category.id_of_option_category.to_string())
            .bind(origin.id_of_prototype.to_string())
            .bind(selection_mode_for_database(category.selection_mode))
            .bind(category.id_of_base_option_item.to_string())
            .execute(&mut *connection)
            .await?;

            for id_of_item in &category.ids_of_allowed_option_items {
                sqlx::query(
                    "INSERT INTO items_of_origin_definition \
                     (id_of_origin_definition, id_of_option_category, id_of_option_item, id_of_prototype) \
                     VALUES (?, ?, ?, ?)",
                )
                .bind(origin.id.to_string())
                .bind(category.id_of_option_category.to_string())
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
        .categories_of_options
        .iter()
        .any(|category| category.id_of_prototype != materialization.id_of_prototype)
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

    let mut identifiers = HashSet::new();
    let mut fingerprints = HashSet::new();
    for variant in &materialization.variants {
        if variant.option_selections().len()
            != materialization.inspection.categories_of_options.len()
        {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "an automatically generated variant does not select every option category"
                    .to_owned(),
            ));
        }
        if !identifiers.insert(*variant.id())
            || !fingerprints.insert(variant.fingerprint().to_string())
        {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "automatically generated variant identifiers and configurations must be unique"
                    .to_owned(),
            ));
        }
        let expected_origins = materialization
            .inspection
            .all_matching_origins(variant.option_selections());
        if expected_origins != variant.origins() {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "a variant does not contain the complete set of matching origin definitions"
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
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(variant.id().to_string())
    .bind(variant.id_of_prototype().to_string())
    .bind(variant.name().map(|name| name.as_ref().to_owned()))
    .bind(
        variant
            .name()
            .map(|name| key_of_canonical_name(name.as_ref())),
    )
    .bind(variant.notes().as_ref())
    .bind(variant.fingerprint().as_ref())
    .bind(VERSION_OF_CONFIGURATION_FINGERPRINT)
    .execute(&mut *connection)
    .await
    .map_err(map_write_error)?;

    for selection in variant.option_selections() {
        sqlx::query(
            "INSERT INTO option_selections_of_variant \
             (id_of_variant, id_of_option_category, id_of_option_item, id_of_prototype) \
             VALUES (?, ?, ?, ?)",
        )
        .bind(variant.id().to_string())
        .bind(selection.id_of_option_category.to_string())
        .bind(selection.id_of_option_item.to_string())
        .bind(variant.id_of_prototype().to_string())
        .execute(&mut *connection)
        .await?;
    }

    insert_origin_attributions(
        connection,
        variant.id_of_prototype(),
        *variant.id(),
        variant.origins(),
    )
    .await?;

    sqlx::query("INSERT INTO activation_of_variant (id_of_variant, is_active) VALUES (?, ?)")
        .bind(variant.id().to_string())
        .bind(if variant.is_active() { 1_i64 } else { 0_i64 })
        .execute(&mut *connection)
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
        sqlx::query(
            "INSERT INTO origins_of_variant (id_of_variant, id_of_origin_definition, id_of_prototype) VALUES (?, ?, ?)",
        )
        .bind(id_of_variant.to_string())
        .bind(origin.id_of_origin_definition.to_string())
        .bind(id_of_prototype.to_string())
        .execute(&mut *connection)
        .await?;
    }
    Ok(())
}

/// Reuses an existing exact selection when present, otherwise inserts the compiled
/// Variant. In either case it reconciles attributions against every immutable
/// Origin definition that matches the complete selection.
pub async fn insert_or_reuse_variant(
    database: &SqlitePool,
    variant: &Variant,
    inspection: &InspectionOfPrototype,
) -> Result<(IdOfVariant, bool), ErrorOfVariantPersistence> {
    let matching_origins = inspection.all_matching_origins(variant.option_selections());
    if matching_origins != variant.origins() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "Variant creation must supply all matching origin definitions".to_owned(),
        ));
    }

    // Acquire SQLite's write reservation before checking the fingerprint. Two
    // concurrent creates for the same configuration then serialize here: the
    // second transaction sees and reuses the first committed variant.
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let existing = sqlx::query_scalar::<_, String>(
        "SELECT id FROM variants_of_prototype WHERE id_of_prototype = ? AND fingerprint = ?",
    )
    .bind(variant.id_of_prototype().to_string())
    .bind(variant.fingerprint().as_ref())
    .fetch_optional(&mut *transaction)
    .await?;

    if let Some(id) = existing {
        let id_of_existing_variant = id.parse::<IdOfVariant>().map_err(|error| {
            ErrorOfVariantPersistence::InvalidStoredData(format!(
                "invalid variant identifier: {error}"
            ))
        })?;
        let stored_selections = sqlx::query_as::<_, (String, String)>(
            "SELECT s.id_of_option_category, s.id_of_option_item \
             FROM option_selections_of_variant s \
             INNER JOIN option_categories_of_prototype c ON c.id = s.id_of_option_category \
             WHERE s.id_of_variant = ? ORDER BY c.declaration_order, c.id",
        )
        .bind(&id)
        .fetch_all(&mut *transaction)
        .await?
        .into_iter()
        .map(|(category, item)| {
            Ok(OptionSelection {
                id_of_option_category: parse_id::<IdOfOptionCategory>(
                    &category,
                    "option category",
                )?,
                id_of_option_item: parse_id::<IdOfOptionItem>(&item, "option item")?,
            })
        })
        .collect::<Result<Vec<_>, ErrorOfVariantPersistence>>()?;
        let stored_options = inspection
            .settings_of_selection(&stored_selections)
            .map_err(|error| ErrorOfVariantPersistence::InvalidStoredData(error.to_string()))?;
        if canonicalize_selections(stored_selections)
            != canonicalize_selections(variant.option_selections().to_vec())
            || stored_options != variant.options_in_effect()
        {
            return Err(ErrorOfVariantPersistence::FingerprintCollision);
        }

        sqlx::query("DELETE FROM origins_of_variant WHERE id_of_variant = ?")
            .bind(&id)
            .execute(&mut *transaction)
            .await?;
        insert_origin_attributions(
            &mut transaction,
            variant.id_of_prototype(),
            id_of_existing_variant,
            &matching_origins,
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
            selection.id_of_option_category.to_string(),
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
        "UPDATE variants_of_prototype SET name = ?, key_of_name = ?, notes = ? \
         WHERE id = ? AND id_of_prototype = ? \
         AND (? IS NULL OR NOT EXISTS (\
             SELECT 1 FROM variants_of_prototype AS sibling \
             WHERE sibling.id_of_prototype = ? AND sibling.key_of_name = ? AND sibling.id <> ?\
         ))",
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
        let exists = sqlx::query_scalar::<_, i64>(
            "SELECT EXISTS(SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?)",
        )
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
            "UPDATE activation_of_variant SET is_active = ? \
             WHERE id_of_variant = ? AND EXISTS (\
                SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?\
             )",
        )
        .bind(if update.is_active { 1_i64 } else { 0_i64 })
        .bind(update.id_of_variant.to_string())
        .bind(update.id_of_variant.to_string())
        .bind(id_of_prototype.to_string())
        .execute(&mut *transaction)
        .await?;
        if result.rows_affected() == 0 {
            let exists = sqlx::query_scalar::<_, i64>(
                "SELECT EXISTS(SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?)",
            )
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

/// Reconstructs the immutable inspection from normalized rows for variant forms and validation.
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
    let id_of_prototype_as_string = id_of_prototype.to_string();
    let prototype_exists =
        sqlx::query_scalar::<_, i64>("SELECT EXISTS(SELECT 1 FROM prototypes WHERE id = ?)")
            .bind(&id_of_prototype_as_string)
            .fetch_one(&mut *connection)
            .await?;
    if prototype_exists == 0 {
        return Err(ErrorOfVariantPersistence::PrototypeNotFound);
    }

    let category_rows = sqlx::query_as::<_, RowOfOptionCategory>(
        "SELECT id, id_of_prototype, tag, heading, declaration_order, json_of_argument_tags \
         FROM option_categories_of_prototype WHERE id_of_prototype = ? \
         ORDER BY declaration_order, id",
    )
    .bind(&id_of_prototype_as_string)
    .fetch_all(&mut *connection)
    .await?;

    let item_rows = sqlx::query_as::<_, RowOfOptionItem>(
        "SELECT id, id_of_option_category, selection, json_of_headings_of_menu, \
         description, priority, declaration_order, json_of_arguments \
         FROM option_items_of_category WHERE id_of_prototype = ? \
         ORDER BY id_of_option_category, declaration_order, id",
    )
    .bind(&id_of_prototype_as_string)
    .fetch_all(&mut *connection)
    .await?;
    let mut items_by_category = HashMap::<String, Vec<OptionItemOfCategory>>::new();
    for row in item_rows {
        items_by_category
            .entry(row.id_of_option_category)
            .or_default()
            .push(OptionItemOfCategory {
                id: parse_id::<IdOfOptionItem>(&row.id, "option item")?,
                headings_of_menu: serde_json::from_str(&row.json_of_headings_of_menu)?,
                selection: row.selection,
                description: row.description,
                priority: parse_i32(row.priority, "option item priority")?,
                declaration_order: parse_u32(
                    row.declaration_order,
                    "option item declaration order",
                )?,
                arguments: serde_json::from_str::<Vec<ArgumentOfOptionItem>>(
                    &row.json_of_arguments,
                )?,
            });
    }

    let mut categories_of_options = Vec::with_capacity(category_rows.len());
    for row in category_rows {
        let id = parse_id::<IdOfOptionCategory>(&row.id, "option category")?;
        categories_of_options.push(OptionCategoryOfPrototype {
            id,
            id_of_prototype: parse_id::<IdOfPrototype>(&row.id_of_prototype, "prototype")?,
            tag: row.tag,
            heading: row.heading,
            tags_of_arguments: serde_json::from_str(&row.json_of_argument_tags)?,
            declaration_order: parse_u32(
                row.declaration_order,
                "option category declaration order",
            )?,
            items: items_by_category.remove(&row.id).unwrap_or_default(),
        });
    }
    if !items_by_category.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an option item refers to an unknown option category".to_owned(),
        ));
    }

    let origin_rows = sqlx::query_as::<_, RowOfOriginDefinition>(
        "SELECT id, id_of_prototype, kind, display_name, declaration_order, priority \
         FROM origin_definitions_of_prototype WHERE id_of_prototype = ? \
         ORDER BY declaration_order, id",
    )
    .bind(&id_of_prototype_as_string)
    .fetch_all(&mut *connection)
    .await?;

    let allowed_item_rows = sqlx::query_as::<_, RowOfItemOfOriginDefinition>(
        "SELECT i.id_of_origin_definition, i.id_of_option_category, i.id_of_option_item \
         FROM items_of_origin_definition i \
         INNER JOIN origin_definitions_of_prototype o ON o.id = i.id_of_origin_definition \
         INNER JOIN option_categories_of_prototype c ON c.id = i.id_of_option_category \
         INNER JOIN option_items_of_category oi ON oi.id = i.id_of_option_item \
         WHERE i.id_of_prototype = ? \
         ORDER BY o.declaration_order, c.declaration_order, oi.declaration_order, oi.id",
    )
    .bind(&id_of_prototype_as_string)
    .fetch_all(&mut *connection)
    .await?;
    let mut allowed_items = HashMap::<(String, String), Vec<IdOfOptionItem>>::new();
    for row in allowed_item_rows {
        allowed_items
            .entry((row.id_of_origin_definition, row.id_of_option_category))
            .or_default()
            .push(parse_id::<IdOfOptionItem>(
                &row.id_of_option_item,
                "origin definition option item",
            )?);
    }

    let origin_category_rows = sqlx::query_as::<_, RowOfCategoryOfOriginDefinition>(
        "SELECT c.id_of_origin_definition, c.id_of_option_category, c.selection_mode, \
         c.id_of_base_option_item FROM categories_of_origin_definition c \
         INNER JOIN origin_definitions_of_prototype o ON o.id = c.id_of_origin_definition \
         INNER JOIN option_categories_of_prototype category ON category.id = c.id_of_option_category \
         WHERE c.id_of_prototype = ? \
         ORDER BY o.declaration_order, category.declaration_order, category.id",
    )
    .bind(&id_of_prototype_as_string)
    .fetch_all(&mut *connection)
    .await?;
    let mut categories_by_origin = HashMap::<String, Vec<CategoryOfOriginDefinition>>::new();
    for row in origin_category_rows {
        let key = (
            row.id_of_origin_definition.clone(),
            row.id_of_option_category.clone(),
        );
        let ids_of_allowed_option_items = allowed_items.remove(&key).unwrap_or_default();
        let id_of_base_option_item =
            parse_id::<IdOfOptionItem>(&row.id_of_base_option_item, "base option item")?;
        if !ids_of_allowed_option_items.contains(&id_of_base_option_item) {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "an origin definition base selection is not among its allowed option items"
                    .to_owned(),
            ));
        }
        categories_by_origin
            .entry(row.id_of_origin_definition)
            .or_default()
            .push(CategoryOfOriginDefinition {
                id_of_option_category: parse_id::<IdOfOptionCategory>(
                    &row.id_of_option_category,
                    "origin definition option category",
                )?,
                selection_mode: parse_selection_mode(&row.selection_mode)?,
                id_of_base_option_item,
                ids_of_allowed_option_items,
            });
    }
    if !allowed_items.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an allowed origin selection has no origin category".to_owned(),
        ));
    }

    let mut origin_definitions = Vec::with_capacity(origin_rows.len());
    for row in origin_rows {
        origin_definitions.push(OriginDefinitionOfPrototype {
            id: parse_id::<IdOfOriginDefinition>(&row.id, "origin definition")?,
            id_of_prototype: parse_id::<IdOfPrototype>(&row.id_of_prototype, "prototype")?,
            kind: parse_origin_kind(&row.kind)?,
            display_name: row.display_name,
            declaration_order: parse_u32(row.declaration_order, "origin declaration order")?,
            priority: parse_i32(row.priority, "origin priority")?,
            categories: categories_by_origin.remove(&row.id).unwrap_or_default(),
        });
    }
    if !categories_by_origin.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an origin category refers to an unknown origin definition".to_owned(),
        ));
    }

    let inspection = InspectionOfPrototype {
        categories_of_options,
        origin_definitions,
    };
    validate_inspection_relationships(id_of_prototype, &inspection)?;
    Ok(inspection)
}

/// Loads the variant list. Inspection is used internally to validate persisted selections,
/// but it is not part of the returned operation result.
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

async fn load_variants(
    connection: &mut SqliteConnection,
    id_of_prototype: IdOfPrototype,
    inspection: &InspectionOfPrototype,
) -> Result<Vec<Variant>, ErrorOfVariantPersistence> {
    let rows = sqlx::query_as::<_, RowOfVariant>(
        "SELECT v.id, v.id_of_prototype, v.name, v.key_of_name, v.notes, v.fingerprint, \
         v.version_of_fingerprint, a.is_active \
         FROM variants_of_prototype v LEFT JOIN activation_of_variant a ON a.id_of_variant = v.id \
         WHERE v.id_of_prototype = ? ORDER BY v.key_of_name IS NULL, v.key_of_name, v.id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(&mut *connection)
    .await?;

    let selection_rows = sqlx::query_as::<_, RowOfOptionSelectionOfVariant>(
        "SELECT s.id_of_variant, s.id_of_option_category, s.id_of_option_item \
         FROM option_selections_of_variant s INNER JOIN variants_of_prototype v ON v.id = s.id_of_variant \
         INNER JOIN option_categories_of_prototype c ON c.id = s.id_of_option_category \
         WHERE v.id_of_prototype = ? ORDER BY s.id_of_variant, c.declaration_order, c.id",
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
                id_of_option_category: parse_id::<IdOfOptionCategory>(
                    &row.id_of_option_category,
                    "option category",
                )?,
                id_of_option_item: parse_id::<IdOfOptionItem>(
                    &row.id_of_option_item,
                    "option item",
                )?,
            });
    }

    let origin_rows = sqlx::query_as::<_, RowOfOriginOfVariant>(
        "SELECT a.id_of_variant, d.id AS id_of_origin_definition, d.kind, d.display_name \
         FROM origins_of_variant a INNER JOIN origin_definitions_of_prototype d \
           ON d.id = a.id_of_origin_definition AND d.id_of_prototype = a.id_of_prototype \
         INNER JOIN variants_of_prototype v ON v.id = a.id_of_variant \
         WHERE v.id_of_prototype = ? ORDER BY a.id_of_variant, d.declaration_order, d.id",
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
            let option_selections = selections_by_variant.remove(&id).unwrap_or_default();
            let origins = origins_by_variant.remove(&id).unwrap_or_default();
            variant_from_row(row, option_selections, origins, inspection)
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
    let id_of_variant = parse_id::<IdOfVariant>(&row.id, "variant")?;
    let id_of_prototype = parse_id::<IdOfPrototype>(&row.id_of_prototype, "prototype")?;
    let options_in_effect = inspection
        .settings_of_selection(&option_selections)
        .map_err(|error| ErrorOfVariantPersistence::InvalidStoredData(error.to_string()))?;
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
            options_in_effect,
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
            "stored variant annotations or fingerprint are inconsistent".to_owned(),
        ));
    }
    if canonicalize_selections(
        inspection
            .selections_for_settings(variant.options_in_effect())
            .map_err(|error| ErrorOfVariantPersistence::InvalidStoredData(error.to_string()))?,
    ) != canonicalize_selections(variant.option_selections().to_vec())
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored option item selections do not match the compiled options in effect".to_owned(),
        ));
    }
    let expected_origins = inspection.all_matching_origins(variant.option_selections());
    if expected_origins != origins {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored variant attribution is not the complete set of matching origin definitions"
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
        .categories_of_options
        .iter()
        .any(|category| category.id_of_prototype != id_of_prototype)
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
            origin.categories.len() != inspection.categories_of_options.len()
                || inspection.categories_of_options.iter().any(|category| {
                    origin
                        .categories
                        .iter()
                        .filter(|item| item.id_of_option_category == category.id)
                        .count()
                        != 1
                })
        })
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "the prototype inspection must contain one Default game origin and exactly one selection definition per option category"
                .to_owned(),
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

fn parse_i32(value: i64, field: &str) -> Result<i32, ErrorOfVariantPersistence> {
    i32::try_from(value).map_err(|_| {
        ErrorOfVariantPersistence::InvalidStoredData(format!(
            "{field} is outside the supported 32-bit range"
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
            "unknown origin selection mode '{other}'"
        ))),
    }
}

fn parse_origin_kind(value: &str) -> Result<KindOfOriginDefinition, ErrorOfVariantPersistence> {
    match value {
        "defaultGame" => Ok(KindOfOriginDefinition::DefaultGame),
        "ruleset" => Ok(KindOfOriginDefinition::Ruleset),
        other => Err(ErrorOfVariantPersistence::InvalidStoredData(format!(
            "unknown origin definition kind '{other}'"
        ))),
    }
}

fn selection_mode_for_database(mode: SelectionModeOfOriginDefinition) -> &'static str {
    match mode {
        crate::features::variants::inspection::SelectionModeOfOriginDefinition::Fixed => "fixed",
        crate::features::variants::inspection::SelectionModeOfOriginDefinition::Variation => {
            "variation"
        }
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
