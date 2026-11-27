use std::collections::{HashMap, HashSet};

use sqlx::{FromRow, SqliteConnection, SqlitePool};
use thiserror::Error;

use crate::{
    features::variants::{
        activation::is_active_by_default,
        catalogue::{
            GeneratedVariantCatalogueParts, VariantCatalogueDiagnostic,
            VariantCatalogueDiagnosticSeverity,
        },
        errors::ErrorOfVariant,
        fingerprint::{CONFIGURATION_FINGERPRINT_VERSION, ConfigurationFingerprint},
        model::{GameMetadata, Variant, VariantAnnotations, VariantAttributes, VariantOrigin},
    },
    shared::domain::{
        canonical_name::canonical_name_key,
        ids::{IdOfPrototype, IdOfVariant},
    },
};

use super::catalogue::GameInspectionDto;

/// A fully reconstructed catalogue read from SQLite.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredVariantCatalogue {
    pub id_of_prototype: IdOfPrototype,
    pub inspection: GameInspectionDto,
    pub variants: Vec<Variant>,
    pub diagnostics: Vec<VariantCatalogueDiagnostic>,
    pub candidate_count: u32,
    pub successful_candidate_count: u32,
    pub failed_candidate_count: u32,
}

/// One staged active/inactive change submitted by the Variant manager.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VariantActivationChange {
    pub id_of_variant: IdOfVariant,
    pub is_active: bool,
}

#[derive(Debug, Error)]
pub enum ErrorOfVariantPersistence {
    #[error("Variant catalogue JSON serialization failed: {0}")]
    Serialization(#[from] serde_json::Error),
    #[error("Variant catalogue database operation failed: {0}")]
    Storage(#[from] sqlx::Error),
    #[error("Stored Variant catalogue data is invalid: {0}")]
    StoredDataIsInvalid(String),
    #[error("No Variant catalogue exists for the requested Prototype.")]
    CatalogueWasNotFound,
    #[error("A generated Variant belongs to a different Prototype.")]
    PrototypeRelationshipIsInvalid,
    #[error("Variant was not found in the requested Prototype.")]
    VariantWasNotFound,
    #[error("Another Variant in this Prototype already has that name.")]
    DuplicateVariantName,
    #[error("The same Variant was included more than once in an activation update.")]
    DuplicateActivationUpdate,
    #[error("Variant annotations are invalid: {0}")]
    InvalidAnnotations(#[source] ErrorOfVariant),
    #[error("Stored Variant catalogue uses unsupported fingerprint algorithm version {0}.")]
    UnsupportedFingerprintVersion(i64),
}

#[derive(Debug, FromRow)]
struct RowOfCatalogue {
    id_of_prototype: String,
    inspection_json: String,
    candidate_count: i64,
    successful_candidate_count: i64,
    failed_candidate_count: i64,
    fingerprint_algorithm_version: i64,
}

#[derive(Debug, FromRow)]
struct RowOfVariant {
    id: String,
    id_of_prototype: String,
    name: Option<String>,
    name_key: Option<String>,
    notes: String,
    fingerprint: String,
    fingerprint_version: i64,
    effective_options_json: String,
    primary_origin_json: String,
    game_metadata_json: String,
    is_active: Option<i64>,
}

#[derive(Debug, FromRow)]
struct RowOfOrigin {
    id_of_variant: String,
    ordinal: i64,
    origin_kind: String,
    origin_json: String,
}

#[derive(Debug, FromRow)]
struct RowOfDiagnostic {
    severity: String,
    code: String,
    message: String,
    details: Option<String>,
    requested_options_json: String,
    origins_json: String,
}

/// Inserts the immutable catalogue and its mutable activation defaults into the
/// caller's transaction. Prototype creation owns the surrounding transaction so
/// the Prototype and all generated records commit or roll back together.
pub async fn insert_generated_catalogue(
    connection: &mut SqliteConnection,
    catalogue: &GeneratedVariantCatalogueParts,
) -> Result<(), ErrorOfVariantPersistence> {
    validate_generated_catalogue(catalogue)?;
    let inspection_json = serde_json::to_string(&catalogue.inspection)?;

    sqlx::query(
        "INSERT INTO prototype_variant_catalogues \
         (id_of_prototype, inspection_json, candidate_count, successful_candidate_count, \
          failed_candidate_count, fingerprint_algorithm_version) \
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(catalogue.id_of_prototype.to_string())
    .bind(inspection_json)
    .bind(to_database_catalogue_count(catalogue.candidate_count))
    .bind(to_database_catalogue_count(
        catalogue.successful_candidate_count,
    ))
    .bind(to_database_catalogue_count(
        catalogue.failed_candidate_count,
    ))
    .bind(CONFIGURATION_FINGERPRINT_VERSION)
    .execute(&mut *connection)
    .await?;

    for variant in &catalogue.variants {
        if variant.id_of_prototype() != &catalogue.id_of_prototype {
            return Err(ErrorOfVariantPersistence::PrototypeRelationshipIsInvalid);
        }

        let effective_options_json = serde_json::to_string(variant.effective_options())?;
        let primary_origin_json = serde_json::to_string(variant.primary_origin())?;
        let game_metadata_json = serde_json::to_string(variant.game_metadata())?;

        sqlx::query(
            "INSERT INTO prototype_variants \
             (id, id_of_prototype, name, name_key, notes, fingerprint, fingerprint_version, \
              effective_options_json, primary_origin_json, game_metadata_json) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(variant.id().to_string())
        .bind(variant.id_of_prototype().to_string())
        .bind(variant.name().map(|name| name.as_ref().to_owned()))
        .bind(variant.name().map(|name| canonical_name_key(name.as_ref())))
        .bind(variant.notes().as_ref())
        .bind(variant.fingerprint().as_ref())
        .bind(CONFIGURATION_FINGERPRINT_VERSION)
        .bind(effective_options_json)
        .bind(primary_origin_json)
        .bind(game_metadata_json)
        .execute(&mut *connection)
        .await?;

        for (ordinal, origin) in variant.origins().iter().enumerate() {
            let (origin_kind, origin_json) = serialize_origin(origin)?;
            sqlx::query(
                "INSERT INTO variant_origins (id_of_variant, ordinal, origin_kind, origin_json) \
                 VALUES (?, ?, ?, ?)",
            )
            .bind(variant.id().to_string())
            .bind(to_database_ordinal(ordinal)?)
            .bind(origin_kind)
            .bind(origin_json)
            .execute(&mut *connection)
            .await?;
        }

        sqlx::query("INSERT INTO variant_activation (id_of_variant, is_active) VALUES (?, ?)")
            .bind(variant.id().to_string())
            .bind(if variant.is_active() { 1_i64 } else { 0_i64 })
            .execute(&mut *connection)
            .await?;
    }

    for diagnostic in &catalogue.diagnostics {
        sqlx::query(
            "INSERT INTO variant_diagnostics \
             (id_of_prototype, severity, code, message, details, requested_options_json, origins_json) \
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(catalogue.id_of_prototype.to_string())
        .bind(severity_to_database(diagnostic.severity))
        .bind(&diagnostic.code)
        .bind(&diagnostic.message)
        .bind(diagnostic.details.as_deref())
        .bind(serde_json::to_string(&diagnostic.requested_options)?)
        .bind(serde_json::to_string(&diagnostic.origins)?)
        .execute(&mut *connection)
        .await?;
    }

    Ok(())
}

fn validate_generated_catalogue(
    catalogue: &GeneratedVariantCatalogueParts,
) -> Result<(), ErrorOfVariantPersistence> {
    let expected_candidate_count = catalogue
        .successful_candidate_count
        .checked_add(catalogue.failed_candidate_count)
        .ok_or_else(|| {
            ErrorOfVariantPersistence::StoredDataIsInvalid(
                "generated candidate counters overflowed".to_owned(),
            )
        })?;

    if catalogue.candidate_count != expected_candidate_count {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "generated candidate counters are inconsistent".to_owned(),
        ));
    }
    if catalogue.variants.is_empty() {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "a persisted Variant catalogue must contain at least one successfully compiled Variant"
                .to_owned(),
        ));
    }
    let unique_variant_count = u32::try_from(catalogue.variants.len()).map_err(|_| {
        ErrorOfVariantPersistence::StoredDataIsInvalid(
            "unique Variant count exceeds the supported 32-bit counter range".to_owned(),
        )
    })?;
    if unique_variant_count > catalogue.successful_candidate_count {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "the number of unique Variants exceeds the number of successful compilation candidates"
                .to_owned(),
        ));
    }

    let mut variant_ids = HashSet::new();
    let mut fingerprints = HashSet::new();
    let mut name_keys = HashSet::new();
    let mut default_variants = Vec::new();

    for variant in &catalogue.variants {
        if variant.id_of_prototype() != &catalogue.id_of_prototype {
            return Err(ErrorOfVariantPersistence::PrototypeRelationshipIsInvalid);
        }
        if !variant_ids.insert(variant.id()) {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "generated Variant identifiers must be unique within a catalogue".to_owned(),
            ));
        }
        if !fingerprints.insert(variant.fingerprint()) {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "generated Variant fingerprints must be unique within a catalogue".to_owned(),
            ));
        }
        if let Some(name) = variant.name()
            && !name_keys.insert(canonical_name_key(name.as_ref()))
        {
            return Err(ErrorOfVariantPersistence::DuplicateVariantName);
        }
        if variant.is_active() != is_active_by_default(variant.origins()) {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "generated Variant activation does not match the initial activation policy"
                    .to_owned(),
            ));
        }
        if variant.origins().contains(&VariantOrigin::DefaultGame) {
            default_variants.push(variant);
        }
    }

    if default_variants.len() > 1 {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "a Prototype catalogue cannot contain more than one default-game Variant".to_owned(),
        ));
    }

    if let Some(default_variant) = default_variants.first() {
        let expected_fingerprint = ConfigurationFingerprint::from_effective_options(
            &catalogue.inspection.default_effective_options,
        );
        if default_variant.fingerprint() != &expected_fingerprint {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "the default-game origin is attached to a Variant with different effective options"
                    .to_owned(),
            ));
        }
    } else if !catalogue
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.code == "DEFAULT_CONFIGURATION_NOT_IN_CARTESIAN_PRODUCT")
    {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "the generated catalogue has no default-game Variant and no diagnostic explaining why"
                .to_owned(),
        ));
    }

    Ok(())
}

/// Updates only designer-authored Variant annotations. The compiled configuration,
/// identity, and provenance columns are protected by the SQLite immutability trigger.
pub async fn update_variant_annotations(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
    annotations: VariantAnnotations,
) -> Result<(), ErrorOfVariantPersistence> {
    let (name, notes) = annotations
        .into_validated()
        .map_err(ErrorOfVariantPersistence::InvalidAnnotations)?;
    let name_value = name.as_ref().map(|name| name.as_ref().to_owned());
    let name_key = name.as_ref().map(|name| canonical_name_key(name.as_ref()));
    let result = sqlx::query(
        "UPDATE prototype_variants SET name = ?, name_key = ?, notes = ? \
         WHERE id = ? AND id_of_prototype = ? \
         AND (? IS NULL OR NOT EXISTS (\
             SELECT 1 FROM prototype_variants AS sibling \
             WHERE sibling.id_of_prototype = ? AND sibling.name_key = ? AND sibling.id <> ?\
         ))",
    )
    .bind(name_value)
    .bind(name_key.clone())
    .bind(notes.as_ref())
    .bind(id_of_variant.to_string())
    .bind(id_of_prototype.to_string())
    .bind(name_key.clone())
    .bind(id_of_prototype.to_string())
    .bind(name_key.clone())
    .bind(id_of_variant.to_string())
    .execute(database)
    .await
    .map_err(|error| match error {
        sqlx::Error::Database(database_error) if database_error.is_unique_violation() => {
            ErrorOfVariantPersistence::DuplicateVariantName
        }
        other => ErrorOfVariantPersistence::Storage(other),
    })?;

    if result.rows_affected() == 0 {
        let variant_exists = sqlx::query_scalar::<_, i64>(
            "SELECT EXISTS(SELECT 1 FROM prototype_variants WHERE id = ? AND id_of_prototype = ?)",
        )
        .bind(id_of_variant.to_string())
        .bind(id_of_prototype.to_string())
        .fetch_one(database)
        .await?;

        if variant_exists == 0 {
            return Err(ErrorOfVariantPersistence::VariantWasNotFound);
        }
        if name_key.is_some() {
            return Err(ErrorOfVariantPersistence::DuplicateVariantName);
        }

        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "Variant annotations were not updated".to_owned(),
        ));
    }

    Ok(())
}

/// Applies a staged set of activation changes in one SQLite transaction.
/// Every Variant must belong to the requested Prototype, and duplicate IDs are
/// rejected before commit. Compiled Variant records are never modified.
pub async fn update_variant_activations(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    updates: &[VariantActivationChange],
) -> Result<(), ErrorOfVariantPersistence> {
    let mut seen_ids = HashSet::with_capacity(updates.len());
    for update in updates {
        if !seen_ids.insert(update.id_of_variant) {
            return Err(ErrorOfVariantPersistence::DuplicateActivationUpdate);
        }
    }

    if updates.is_empty() {
        return Ok(());
    }

    let mut transaction = database.begin().await?;
    for update in updates {
        let activation_row_exists = sqlx::query_scalar::<_, i64>(
            "SELECT EXISTS(\
                SELECT 1 FROM variant_activation AS activation \
                INNER JOIN prototype_variants AS variant ON variant.id = activation.id_of_variant \
                WHERE activation.id_of_variant = ? AND variant.id_of_prototype = ?\
            )",
        )
        .bind(update.id_of_variant.to_string())
        .bind(id_of_prototype.to_string())
        .fetch_one(&mut *transaction)
        .await?;

        if activation_row_exists == 0 {
            let variant_exists = sqlx::query_scalar::<_, i64>(
                "SELECT EXISTS(SELECT 1 FROM prototype_variants WHERE id = ? AND id_of_prototype = ?)",
            )
            .bind(update.id_of_variant.to_string())
            .bind(id_of_prototype.to_string())
            .fetch_one(&mut *transaction)
            .await?;

            if variant_exists == 0 {
                return Err(ErrorOfVariantPersistence::VariantWasNotFound);
            }

            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "Variant activation row is missing".to_owned(),
            ));
        }

        sqlx::query("UPDATE variant_activation SET is_active = ? WHERE id_of_variant = ?")
            .bind(if update.is_active { 1_i64 } else { 0_i64 })
            .bind(update.id_of_variant.to_string())
            .execute(&mut *transaction)
            .await?;
    }

    transaction.commit().await?;
    Ok(())
}

/// Convenience wrapper for callers that intentionally change one Variant.
pub async fn update_variant_activation(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
    is_active: bool,
) -> Result<(), ErrorOfVariantPersistence> {
    update_variant_activations(
        database,
        id_of_prototype,
        &[VariantActivationChange {
            id_of_variant,
            is_active,
        }],
    )
    .await
}

/// Reads and validates a persisted catalogue. Invalid JSON, identity mismatches,
/// missing activation/origin rows, and unsupported fingerprint versions are
/// treated as corrupted stored data rather than silently repaired.
pub async fn get_catalogue_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<StoredVariantCatalogue, ErrorOfVariantPersistence> {
    let row = sqlx::query_as::<_, RowOfCatalogue>(
        "SELECT id_of_prototype, inspection_json, candidate_count, \
         successful_candidate_count, failed_candidate_count, fingerprint_algorithm_version \
         FROM prototype_variant_catalogues WHERE id_of_prototype = ?",
    )
    .bind(id_of_prototype.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfVariantPersistence::CatalogueWasNotFound)?;

    if row.fingerprint_algorithm_version != CONFIGURATION_FINGERPRINT_VERSION {
        return Err(ErrorOfVariantPersistence::UnsupportedFingerprintVersion(
            row.fingerprint_algorithm_version,
        ));
    }

    let stored_id_of_prototype = parse_prototype_id(&row.id_of_prototype)?;
    if stored_id_of_prototype != id_of_prototype {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "catalogue Prototype identifier does not match the requested identifier".to_owned(),
        ));
    }

    let inspection: GameInspectionDto = serde_json::from_str(&row.inspection_json)?;
    let mut variants = load_variants(database, id_of_prototype).await?;
    let candidate_count = from_database_count(row.candidate_count, "candidate_count")?;
    let successful_candidate_count =
        from_database_count(row.successful_candidate_count, "successful_candidate_count")?;
    let failed_candidate_count =
        from_database_count(row.failed_candidate_count, "failed_candidate_count")?;

    if variants.is_empty() {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "a persisted Prototype catalogue must contain at least one successfully compiled Variant".to_owned(),
        ));
    }
    let mut stored_name_keys = HashSet::new();
    for variant in &variants {
        if let Some(name) = variant.name()
            && !stored_name_keys.insert(canonical_name_key(name.as_ref()))
        {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "sibling Variants in a Prototype must have unique names".to_owned(),
            ));
        }
    }
    let unique_variant_count = u32::try_from(variants.len()).map_err(|_| {
        ErrorOfVariantPersistence::StoredDataIsInvalid(
            "unique Variant count exceeds the supported 32-bit counter range".to_owned(),
        )
    })?;
    if unique_variant_count > successful_candidate_count {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "the number of unique Variants exceeds the number of successful compilation candidates"
                .to_owned(),
        ));
    }
    if successful_candidate_count.checked_add(failed_candidate_count) != Some(candidate_count) {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "stored candidate counters are inconsistent".to_owned(),
        ));
    }

    let diagnostics = load_diagnostics(database, id_of_prototype).await?;
    let default_variants = variants
        .iter()
        .filter(|variant| variant.origins().contains(&VariantOrigin::DefaultGame))
        .collect::<Vec<_>>();
    if default_variants.len() > 1 {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "a Prototype catalogue cannot contain more than one default-game Variant".to_owned(),
        ));
    }
    if let Some(default_variant) = default_variants.first() {
        let expected_fingerprint =
            ConfigurationFingerprint::from_effective_options(&inspection.default_effective_options);
        if default_variant.fingerprint() != &expected_fingerprint {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "the default-game origin is attached to a Variant with different effective options"
                    .to_owned(),
            ));
        }
    } else if !diagnostics
        .iter()
        .any(|diagnostic| diagnostic.code == "DEFAULT_CONFIGURATION_NOT_IN_CARTESIAN_PRODUCT")
    {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "the catalogue has no default-game Variant and no diagnostic explaining why".to_owned(),
        ));
    }

    variants.sort_by_key(|variant| {
        (
            variant.primary_origin().precedence_key(),
            variant.fingerprint().to_string(),
        )
    });
    Ok(StoredVariantCatalogue {
        id_of_prototype,
        inspection,
        variants,
        diagnostics,
        candidate_count,
        successful_candidate_count,
        failed_candidate_count,
    })
}

async fn load_variants(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<Variant>, ErrorOfVariantPersistence> {
    let rows = sqlx::query_as::<_, RowOfVariant>(
        "SELECT v.id, v.id_of_prototype, v.name, v.name_key, v.notes, v.fingerprint, \
         v.fingerprint_version, v.effective_options_json, v.primary_origin_json, \
         v.game_metadata_json, a.is_active \
         FROM prototype_variants v \
         LEFT JOIN variant_activation a ON a.id_of_variant = v.id \
         WHERE v.id_of_prototype = ? ORDER BY v.name_key IS NULL, v.name_key, v.id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;

    let origin_rows = sqlx::query_as::<_, RowOfOrigin>(
        "SELECT o.id_of_variant, o.ordinal, o.origin_kind, o.origin_json \
         FROM variant_origins o \
         INNER JOIN prototype_variants v ON v.id = o.id_of_variant \
         WHERE v.id_of_prototype = ? ORDER BY o.id_of_variant, o.ordinal",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;

    let mut origins_by_variant = HashMap::<String, Vec<VariantOrigin>>::new();
    for row in origin_rows {
        let origin: VariantOrigin = serde_json::from_str(&row.origin_json)?;
        if origin_kind(&origin) != row.origin_kind {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "Variant origin kind does not match its serialized provenance".to_owned(),
            ));
        }
        let origins = origins_by_variant.entry(row.id_of_variant).or_default();
        let expected_ordinal = i64::try_from(origins.len()).map_err(|_| {
            ErrorOfVariantPersistence::StoredDataIsInvalid(
                "stored Variant provenance exceeds SQLite's integer range".to_owned(),
            )
        })?;
        if row.ordinal != expected_ordinal {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "Variant provenance ordinals must be contiguous and start at zero".to_owned(),
            ));
        }
        origins.push(origin);
    }

    rows.into_iter()
        .map(|row| variant_from_row(row, &mut origins_by_variant))
        .collect()
}

fn variant_from_row(
    row: RowOfVariant,
    origins_by_variant: &mut HashMap<String, Vec<VariantOrigin>>,
) -> Result<Variant, ErrorOfVariantPersistence> {
    if row.fingerprint_version != CONFIGURATION_FINGERPRINT_VERSION {
        return Err(ErrorOfVariantPersistence::UnsupportedFingerprintVersion(
            row.fingerprint_version,
        ));
    }

    let id_of_variant = row.id.parse::<IdOfVariant>().map_err(|error| {
        ErrorOfVariantPersistence::StoredDataIsInvalid(format!(
            "invalid Variant identifier: {error}"
        ))
    })?;
    let id_of_prototype = parse_prototype_id(&row.id_of_prototype)?;
    let stored_name = row.name;
    let name_key = row.name_key;
    let effective_options: Vec<String> = serde_json::from_str(&row.effective_options_json)?;
    let stored_primary_origin: VariantOrigin = serde_json::from_str(&row.primary_origin_json)?;
    let game_metadata: GameMetadata = serde_json::from_str(&row.game_metadata_json)?;
    let is_active = match row.is_active {
        Some(0) => false,
        Some(1) => true,
        None => {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
                "Variant activation row is missing".to_owned(),
            ));
        }
        Some(value) => {
            return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(format!(
                "Variant activation value must be 0 or 1, received {value}"
            )));
        }
    };

    let origins = origins_by_variant.remove(&row.id).ok_or_else(|| {
        ErrorOfVariantPersistence::StoredDataIsInvalid(
            "Variant provenance rows are missing".to_owned(),
        )
    })?;

    let stored_origins = origins.clone();
    let variant = Variant::reconstitute(
        id_of_variant,
        VariantAttributes {
            id_of_prototype,
            name: stored_name.clone(),
            notes: row.notes,
            effective_options,
            origins,
            game_metadata,
            is_active,
        },
    )
    .map_err(|error| ErrorOfVariantPersistence::StoredDataIsInvalid(error.to_string()))?;

    if variant.origins() != stored_origins {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "stored Variant provenance is not deduplicated and ordered by precedence".to_owned(),
        ));
    }
    if variant.name().map(|name| name.as_ref()) != stored_name.as_deref() {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "stored Variant name is not normalized".to_owned(),
        ));
    }
    let expected_name_key = stored_name.as_deref().map(canonical_name_key);
    if expected_name_key != name_key {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "stored Variant name key does not match its optional name".to_owned(),
        ));
    }
    if variant.fingerprint().as_ref() != row.fingerprint.as_str() {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "stored Variant fingerprint does not match its effective options".to_owned(),
        ));
    }
    if variant.primary_origin() != &stored_primary_origin {
        return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(
            "stored Variant primary origin does not match its ordered provenance".to_owned(),
        ));
    }

    Ok(variant)
}

async fn load_diagnostics(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<VariantCatalogueDiagnostic>, ErrorOfVariantPersistence> {
    let rows = sqlx::query_as::<_, RowOfDiagnostic>(
        "SELECT severity, code, message, details, requested_options_json, origins_json \
         FROM variant_diagnostics WHERE id_of_prototype = ? ORDER BY id_of_diagnostic",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;

    rows.into_iter()
        .map(|row| {
            let severity = match row.severity.as_str() {
                "warning" => VariantCatalogueDiagnosticSeverity::Warning,
                "error" => VariantCatalogueDiagnosticSeverity::Error,
                other => {
                    return Err(ErrorOfVariantPersistence::StoredDataIsInvalid(format!(
                        "unknown Variant diagnostic severity '{other}'"
                    )));
                }
            };
            Ok(VariantCatalogueDiagnostic {
                severity,
                code: row.code,
                message: row.message,
                details: row.details,
                requested_options: serde_json::from_str(&row.requested_options_json)?,
                origins: serde_json::from_str(&row.origins_json)?,
            })
        })
        .collect()
}

fn serialize_origin(
    origin: &VariantOrigin,
) -> Result<(&'static str, String), ErrorOfVariantPersistence> {
    Ok((origin_kind(origin), serde_json::to_string(origin)?))
}

fn origin_kind(origin: &VariantOrigin) -> &'static str {
    match origin {
        VariantOrigin::DefaultGame => "defaultGame",
        VariantOrigin::Ruleset { .. } => "ruleset",
        VariantOrigin::CartesianCombination { .. } => "cartesianCombination",
    }
}

fn severity_to_database(severity: VariantCatalogueDiagnosticSeverity) -> &'static str {
    match severity {
        VariantCatalogueDiagnosticSeverity::Warning => "warning",
        VariantCatalogueDiagnosticSeverity::Error => "error",
    }
}

fn parse_prototype_id(value: &str) -> Result<IdOfPrototype, ErrorOfVariantPersistence> {
    value.parse::<IdOfPrototype>().map_err(|error| {
        ErrorOfVariantPersistence::StoredDataIsInvalid(format!(
            "invalid Prototype identifier: {error}"
        ))
    })
}

fn to_database_catalogue_count(value: u32) -> i64 {
    i64::from(value)
}

fn to_database_ordinal(value: usize) -> Result<i64, ErrorOfVariantPersistence> {
    i64::try_from(value).map_err(|_| {
        ErrorOfVariantPersistence::StoredDataIsInvalid(
            "Variant origin ordinal exceeds SQLite's integer range".to_owned(),
        )
    })
}

fn from_database_count(value: i64, field: &str) -> Result<u32, ErrorOfVariantPersistence> {
    u32::try_from(value).map_err(|_| {
        ErrorOfVariantPersistence::StoredDataIsInvalid(format!(
            "stored {field} is negative or exceeds the supported 32-bit counter range"
        ))
    })
}
