use std::collections::{HashMap, HashSet};

use sqlx::{FromRow, SqliteConnection, SqlitePool};
use thiserror::Error;

use crate::{
    features::variants::{
        errors::ErrorOfVariant,
        fingerprint::VERSION_OF_CONFIGURATION_FINGERPRINT,
        inspection::{
            InspectionOfPrototype, KindOfOriginDefinition, OptionSelection, OriginOfVariant,
        },
        materialization::{
            DiagnosticOfAutomaticVariantMaterialization, PartsOfAutomaticVariantMaterialization,
            SeverityOfAutomaticVariantMaterializationDiagnostic,
        },
        model::{AnnotationsOfVariant, AttributesOfVariant, MetadataOfGame, Variant},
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SummaryOfAutomaticVariantMaterializationFromDatabase {
    pub count_of_candidates: u32,
    pub count_of_successful_candidates: u32,
    pub count_of_failed_candidates: u32,
    pub diagnostics: Vec<DiagnosticOfAutomaticVariantMaterialization>,
}

#[derive(Debug, FromRow)]
struct RowOfAutomaticVariantMaterialization {
    count_of_automatic_base_configurations: i64,
    count_of_successful_automatic_base_configurations: i64,
    count_of_failed_automatic_base_configurations: i64,
}

#[derive(Debug, Error)]
pub enum ErrorOfVariantPersistence {
    #[error("Variant persistence operation failed: {0}")]
    Storage(#[from] sqlx::Error),
    #[error("Variant JSON serialization failed: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("Stored variant data is invalid: {0}")]
    InvalidStoredData(String),
    #[error("The immutable Ludii inspection for this prototype was not found.")]
    InspectionOfPrototypeNotFound,
    #[error("The requested variant was not found.")]
    VariantNotFound,
    #[error("The selected option configuration is invalid: {0}")]
    InvalidOptionSelection(String),
    #[error("Ludii could not compile this Variant configuration: {0}")]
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
    json_of_options_in_effect: String,
    json_of_metadata_of_game: String,
    is_active: Option<i64>,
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

#[derive(Debug, FromRow)]
struct RowOfVariantDiagnostic {
    severity: String,
    code: String,
    message: String,
    details: Option<String>,
    json_of_options_of_request: String,
    json_of_origins: String,
}

/// Persists the immutable Ludii inspection, durable Origin Definitions, successful
/// automatic base Variants, and compilation diagnostics in the Prototype transaction.
pub async fn insert_automatic_materialization(
    connection: &mut SqliteConnection,
    materialization: &PartsOfAutomaticVariantMaterialization,
) -> Result<(), ErrorOfVariantPersistence> {
    validate_generated_materialization(materialization)?;
    insert_option_and_origin_definitions(connection, materialization).await?;

    for variant in &materialization.variants {
        insert_variant(connection, variant).await?;
    }

    for diagnostic in &materialization.diagnostics {
        sqlx::query(
            "INSERT INTO diagnostics_of_variant \
             (id_of_prototype, severity, code, message, details, json_of_options_of_request, json_of_origins) \
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(materialization.id_of_prototype.to_string())
        .bind(severity_for_database(diagnostic.severity))
        .bind(&diagnostic.code)
        .bind(&diagnostic.message)
        .bind(diagnostic.details.as_deref())
        .bind(serde_json::to_string(&diagnostic.options_of_request)?)
        .bind(serde_json::to_string(&diagnostic.origins)?)
        .execute(&mut *connection)
        .await?;
    }

    // Insert this row last. It seals the immutable Ludii vocabulary and Origin
    // Definitions; SQL triggers reject later additions to those tables.
    sqlx::query(
        "INSERT INTO inspection_of_prototype \
         (id_of_prototype, json_of_metadata_of_game, json_of_inspection, \
          count_of_automatic_base_configurations, count_of_successful_automatic_base_configurations, \
          count_of_failed_automatic_base_configurations) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(materialization.id_of_prototype.to_string())
    .bind(serde_json::to_string(&materialization.inspection.metadata_of_game)?)
    .bind(serde_json::to_string(&materialization.inspection)?)
    .bind(i64::from(materialization.count_of_candidates))
    .bind(i64::from(materialization.count_of_successful_candidates))
    .bind(i64::from(materialization.count_of_failed_candidates))
    .execute(&mut *connection)
    .await?;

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
                     (id_of_origin_definition, id_of_option_category, id_of_option_item, id_of_prototype, is_base_selection) \
                     VALUES (?, ?, ?, ?, ?)",
                )
                .bind(origin.id.to_string())
                .bind(category.id_of_option_category.to_string())
                .bind(id_of_item.to_string())
                .bind(origin.id_of_prototype.to_string())
                .bind(if id_of_item == &category.id_of_base_option_item { 1_i64 } else { 0_i64 })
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

    let expected_candidate_count = materialization
        .count_of_successful_candidates
        .checked_add(materialization.count_of_failed_candidates)
        .ok_or_else(|| {
            ErrorOfVariantPersistence::InvalidStoredData("candidate counters overflowed".to_owned())
        })?;
    if expected_candidate_count != materialization.count_of_candidates {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "automatic base-configuration counters are inconsistent".to_owned(),
        ));
    }

    let mut identifiers = HashSet::new();
    let mut fingerprints = HashSet::new();
    for variant in &materialization.variants {
        if variant.option_selections().len()
            != materialization.inspection.categories_of_options.len()
        {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "an automatically generated Variant does not select every option category"
                    .to_owned(),
            ));
        }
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
                "a Variant does not contain the complete set of matching Origin Definitions"
                    .to_owned(),
            ));
        }
    }

    if u32::try_from(materialization.variants.len()).unwrap_or(u32::MAX)
        > materialization.count_of_successful_candidates
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "the number of unique Variants exceeds successful base-configuration compilations"
                .to_owned(),
        ));
    }

    Ok(())
}

async fn insert_variant(
    connection: &mut SqliteConnection,
    variant: &Variant,
) -> Result<(), ErrorOfVariantPersistence> {
    sqlx::query(
        "INSERT INTO variants_of_prototype \
         (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, json_of_options_in_effect, json_of_metadata_of_game) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(variant.id().to_string())
    .bind(variant.id_of_prototype().to_string())
    .bind(variant.name().map(|name| name.as_ref().to_owned()))
    .bind(variant.name().map(|name| key_of_canonical_name(name.as_ref())))
    .bind(variant.notes().as_ref())
    .bind(variant.fingerprint().as_ref())
    .bind(VERSION_OF_CONFIGURATION_FINGERPRINT)
    .bind(serde_json::to_string(variant.options_in_effect())?)
    .bind(serde_json::to_string(variant.metadata_of_game())?)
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
/// Origin Definition that matches the complete selection.
pub async fn insert_or_reuse_variant(
    database: &SqlitePool,
    variant: &Variant,
    inspection: &InspectionOfPrototype,
) -> Result<(IdOfVariant, bool), ErrorOfVariantPersistence> {
    let matching_origins = inspection.all_matching_origins(variant.option_selections());
    if matching_origins != variant.origins() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "Variant creation must supply all matching Origin Definitions".to_owned(),
        ));
    }

    // Acquire SQLite's write reservation before checking the fingerprint. Two
    // concurrent creates for the same configuration then serialize here: the
    // second transaction sees and reuses the first committed Variant.
    let mut transaction = database.begin_with("BEGIN IMMEDIATE").await?;
    let existing = sqlx::query_as::<_, (String, String)>(
        "SELECT id, json_of_options_in_effect FROM variants_of_prototype \
         WHERE id_of_prototype = ? AND fingerprint = ?",
    )
    .bind(variant.id_of_prototype().to_string())
    .bind(variant.fingerprint().as_ref())
    .fetch_optional(&mut *transaction)
    .await?;

    if let Some((id, json_of_options_in_effect)) = existing {
        let stored_options: Vec<String> = serde_json::from_str(&json_of_options_in_effect)?;
        if stored_options != variant.options_in_effect() {
            return Err(ErrorOfVariantPersistence::FingerprintCollision);
        }
        let id_of_existing_variant = id.parse::<IdOfVariant>().map_err(|error| {
            ErrorOfVariantPersistence::InvalidStoredData(format!(
                "invalid variant identifier: {error}"
            ))
        })?;
        let stored_selections = sqlx::query_as::<_, (String, String)>(
            "SELECT id_of_option_category, id_of_option_item FROM option_selections_of_variant \
             WHERE id_of_variant = ? ORDER BY id_of_option_category",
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
        if canonicalize_selections(stored_selections)
            != canonicalize_selections(variant.option_selections().to_vec())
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

/// Loads only the immutable inspection requirements used to construct a Variant form.
pub async fn get_inspection_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<InspectionOfPrototype, ErrorOfVariantPersistence> {
    let json_of_inspection = sqlx::query_scalar::<_, String>(
        "SELECT json_of_inspection FROM inspection_of_prototype WHERE id_of_prototype = ?",
    )
    .bind(id_of_prototype.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfVariantPersistence::InspectionOfPrototypeNotFound)?;
    let inspection: InspectionOfPrototype = serde_json::from_str(&json_of_inspection)?;
    validate_inspection_relationships(id_of_prototype, &inspection)?;
    Ok(inspection)
}

/// Loads the Variant list. Inspection is used internally to validate persisted selections,
/// but it is not part of the returned operation result.
pub async fn list_variants_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<Variant>, ErrorOfVariantPersistence> {
    let inspection = get_inspection_of_prototype(database, id_of_prototype).await?;
    load_variants(database, id_of_prototype, &inspection).await
}

/// Loads automatic base-configuration counts and diagnostics without loading Variants
/// or the form's inspection requirements.
pub async fn get_automatic_variant_materialization_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<SummaryOfAutomaticVariantMaterializationFromDatabase, ErrorOfVariantPersistence> {
    let row = sqlx::query_as::<_, RowOfAutomaticVariantMaterialization>(
        "SELECT count_of_automatic_base_configurations, \
         count_of_successful_automatic_base_configurations, \
         count_of_failed_automatic_base_configurations \
         FROM inspection_of_prototype WHERE id_of_prototype = ?",
    )
    .bind(id_of_prototype.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfVariantPersistence::InspectionOfPrototypeNotFound)?;

    let count_of_candidates = parse_count(
        row.count_of_automatic_base_configurations,
        "automatic base configurations",
    )?;
    let count_of_successful_candidates = parse_count(
        row.count_of_successful_automatic_base_configurations,
        "successful automatic base configurations",
    )?;
    let count_of_failed_candidates = parse_count(
        row.count_of_failed_automatic_base_configurations,
        "failed automatic base configurations",
    )?;
    if count_of_successful_candidates.checked_add(count_of_failed_candidates)
        != Some(count_of_candidates)
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored automatic base-configuration counters are inconsistent".to_owned(),
        ));
    }

    let diagnostics = load_diagnostics(database, id_of_prototype).await?;
    Ok(SummaryOfAutomaticVariantMaterializationFromDatabase {
        count_of_candidates,
        count_of_successful_candidates,
        count_of_failed_candidates,
        diagnostics,
    })
}

pub async fn get_prototype_source(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<String, ErrorOfVariantPersistence> {
    sqlx::query_scalar::<_, String>("SELECT content FROM prototypes WHERE id = ?")
        .bind(id_of_prototype.to_string())
        .fetch_optional(database)
        .await?
        .ok_or(ErrorOfVariantPersistence::InspectionOfPrototypeNotFound)
}

async fn load_variants(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    inspection: &InspectionOfPrototype,
) -> Result<Vec<Variant>, ErrorOfVariantPersistence> {
    let rows = sqlx::query_as::<_, RowOfVariant>(
        "SELECT v.id, v.id_of_prototype, v.name, v.key_of_name, v.notes, v.fingerprint, \
         v.version_of_fingerprint, v.json_of_options_in_effect, v.json_of_metadata_of_game, a.is_active \
         FROM variants_of_prototype v LEFT JOIN activation_of_variant a ON a.id_of_variant = v.id \
         WHERE v.id_of_prototype = ? ORDER BY v.key_of_name IS NULL, v.key_of_name, v.id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;

    let selection_rows = sqlx::query_as::<_, RowOfOptionSelectionOfVariant>(
        "SELECT s.id_of_variant, s.id_of_option_category, s.id_of_option_item \
         FROM option_selections_of_variant s INNER JOIN variants_of_prototype v ON v.id = s.id_of_variant \
         WHERE v.id_of_prototype = ? ORDER BY s.id_of_variant, s.id_of_option_category",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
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
    .fetch_all(database)
    .await?;
    let mut origins_by_variant = HashMap::<String, Vec<OriginOfVariant>>::new();
    for row in origin_rows {
        origins_by_variant
            .entry(row.id_of_variant)
            .or_default()
            .push(OriginOfVariant {
                id_of_origin_definition: parse_id::<IdOfOriginDefinition>(
                    &row.id_of_origin_definition,
                    "Origin Definition",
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
    let options_in_effect: Vec<String> = serde_json::from_str(&row.json_of_options_in_effect)?;
    let metadata_of_game: MetadataOfGame = serde_json::from_str(&row.json_of_metadata_of_game)?;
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
            metadata_of_game,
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
            "stored Variant attribution is not the complete set of matching Origin Definitions"
                .to_owned(),
        ));
    }
    Ok(variant)
}

async fn load_diagnostics(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<DiagnosticOfAutomaticVariantMaterialization>, ErrorOfVariantPersistence> {
    let rows = sqlx::query_as::<_, RowOfVariantDiagnostic>(
        "SELECT severity, code, message, details, json_of_options_of_request, json_of_origins \
         FROM diagnostics_of_variant WHERE id_of_prototype = ? ORDER BY id_of_diagnostic",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;

    rows.into_iter()
        .map(|row| {
            let severity = match row.severity.as_str() {
                "warning" => SeverityOfAutomaticVariantMaterializationDiagnostic::Warning,
                "error" => SeverityOfAutomaticVariantMaterializationDiagnostic::Error,
                other => {
                    return Err(ErrorOfVariantPersistence::InvalidStoredData(format!(
                        "unknown diagnostic severity '{other}'"
                    )));
                }
            };
            Ok(DiagnosticOfAutomaticVariantMaterialization {
                severity,
                code: row.code,
                message: row.message,
                details: row.details,
                options_of_request: serde_json::from_str(&row.json_of_options_of_request)?,
                origins: serde_json::from_str(&row.json_of_origins)?,
            })
        })
        .collect()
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
    Ok(())
}

fn kind_for_database(kind: KindOfOriginDefinition) -> &'static str {
    match kind {
        KindOfOriginDefinition::DefaultGame => "defaultGame",
        KindOfOriginDefinition::Ruleset => "ruleset",
    }
}

fn parse_origin_kind(value: &str) -> Result<KindOfOriginDefinition, ErrorOfVariantPersistence> {
    match value {
        "defaultGame" => Ok(KindOfOriginDefinition::DefaultGame),
        "ruleset" => Ok(KindOfOriginDefinition::Ruleset),
        other => Err(ErrorOfVariantPersistence::InvalidStoredData(format!(
            "unknown Origin Definition kind '{other}'"
        ))),
    }
}

fn selection_mode_for_database(
    mode: crate::features::variants::inspection::SelectionModeOfOriginDefinition,
) -> &'static str {
    match mode {
        crate::features::variants::inspection::SelectionModeOfOriginDefinition::Fixed => "fixed",
        crate::features::variants::inspection::SelectionModeOfOriginDefinition::Variation => {
            "variation"
        }
    }
}

fn severity_for_database(
    severity: SeverityOfAutomaticVariantMaterializationDiagnostic,
) -> &'static str {
    match severity {
        SeverityOfAutomaticVariantMaterializationDiagnostic::Warning => "warning",
        SeverityOfAutomaticVariantMaterializationDiagnostic::Error => "error",
    }
}

fn parse_count(value: i64, field: &str) -> Result<u32, ErrorOfVariantPersistence> {
    u32::try_from(value).map_err(|_| {
        ErrorOfVariantPersistence::InvalidStoredData(format!(
            "stored {field} counter is negative or out of range"
        ))
    })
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
