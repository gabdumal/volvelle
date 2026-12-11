use serde::Serialize;
use specta::Type;
use thiserror::Error;

use super::names::NAMES_OF_VARIANT;

use crate::{
    features::prototypes::{errors::ERROR_CODES_OF_PROTOTYPE, names::NAMES_OF_PROTOTYPE},
    shared::{
        domain::text::{ErrorOfName, ErrorOfNotes},
        messages::{
            message_of_entity_was_not_found, message_of_entity_was_not_found_in_scope,
            message_of_invalid_identifier, message_of_name_is_duplicate,
            message_of_name_is_required, message_of_name_is_too_long,
            message_of_notes_are_too_long, message_of_storage_error,
        },
    },
};

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ErrorOfVariant {
    #[error("Name is required.")]
    RequiredName,
    #[error("Name cannot exceed {maximum_graphemes} graphemes.")]
    NameTooLong { maximum_graphemes: usize },
    #[error("Notes cannot exceed {maximum_graphemes} graphemes.")]
    NotesTooLong { maximum_graphemes: usize },
    #[error("A variant cannot select more than one item from the same option.")]
    DuplicateOptionSelection,
    #[error("A variant cannot have more than one association to the same origin definition.")]
    DuplicateOriginDefinitionAttribution,
}

impl From<ErrorOfName> for ErrorOfVariant {
    fn from(error: ErrorOfName) -> Self {
        match error {
            ErrorOfName::RequiredName => Self::RequiredName,
            ErrorOfName::NameTooLong { maximum_graphemes } => {
                Self::NameTooLong { maximum_graphemes }
            }
        }
    }
}

impl From<ErrorOfNotes> for ErrorOfVariant {
    fn from(error: ErrorOfNotes) -> Self {
        match error {
            ErrorOfNotes::NotesTooLong { maximum_graphemes } => {
                Self::NotesTooLong { maximum_graphemes }
            }
        }
    }
}

/// Stable string values exposed to TypeScript as a readonly constant object.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ErrorCodesOfVariant {
    pub invalid_id_of_prototype: &'static str,
    pub invalid_id_of_variant: &'static str,
    pub variant_not_found: &'static str,
    pub name_is_required: &'static str,
    pub name_is_too_long: &'static str,
    pub name_is_duplicate: &'static str,
    pub notes_are_too_long: &'static str,
    pub invalid_update_of_activation: &'static str,
    pub invalid_option_configuration: &'static str,
    pub compilation_failed: &'static str,
    pub simulation_coordinator_error: &'static str,
    pub storage_error: &'static str,
}

pub const ERROR_CODES_OF_VARIANT: ErrorCodesOfVariant = ErrorCodesOfVariant {
    invalid_id_of_prototype: "INVALID_ID_OF_PROTOTYPE",
    invalid_id_of_variant: "INVALID_ID_OF_VARIANT",
    variant_not_found: "VARIANT_NOT_FOUND",
    name_is_required: "NAME_IS_REQUIRED",
    name_is_too_long: "NAME_IS_TOO_LONG",
    name_is_duplicate: "NAME_IS_DUPLICATE",
    notes_are_too_long: "NOTES_ARE_TOO_LONG",
    invalid_update_of_activation: "INVALID_UPDATE_OF_ACTIVATION",
    invalid_option_configuration: "INVALID_OPTION_CONFIGURATION",
    compilation_failed: "VARIANT_COMPILATION_FAILED",
    simulation_coordinator_error: "SIMULATION_COORDINATOR_ERROR",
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
    pub fn invalid_id_of_prototype() -> Self {
        Self::new(
            ERROR_CODES_OF_VARIANT.invalid_id_of_prototype,
            &message_of_invalid_identifier(NAMES_OF_PROTOTYPE),
            None,
        )
    }

    pub fn invalid_id_of_variant() -> Self {
        Self::new(
            ERROR_CODES_OF_VARIANT.invalid_id_of_variant,
            &message_of_invalid_identifier(NAMES_OF_VARIANT),
            None,
        )
    }

    pub fn simulation_coordinator_failure(reason: impl std::fmt::Display) -> Self {
        tracing::error!(%reason, "Could not tear down simulations before deleting variant");
        Self::new(
            ERROR_CODES_OF_VARIANT.simulation_coordinator_error,
            "One or more simulations could not be torn down. The variant was not deleted.",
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
            ErrorOfVariantPersistence::PrototypeNotFound => Self::new(
                ERROR_CODES_OF_PROTOTYPE.prototype_not_found,
                &message_of_entity_was_not_found(NAMES_OF_PROTOTYPE),
                None,
            ),
            ErrorOfVariantPersistence::VariantNotFound => Self::new(
                ERROR_CODES_OF_VARIANT.variant_not_found,
                &message_of_entity_was_not_found_in_scope(NAMES_OF_VARIANT, NAMES_OF_PROTOTYPE),
                None,
            ),
            ErrorOfVariantPersistence::DuplicateNameOfVariant => Self::new(
                ERROR_CODES_OF_VARIANT.name_is_duplicate,
                &message_of_name_is_duplicate(NAMES_OF_VARIANT, Some(NAMES_OF_PROTOTYPE)),
                Some(FieldOfVariant::Name),
            ),
            ErrorOfVariantPersistence::InvalidOptionSelection(message) => Self::new(
                ERROR_CODES_OF_VARIANT.invalid_option_configuration,
                &message,
                None,
            ),
            ErrorOfVariantPersistence::CompilationFailure(message) => {
                Self::new(ERROR_CODES_OF_VARIANT.compilation_failed, &message, None)
            }
            ErrorOfVariantPersistence::DuplicateUpdateOfActivation => Self::new(
                ERROR_CODES_OF_VARIANT.invalid_update_of_activation,
                "An activation update contains the same variant more than once.",
                None,
            ),
            ErrorOfVariantPersistence::SimulationsRequireTeardown => Self::new(
                ERROR_CODES_OF_VARIANT.simulation_coordinator_error,
                "One or more simulations must finish teardown before deleting this variant.",
                None,
            ),
            ErrorOfVariantPersistence::InvalidAnnotations(error) => match error {
                ErrorOfVariant::RequiredName => Self::new(
                    ERROR_CODES_OF_VARIANT.name_is_required,
                    &message_of_name_is_required(NAMES_OF_VARIANT),
                    Some(FieldOfVariant::Name),
                ),
                ErrorOfVariant::NameTooLong { maximum_graphemes } => Self::new(
                    ERROR_CODES_OF_VARIANT.name_is_too_long,
                    &message_of_name_is_too_long(NAMES_OF_VARIANT, maximum_graphemes),
                    Some(FieldOfVariant::Name),
                ),
                ErrorOfVariant::NotesTooLong { maximum_graphemes } => Self::new(
                    ERROR_CODES_OF_VARIANT.notes_are_too_long,
                    &message_of_notes_are_too_long(NAMES_OF_VARIANT, maximum_graphemes),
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
            &message_of_storage_error(NAMES_OF_VARIANT),
            None,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::{CommandErrorOfVariant, ErrorOfVariant};
    use crate::features::{
        prototypes::errors::ERROR_CODES_OF_PROTOTYPE,
        variants::persistence::ErrorOfVariantPersistence,
    };

    #[test]
    fn maps_a_missing_prototype_to_the_shared_prototype_error_code() {
        let error = CommandErrorOfVariant::from(ErrorOfVariantPersistence::PrototypeNotFound);

        assert_eq!(error.code, ERROR_CODES_OF_PROTOTYPE.prototype_not_found);
    }

    #[test]
    fn uses_sentence_case_for_entity_names_in_domain_errors() {
        assert_eq!(
            ErrorOfVariant::DuplicateOptionSelection.to_string(),
            "A variant cannot select more than one item from the same option."
        );
    }
}
