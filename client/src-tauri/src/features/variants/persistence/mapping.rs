use sqlx::FromRow;

use crate::{
    features::variants::{
        fingerprint::VERSION_OF_CONFIGURATION_FINGERPRINT,
        inspection::{
            InspectionOfPrototype, KindOfOriginDefinition, OptionSelection, OriginOfVariant,
            SelectionModeOfOriginDefinition,
        },
        model::{AttributesOfVariant, Variant},
    },
    shared::domain::{
        canonical_name::key_of_canonical_name,
        ids::{IdOfPrototype, IdOfVariant},
    },
};

use super::ErrorOfVariantPersistence;

#[derive(Debug, FromRow)]
pub(super) struct RowOfVariant {
    pub(super) id: String,
    pub(super) id_of_prototype: String,
    pub(super) name: Option<String>,
    pub(super) key_of_name: Option<String>,
    pub(super) notes: String,
    pub(super) fingerprint: String,
    pub(super) version_of_fingerprint: i64,
    pub(super) is_active: Option<i64>,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfOption {
    pub(super) id: String,
    pub(super) id_of_prototype: String,
    pub(super) name: String,
    pub(super) declaration_order: i64,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfOptionItem {
    pub(super) id: String,
    pub(super) id_of_option: String,
    pub(super) name: String,
    pub(super) description: Option<String>,
    pub(super) declaration_order: i64,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfOriginDefinition {
    pub(super) id: String,
    pub(super) id_of_prototype: String,
    pub(super) kind: String,
    pub(super) display_name: String,
    pub(super) declaration_order: i64,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfOptionDefinitionOfOrigin {
    pub(super) id_of_origin_definition: String,
    pub(super) id_of_option: String,
    pub(super) selection_mode: String,
    pub(super) id_of_base_item: String,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfAllowedItemOfOrigin {
    pub(super) id_of_origin_definition: String,
    pub(super) id_of_option: String,
    pub(super) id_of_option_item: String,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfOptionSelectionOfVariant {
    pub(super) id_of_variant: String,
    pub(super) id_of_option: String,
    pub(super) id_of_option_item: String,
}

#[derive(Debug, FromRow)]
pub(super) struct RowOfOriginOfVariant {
    pub(super) id_of_variant: String,
    pub(super) id_of_origin_definition: String,
    pub(super) kind: String,
    pub(super) display_name: String,
}

pub(super) fn variant_from_row(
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

pub(super) fn kind_for_database(kind: KindOfOriginDefinition) -> &'static str {
    match kind {
        KindOfOriginDefinition::DefaultGame => "defaultGame",
        KindOfOriginDefinition::Ruleset => "ruleset",
    }
}

pub(super) fn parse_u32(value: i64, field: &str) -> Result<u32, ErrorOfVariantPersistence> {
    u32::try_from(value).map_err(|_| {
        ErrorOfVariantPersistence::InvalidStoredData(format!(
            "{field} must be a nonnegative 32-bit integer"
        ))
    })
}

pub(super) fn parse_selection_mode(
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

pub(super) fn parse_origin_kind(
    value: &str,
) -> Result<KindOfOriginDefinition, ErrorOfVariantPersistence> {
    match value {
        "defaultGame" => Ok(KindOfOriginDefinition::DefaultGame),
        "ruleset" => Ok(KindOfOriginDefinition::Ruleset),
        other => Err(ErrorOfVariantPersistence::InvalidStoredData(format!(
            "unknown Origin kind '{other}'"
        ))),
    }
}

pub(super) fn selection_mode_for_database(mode: SelectionModeOfOriginDefinition) -> &'static str {
    match mode {
        SelectionModeOfOriginDefinition::Fixed => "fixed",
        SelectionModeOfOriginDefinition::Variation => "variation",
    }
}

pub(super) fn parse_id<T>(value: &str, field: &str) -> Result<T, ErrorOfVariantPersistence>
where
    T: std::str::FromStr,
    T::Err: std::fmt::Display,
{
    value.parse::<T>().map_err(|error| {
        ErrorOfVariantPersistence::InvalidStoredData(format!("invalid {field} identifier: {error}"))
    })
}

pub(super) fn map_write_error(error: sqlx::Error) -> ErrorOfVariantPersistence {
    const UNIQUE_CONSTRAINT_OF_VARIANT_NAME: &str = "UNIQUE constraint failed: variants_of_prototype.id_of_prototype, variants_of_prototype.key_of_name";
    const UNIQUE_CONSTRAINT_OF_VARIANT_FINGERPRINT: &str = "UNIQUE constraint failed: variants_of_prototype.id_of_prototype, variants_of_prototype.fingerprint";

    if let Some(database_error) = error.as_database_error() {
        if database_error.is_unique_violation() {
            if database_error.message() == UNIQUE_CONSTRAINT_OF_VARIANT_NAME {
                return ErrorOfVariantPersistence::DuplicateNameOfVariant;
            }
            if database_error.message() == UNIQUE_CONSTRAINT_OF_VARIANT_FINGERPRINT {
                return ErrorOfVariantPersistence::FingerprintCollision;
            }
        }
        if database_error.is_foreign_key_violation() {
            return ErrorOfVariantPersistence::InvalidRelationshipOfPrototype;
        }
    }
    ErrorOfVariantPersistence::Storage(error)
}
