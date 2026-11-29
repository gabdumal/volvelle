use serde::Serialize;
use specta::Type;
use thiserror::Error;

use crate::shared::domain::text::{ErrorOfName, ErrorOfNotes};

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ErrorOfVariant {
    #[error("Name is required.")]
    NameIsRequired,
    #[error("Name cannot exceed {maximum_graphemes} graphemes.")]
    NameIsTooLong { maximum_graphemes: usize },
    #[error("Notes cannot exceed {maximum_graphemes} graphemes.")]
    NotesAreTooLong { maximum_graphemes: usize },
    #[error("A Variant must have at least one provenance origin.")]
    OriginIsRequired,
    #[error("A Variant cannot contain blank effective option selections.")]
    EffectiveOptionIsBlank,
}

impl From<ErrorOfName> for ErrorOfVariant {
    fn from(error: ErrorOfName) -> Self {
        match error {
            ErrorOfName::NameIsRequired => Self::NameIsRequired,
            ErrorOfName::NameIsTooLong { maximum_graphemes } => {
                Self::NameIsTooLong { maximum_graphemes }
            }
        }
    }
}

impl From<ErrorOfNotes> for ErrorOfVariant {
    fn from(error: ErrorOfNotes) -> Self {
        match error {
            ErrorOfNotes::NotesAreTooLong { maximum_graphemes } => {
                Self::NotesAreTooLong { maximum_graphemes }
            }
        }
    }
}

/// Stable string values exposed to TypeScript as a readonly constant object.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ErrorCodesOfVariant {
    pub prototype_id_is_invalid: &'static str,
    pub variant_id_is_invalid: &'static str,
    pub catalogue_was_not_found: &'static str,
    pub variant_was_not_found: &'static str,
    pub name_is_required: &'static str,
    pub name_is_too_long: &'static str,
    pub name_is_duplicate: &'static str,
    pub notes_are_too_long: &'static str,
    pub activation_update_is_invalid: &'static str,
    pub storage_error: &'static str,
}

pub const ERROR_CODES_OF_VARIANT: ErrorCodesOfVariant = ErrorCodesOfVariant {
    prototype_id_is_invalid: "PROTOTYPE_ID_IS_INVALID",
    variant_id_is_invalid: "VARIANT_ID_IS_INVALID",
    catalogue_was_not_found: "CATALOGUE_WAS_NOT_FOUND",
    variant_was_not_found: "VARIANT_WAS_NOT_FOUND",
    name_is_required: "NAME_IS_REQUIRED",
    name_is_too_long: "NAME_IS_TOO_LONG",
    name_is_duplicate: "NAME_IS_DUPLICATE",
    notes_are_too_long: "NOTES_ARE_TOO_LONG",
    activation_update_is_invalid: "ACTIVATION_UPDATE_IS_INVALID",
    storage_error: "STORAGE_ERROR",
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FieldOfVariant {
    Name,
    Notes,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfVariant {
    pub code: String,
    pub message: String,
    pub field: Option<FieldOfVariant>,
}

impl CommandErrorOfVariant {
    pub fn prototype_id_is_invalid() -> Self {
        Self::new(
            ERROR_CODES_OF_VARIANT.prototype_id_is_invalid,
            "The Prototype identifier is invalid.",
            None,
        )
    }

    pub fn variant_id_is_invalid() -> Self {
        Self::new(
            ERROR_CODES_OF_VARIANT.variant_id_is_invalid,
            "The Variant identifier is invalid.",
            None,
        )
    }

    fn new(code: &str, message: &str, field: Option<FieldOfVariant>) -> Self {
        Self {
            code: code.to_owned(),
            message: message.to_owned(),
            field,
        }
    }
}

impl From<super::persistence::ErrorOfVariantPersistence> for CommandErrorOfVariant {
    fn from(error: super::persistence::ErrorOfVariantPersistence) -> Self {
        use super::persistence::ErrorOfVariantPersistence;

        match error {
            ErrorOfVariantPersistence::CatalogueWasNotFound => Self::new(
                ERROR_CODES_OF_VARIANT.catalogue_was_not_found,
                "The Variant catalogue for this Prototype was not found.",
                None,
            ),
            ErrorOfVariantPersistence::VariantWasNotFound => Self::new(
                ERROR_CODES_OF_VARIANT.variant_was_not_found,
                "The requested Variant was not found in this Prototype.",
                None,
            ),
            ErrorOfVariantPersistence::DuplicateVariantName => Self::new(
                ERROR_CODES_OF_VARIANT.name_is_duplicate,
                "Another Variant in this Prototype already has that name.",
                Some(FieldOfVariant::Name),
            ),
            ErrorOfVariantPersistence::DuplicateActivationUpdate => Self::new(
                ERROR_CODES_OF_VARIANT.activation_update_is_invalid,
                "An activation update contains the same Variant more than once.",
                None,
            ),
            ErrorOfVariantPersistence::InvalidAnnotations(error) => match error {
                ErrorOfVariant::NameIsRequired => Self::new(
                    ERROR_CODES_OF_VARIANT.name_is_required,
                    "A supplied Variant name cannot be blank. Clear the name instead.",
                    Some(FieldOfVariant::Name),
                ),
                ErrorOfVariant::NameIsTooLong { maximum_graphemes } => Self::new(
                    ERROR_CODES_OF_VARIANT.name_is_too_long,
                    &format!("The Variant name cannot exceed {maximum_graphemes} graphemes."),
                    Some(FieldOfVariant::Name),
                ),
                ErrorOfVariant::NotesAreTooLong { maximum_graphemes } => Self::new(
                    ERROR_CODES_OF_VARIANT.notes_are_too_long,
                    &format!("Variant notes cannot exceed {maximum_graphemes} graphemes."),
                    Some(FieldOfVariant::Notes),
                ),
                other => {
                    tracing::error!(%other, "Variant annotation validation failed");
                    Self::storage_error()
                }
            },
            other => {
                tracing::error!(%other, "Variant persistence operation failed");
                Self::storage_error()
            }
        }
    }
}

impl CommandErrorOfVariant {
    fn storage_error() -> Self {
        Self::new(
            ERROR_CODES_OF_VARIANT.storage_error,
            "The Variant data could not be loaded or saved.",
            None,
        )
    }
}
