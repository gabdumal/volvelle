use std::collections::{HashMap, HashSet};

use sqlx::{FromRow, SqliteConnection, SqlitePool};
use thiserror::Error;

use crate::{
    features::variants::{
        activation::is_active_by_default,
        catalogue::{
            DiagnosticOfVariantCatalogue, PartsOfCatalogueOfGeneratedVariants,
            SeverityOfDiagnosticOfVariantCatalogue,
        },
        errors::ErrorOfVariant,
        fingerprint::{FingerprintOfConfiguration, VERSION_OF_CONFIGURATION_FINGERPRINT},
        model::{
            AnnotationsOfVariant, AttributesOfVariant, MetadataOfGame, OriginOfVariant, Variant,
        },
    },
    shared::domain::{
        canonical_name::key_of_canonical_name,
        ids::{IdOfPrototype, IdOfVariant},
    },
};

use super::catalogue::DtoOfInspectionOfGame;

/// A fully reconstructed catalogue read from SQLite.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CatalogueFromStorage {
    pub id_of_prototype: IdOfPrototype,
    pub inspection: DtoOfInspectionOfGame,
    pub variants: Vec<Variant>,
    pub diagnostics: Vec<DiagnosticOfVariantCatalogue>,
    pub count_of_candidates: u32,
    pub count_of_successful_candidates: u32,
    pub count_of_failed_candidates: u32,
}

/// One staged active/inactive change submitted by the Variant manager.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChangeOfActivationOfVariant {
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
    InvalidStoredData(String),
    #[error("No Variant catalogue exists for the requested Prototype.")]
    CatalogueOfVariantsNotFound,
    #[error("A generated Variant belongs to a different Prototype.")]
    InvalidRelationshipOfPrototype,
    #[error("Variant was not found in the requested Prototype.")]
    VariantNotFound,
    #[error("Another Variant in this Prototype already has that name.")]
    DuplicateNameOfVariant,
    #[error("The same Variant was included more than once in an activation update.")]
    DuplicateUpdateOfActivation,
    #[error("Variant annotations are invalid: {0}")]
    InvalidAnnotations(#[source] ErrorOfVariant),
    #[error("Stored Variant catalogue uses unsupported fingerprint algorithm version {0}.")]
    UnsupportedVersionOfFingerprint(i64),
}

#[derive(Debug, FromRow)]
struct RowOfCatalogue {
    id_of_prototype: String,
    json_of_inspection: String,
    #[sqlx(rename = "count_of_candidates")]
    count_of_candidates: i64,
    #[sqlx(rename = "count_of_successful_candidates")]
    count_of_successful_candidates: i64,
    #[sqlx(rename = "count_of_failed_candidates")]
    count_of_failed_candidates: i64,
    version_of_fingerprint_algorithm: i64,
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
    json_of_primary_origin: String,
    json_of_metadata_of_game: String,
    is_active: Option<i64>,
}

#[derive(Debug, FromRow)]
struct RowOfOrigin {
    id_of_variant: String,
    ordinal: i64,
    kind_of_origin: String,
    json_of_origin: String,
}

#[derive(Debug, FromRow)]
struct RowOfDiagnostic {
    severity: String,
    code: String,
    message: String,
    details: Option<String>,
    json_of_options_of_request: String,
    json_of_origins: String,
}

/// Inserts the immutable catalogue and its mutable activation defaults into the
/// caller's transaction. Prototype creation owns the surrounding transaction so
/// the Prototype and all generated records commit or roll back together.
pub async fn insert_generated_catalogue(
    connection: &mut SqliteConnection,
    catalogue: &PartsOfCatalogueOfGeneratedVariants,
) -> Result<(), ErrorOfVariantPersistence> {
    validate_generated_catalogue(catalogue)?;
    let json_of_inspection = serde_json::to_string(&catalogue.inspection)?;

    sqlx::query(
        "INSERT INTO catalogues_of_variants_of_prototype \
         (id_of_prototype, json_of_inspection, count_of_candidates, count_of_successful_candidates, \
          count_of_failed_candidates, version_of_fingerprint_algorithm) \
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(catalogue.id_of_prototype.to_string())
    .bind(json_of_inspection)
    .bind(to_database_catalogue_count(catalogue.count_of_candidates))
    .bind(to_database_catalogue_count(
        catalogue.count_of_successful_candidates,
    ))
    .bind(to_database_catalogue_count(
        catalogue.count_of_failed_candidates,
    ))
    .bind(VERSION_OF_CONFIGURATION_FINGERPRINT)
    .execute(&mut *connection)
    .await?;

    for variant in &catalogue.variants {
        if variant.id_of_prototype() != &catalogue.id_of_prototype {
            return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
        }

        let json_of_options_in_effect = serde_json::to_string(variant.options_in_effect())?;
        let json_of_primary_origin = serde_json::to_string(variant.primary_origin())?;
        let json_of_metadata_of_game = serde_json::to_string(variant.metadata_of_game())?;

        sqlx::query(
            "INSERT INTO variants_of_prototype \
             (id, id_of_prototype, name, key_of_name, notes, fingerprint, version_of_fingerprint, \
              json_of_options_in_effect, json_of_primary_origin, json_of_metadata_of_game) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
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
        .bind(json_of_options_in_effect)
        .bind(json_of_primary_origin)
        .bind(json_of_metadata_of_game)
        .execute(&mut *connection)
        .await?;

        for (ordinal, origin) in variant.origins().iter().enumerate() {
            let (kind_of_origin, json_of_origin) = serialize_origin(origin)?;
            sqlx::query(
                "INSERT INTO origins_of_variant (id_of_variant, ordinal, kind_of_origin, json_of_origin) \
                 VALUES (?, ?, ?, ?)",
            )
            .bind(variant.id().to_string())
            .bind(to_database_ordinal(ordinal)?)
            .bind(kind_of_origin)
            .bind(json_of_origin)
            .execute(&mut *connection)
            .await?;
        }

        sqlx::query("INSERT INTO activation_of_variant (id_of_variant, is_active) VALUES (?, ?)")
            .bind(variant.id().to_string())
            .bind(if variant.is_active() { 1_i64 } else { 0_i64 })
            .execute(&mut *connection)
            .await?;
    }

    for diagnostic in &catalogue.diagnostics {
        sqlx::query(
            "INSERT INTO diagnostics_of_variant \
             (id_of_prototype, severity, code, message, details, json_of_options_of_request, json_of_origins) \
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(catalogue.id_of_prototype.to_string())
        .bind(severity_for_database(diagnostic.severity))
        .bind(&diagnostic.code)
        .bind(&diagnostic.message)
        .bind(diagnostic.details.as_deref())
        .bind(serde_json::to_string(&diagnostic.options_of_request)?)
        .bind(serde_json::to_string(&diagnostic.origins)?)
        .execute(&mut *connection)
        .await?;
    }

    Ok(())
}

fn validate_generated_catalogue(
    catalogue: &PartsOfCatalogueOfGeneratedVariants,
) -> Result<(), ErrorOfVariantPersistence> {
    let expected_count_of_candidates = catalogue
        .count_of_successful_candidates
        .checked_add(catalogue.count_of_failed_candidates)
        .ok_or_else(|| {
            ErrorOfVariantPersistence::InvalidStoredData(
                "generated candidate counters overflowed".to_owned(),
            )
        })?;

    if catalogue.count_of_candidates != expected_count_of_candidates {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "generated candidate counters are inconsistent".to_owned(),
        ));
    }
    if catalogue.variants.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "a persisted Variant catalogue must contain at least one successfully compiled Variant"
                .to_owned(),
        ));
    }
    let count_of_unique_variants = u32::try_from(catalogue.variants.len()).map_err(|_| {
        ErrorOfVariantPersistence::InvalidStoredData(
            "unique Variant count exceeds the supported 32-bit counter range".to_owned(),
        )
    })?;
    if count_of_unique_variants > catalogue.count_of_successful_candidates {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "the number of unique Variants exceeds the number of successful compilation candidates"
                .to_owned(),
        ));
    }

    let mut variant_ids = HashSet::new();
    let mut fingerprints = HashSet::new();
    let mut keys_of_name = HashSet::new();
    let mut default_variants = Vec::new();

    for variant in &catalogue.variants {
        if variant.id_of_prototype() != &catalogue.id_of_prototype {
            return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
        }
        if !variant_ids.insert(variant.id()) {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "generated Variant identifiers must be unique within a catalogue".to_owned(),
            ));
        }
        if !fingerprints.insert(variant.fingerprint()) {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "generated Variant fingerprints must be unique within a catalogue".to_owned(),
            ));
        }
        if let Some(name) = variant.name()
            && !keys_of_name.insert(key_of_canonical_name(name.as_ref()))
        {
            return Err(ErrorOfVariantPersistence::DuplicateNameOfVariant);
        }
        if variant.is_active() != is_active_by_default(variant.origins()) {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "generated Variant activation does not match the initial activation policy"
                    .to_owned(),
            ));
        }
        if variant.origins().contains(&OriginOfVariant::DefaultGame) {
            default_variants.push(variant);
        }
    }

    if default_variants.len() > 1 {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "a Prototype catalogue cannot contain more than one default-game Variant".to_owned(),
        ));
    }

    if let Some(default_variant) = default_variants.first() {
        let expected_fingerprint = FingerprintOfConfiguration::from_options_in_effect(
            &catalogue.inspection.default_options_in_effect,
        );
        if default_variant.fingerprint() != &expected_fingerprint {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "the default-game origin is attached to a Variant with different options in effect"
                    .to_owned(),
            ));
        }
    } else if !catalogue
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.code == "DEFAULT_CONFIGURATION_NOT_IN_CARTESIAN_PRODUCT")
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "the generated catalogue has no default-game Variant and no diagnostic explaining why"
                .to_owned(),
        ));
    }

    Ok(())
}

/// Updates only designer-authored Variant annotations. The compiled configuration,
/// identity, and provenance columns are protected by the SQLite immutability trigger.
pub async fn update_annotations_of_variant(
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
    .map_err(|error| match error {
        sqlx::Error::Database(database_error) if database_error.is_unique_violation() => {
            ErrorOfVariantPersistence::DuplicateNameOfVariant
        }
        other => ErrorOfVariantPersistence::Storage(other),
    })?;

    if result.rows_affected() == 0 {
        let variant_exists = sqlx::query_scalar::<_, i64>(
            "SELECT EXISTS(SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?)",
        )
        .bind(id_of_variant.to_string())
        .bind(id_of_prototype.to_string())
        .fetch_one(database)
        .await?;

        if variant_exists == 0 {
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

/// Applies a staged set of activation changes in one SQLite transaction.
/// Every Variant must belong to the requested Prototype, and duplicate IDs are
/// rejected before commit. Compiled Variant records are never modified.
pub async fn update_activations_of_variants(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    updates: &[ChangeOfActivationOfVariant],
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
        let activation_row_exists = sqlx::query_scalar::<_, i64>(
            "SELECT EXISTS(\
                SELECT 1 FROM activation_of_variant AS activation \
                INNER JOIN variants_of_prototype AS variant ON variant.id = activation.id_of_variant \
                WHERE activation.id_of_variant = ? AND variant.id_of_prototype = ?\
            )",
        )
        .bind(update.id_of_variant.to_string())
        .bind(id_of_prototype.to_string())
        .fetch_one(&mut *transaction)
        .await?;

        if activation_row_exists == 0 {
            let variant_exists = sqlx::query_scalar::<_, i64>(
                "SELECT EXISTS(SELECT 1 FROM variants_of_prototype WHERE id = ? AND id_of_prototype = ?)",
            )
            .bind(update.id_of_variant.to_string())
            .bind(id_of_prototype.to_string())
            .fetch_one(&mut *transaction)
            .await?;

            if variant_exists == 0 {
                return Err(ErrorOfVariantPersistence::VariantNotFound);
            }

            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "Variant activation row is missing".to_owned(),
            ));
        }

        sqlx::query("UPDATE activation_of_variant SET is_active = ? WHERE id_of_variant = ?")
            .bind(if update.is_active { 1_i64 } else { 0_i64 })
            .bind(update.id_of_variant.to_string())
            .execute(&mut *transaction)
            .await?;
    }

    transaction.commit().await?;
    Ok(())
}

/// Convenience wrapper for callers that intentionally change one Variant.
pub async fn update_activation_of_variant(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
    id_of_variant: IdOfVariant,
    is_active: bool,
) -> Result<(), ErrorOfVariantPersistence> {
    update_activations_of_variants(
        database,
        id_of_prototype,
        &[ChangeOfActivationOfVariant {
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
) -> Result<CatalogueFromStorage, ErrorOfVariantPersistence> {
    let row = sqlx::query_as::<_, RowOfCatalogue>(
        "SELECT id_of_prototype, json_of_inspection, count_of_candidates, \
         count_of_successful_candidates, count_of_failed_candidates, version_of_fingerprint_algorithm \
         FROM catalogues_of_variants_of_prototype WHERE id_of_prototype = ?",
    )
    .bind(id_of_prototype.to_string())
    .fetch_optional(database)
    .await?
    .ok_or(ErrorOfVariantPersistence::CatalogueOfVariantsNotFound)?;

    if row.version_of_fingerprint_algorithm != VERSION_OF_CONFIGURATION_FINGERPRINT {
        return Err(ErrorOfVariantPersistence::UnsupportedVersionOfFingerprint(
            row.version_of_fingerprint_algorithm,
        ));
    }

    let stored_id_of_prototype = parse_prototype_id(&row.id_of_prototype)?;
    if stored_id_of_prototype != id_of_prototype {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "catalogue Prototype identifier does not match the requested identifier".to_owned(),
        ));
    }

    let inspection: DtoOfInspectionOfGame = serde_json::from_str(&row.json_of_inspection)?;
    let mut variants = load_variants(database, id_of_prototype).await?;
    let count_of_candidates = from_database_count(row.count_of_candidates, "count_of_candidates")?;
    let count_of_successful_candidates = from_database_count(
        row.count_of_successful_candidates,
        "count_of_successful_candidates",
    )?;
    let count_of_failed_candidates =
        from_database_count(row.count_of_failed_candidates, "count_of_failed_candidates")?;

    if variants.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "a persisted Prototype catalogue must contain at least one successfully compiled Variant".to_owned(),
        ));
    }
    let mut stored_keys_of_name = HashSet::new();
    for variant in &variants {
        if let Some(name) = variant.name()
            && !stored_keys_of_name.insert(key_of_canonical_name(name.as_ref()))
        {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "sibling Variants in a Prototype must have unique names".to_owned(),
            ));
        }
    }
    let count_of_unique_variants = u32::try_from(variants.len()).map_err(|_| {
        ErrorOfVariantPersistence::InvalidStoredData(
            "unique Variant count exceeds the supported 32-bit counter range".to_owned(),
        )
    })?;
    if count_of_unique_variants > count_of_successful_candidates {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "the number of unique Variants exceeds the number of successful compilation candidates"
                .to_owned(),
        ));
    }
    if count_of_successful_candidates.checked_add(count_of_failed_candidates)
        != Some(count_of_candidates)
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored candidate counters are inconsistent".to_owned(),
        ));
    }

    let diagnostics = load_diagnostics(database, id_of_prototype).await?;
    let default_variants = variants
        .iter()
        .filter(|variant| variant.origins().contains(&OriginOfVariant::DefaultGame))
        .collect::<Vec<_>>();
    if default_variants.len() > 1 {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "a Prototype catalogue cannot contain more than one default-game Variant".to_owned(),
        ));
    }
    if let Some(default_variant) = default_variants.first() {
        let expected_fingerprint = FingerprintOfConfiguration::from_options_in_effect(
            &inspection.default_options_in_effect,
        );
        if default_variant.fingerprint() != &expected_fingerprint {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "the default-game origin is attached to a Variant with different options in effect"
                    .to_owned(),
            ));
        }
    } else if !diagnostics
        .iter()
        .any(|diagnostic| diagnostic.code == "DEFAULT_CONFIGURATION_NOT_IN_CARTESIAN_PRODUCT")
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "the catalogue has no default-game Variant and no diagnostic explaining why".to_owned(),
        ));
    }

    variants.sort_by_key(|variant| {
        (
            variant.primary_origin().key_of_precedence(),
            variant.fingerprint().to_string(),
        )
    });
    Ok(CatalogueFromStorage {
        id_of_prototype,
        inspection,
        variants,
        diagnostics,
        count_of_candidates,
        count_of_successful_candidates,
        count_of_failed_candidates,
    })
}

async fn load_variants(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<Variant>, ErrorOfVariantPersistence> {
    let rows = sqlx::query_as::<_, RowOfVariant>(
        "SELECT v.id, v.id_of_prototype, v.name, v.key_of_name, v.notes, v.fingerprint, \
         v.version_of_fingerprint, v.json_of_options_in_effect, v.json_of_primary_origin, \
         v.json_of_metadata_of_game, a.is_active \
         FROM variants_of_prototype v \
         LEFT JOIN activation_of_variant a ON a.id_of_variant = v.id \
         WHERE v.id_of_prototype = ? ORDER BY v.key_of_name IS NULL, v.key_of_name, v.id",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;

    let origin_rows = sqlx::query_as::<_, RowOfOrigin>(
        "SELECT o.id_of_variant, o.ordinal, o.kind_of_origin, o.json_of_origin \
         FROM origins_of_variant o \
         INNER JOIN variants_of_prototype v ON v.id = o.id_of_variant \
         WHERE v.id_of_prototype = ? ORDER BY o.id_of_variant, o.ordinal",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;

    let mut origins_by_variant = HashMap::<String, Vec<OriginOfVariant>>::new();
    for row in origin_rows {
        let origin: OriginOfVariant = serde_json::from_str(&row.json_of_origin)?;
        if kind_of_origin(&origin) != row.kind_of_origin {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "Variant origin kind does not match its serialized provenance".to_owned(),
            ));
        }
        let origins = origins_by_variant.entry(row.id_of_variant).or_default();
        let expected_ordinal = i64::try_from(origins.len()).map_err(|_| {
            ErrorOfVariantPersistence::InvalidStoredData(
                "stored Variant provenance exceeds SQLite's integer range".to_owned(),
            )
        })?;
        if row.ordinal != expected_ordinal {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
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
    origins_by_variant: &mut HashMap<String, Vec<OriginOfVariant>>,
) -> Result<Variant, ErrorOfVariantPersistence> {
    if row.version_of_fingerprint != VERSION_OF_CONFIGURATION_FINGERPRINT {
        return Err(ErrorOfVariantPersistence::UnsupportedVersionOfFingerprint(
            row.version_of_fingerprint,
        ));
    }

    let id_of_variant = row.id.parse::<IdOfVariant>().map_err(|error| {
        ErrorOfVariantPersistence::InvalidStoredData(format!("invalid Variant identifier: {error}"))
    })?;
    let id_of_prototype = parse_prototype_id(&row.id_of_prototype)?;
    let stored_name = row.name;
    let key_of_name = row.key_of_name;
    let options_in_effect: Vec<String> = serde_json::from_str(&row.json_of_options_in_effect)?;
    let stored_primary_origin: OriginOfVariant = serde_json::from_str(&row.json_of_primary_origin)?;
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

    let origins = origins_by_variant.remove(&row.id).ok_or_else(|| {
        ErrorOfVariantPersistence::InvalidStoredData(
            "Variant provenance rows are missing".to_owned(),
        )
    })?;

    let stored_origins = origins.clone();
    let variant = Variant::reconstitute(
        id_of_variant,
        AttributesOfVariant {
            id_of_prototype,
            name: stored_name.clone(),
            notes: row.notes,
            options_in_effect,
            origins,
            metadata_of_game,
            is_active,
        },
    )
    .map_err(|error| ErrorOfVariantPersistence::InvalidStoredData(error.to_string()))?;

    if variant.origins() != stored_origins {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored Variant provenance is not deduplicated and ordered by precedence".to_owned(),
        ));
    }
    if variant.name().map(|name| name.as_ref()) != stored_name.as_deref() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored Variant name is not normalized".to_owned(),
        ));
    }
    let expected_key_of_name = stored_name.as_deref().map(key_of_canonical_name);
    if expected_key_of_name != key_of_name {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored Variant name key does not match its optional name".to_owned(),
        ));
    }
    if variant.fingerprint().as_ref() != row.fingerprint.as_str() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored Variant fingerprint does not match its options in effect".to_owned(),
        ));
    }
    if variant.primary_origin() != &stored_primary_origin {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "stored Variant primary origin does not match its ordered provenance".to_owned(),
        ));
    }

    Ok(variant)
}

async fn load_diagnostics(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<Vec<DiagnosticOfVariantCatalogue>, ErrorOfVariantPersistence> {
    let rows = sqlx::query_as::<_, RowOfDiagnostic>(
        "SELECT severity, code, message, details, json_of_options_of_request, json_of_origins \
         FROM diagnostics_of_variant WHERE id_of_prototype = ? ORDER BY id_of_diagnostic",
    )
    .bind(id_of_prototype.to_string())
    .fetch_all(database)
    .await?;

    rows.into_iter()
        .map(|row| {
            let severity = match row.severity.as_str() {
                "warning" => SeverityOfDiagnosticOfVariantCatalogue::Warning,
                "error" => SeverityOfDiagnosticOfVariantCatalogue::Error,
                other => {
                    return Err(ErrorOfVariantPersistence::InvalidStoredData(format!(
                        "unknown Variant diagnostic severity '{other}'"
                    )));
                }
            };
            Ok(DiagnosticOfVariantCatalogue {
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

fn serialize_origin(
    origin: &OriginOfVariant,
) -> Result<(&'static str, String), ErrorOfVariantPersistence> {
    Ok((kind_of_origin(origin), serde_json::to_string(origin)?))
}

fn kind_of_origin(origin: &OriginOfVariant) -> &'static str {
    match origin {
        OriginOfVariant::DefaultGame => "defaultGame",
        OriginOfVariant::Ruleset { .. } => "ruleset",
        OriginOfVariant::CartesianCombination { .. } => "cartesianCombination",
    }
}

fn severity_for_database(severity: SeverityOfDiagnosticOfVariantCatalogue) -> &'static str {
    match severity {
        SeverityOfDiagnosticOfVariantCatalogue::Warning => "warning",
        SeverityOfDiagnosticOfVariantCatalogue::Error => "error",
    }
}

fn parse_prototype_id(value: &str) -> Result<IdOfPrototype, ErrorOfVariantPersistence> {
    value.parse::<IdOfPrototype>().map_err(|error| {
        ErrorOfVariantPersistence::InvalidStoredData(format!(
            "invalid Prototype identifier: {error}"
        ))
    })
}

fn to_database_catalogue_count(value: u32) -> i64 {
    i64::from(value)
}

fn to_database_ordinal(value: usize) -> Result<i64, ErrorOfVariantPersistence> {
    i64::try_from(value).map_err(|_| {
        ErrorOfVariantPersistence::InvalidStoredData(
            "Variant origin ordinal exceeds SQLite's integer range".to_owned(),
        )
    })
}

fn from_database_count(value: i64, field: &str) -> Result<u32, ErrorOfVariantPersistence> {
    u32::try_from(value).map_err(|_| {
        ErrorOfVariantPersistence::InvalidStoredData(format!(
            "stored {field} is negative or exceeds the supported 32-bit counter range"
        ))
    })
}
