use std::fmt::Display;

use serde::Serialize;
use specta::Type;

use crate::{
    features::{
        projects::{application::ports::RepositoryErrorOfProject, domain::NAMES_OF_PROJECT},
        prototypes::{
            application::{errors::ApplicationErrorOfPrototype, ports::RepositoryErrorOfPrototype},
            domain::{
                ErrorOfDescriptionOfPrototype, ErrorOfNameOfPrototype, ErrorOfPrototype,
                NAMES_OF_PROTOTYPE,
            },
        },
    },
    shared::domain::text::KindOfValidationErrorOfName,
};

use super::dto::FieldOfPrototype;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub struct CommandErrorCodesOfPrototype {
    pub invalid_id_of_prototype: &'static str,
    pub invalid_id_of_project: &'static str,
    pub prototype_not_found: &'static str,
    pub project_not_found: &'static str,
    pub name_of_prototype_required: &'static str,
    pub name_of_prototype_too_long: &'static str,
    pub description_of_prototype_too_long: &'static str,
    pub name_of_prototype_already_exists: &'static str,
    pub storage_error: &'static str,
}

pub const COMMAND_ERROR_CODES_OF_PROTOTYPE: CommandErrorCodesOfPrototype =
    CommandErrorCodesOfPrototype {
        invalid_id_of_prototype: "INVALID_ID_OF_PROTOTYPE",
        invalid_id_of_project: "INVALID_ID_OF_PROJECT",
        prototype_not_found: "PROTOTYPE_NOT_FOUND",
        project_not_found: "PROJECT_NOT_FOUND",
        name_of_prototype_required: "NAME_OF_PROTOTYPE_REQUIRED",
        name_of_prototype_too_long: "NAME_OF_PROTOTYPE_TOO_LONG",
        description_of_prototype_too_long: "DESCRIPTION_OF_PROTOTYPE_TOO_LONG",
        name_of_prototype_already_exists: "NAME_OF_PROTOTYPE_ALREADY_EXISTS",
        storage_error: "STORAGE_ERROR",
    };

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommandErrorOfPrototype {
    pub code: String,
    pub message: String,
    pub field: Option<String>,
}

impl CommandErrorOfPrototype {
    pub fn invalid_id_of_prototype() -> Self {
        Self::new(
            COMMAND_ERROR_CODES_OF_PROTOTYPE.invalid_id_of_prototype,
            format!(
                "The identifier of the {entity_name} is invalid.",
                entity_name = NAMES_OF_PROTOTYPE.singular
            ),
            None,
        )
    }

    pub fn invalid_id_of_project() -> Self {
        Self::new(
            COMMAND_ERROR_CODES_OF_PROTOTYPE.invalid_id_of_project,
            format!(
                "The identifier of the {entity_name} is invalid.",
                entity_name = NAMES_OF_PROJECT.singular
            ),
            None,
        )
    }

    fn new(code: &str, message: impl Into<String>, field: Option<FieldOfPrototype>) -> Self {
        Self {
            code: code.to_owned(),
            message: message.into(),
            field: field.map(|value| value.as_str().to_owned()),
        }
    }

    fn error_of_field(code: &str, message: impl Display, field: FieldOfPrototype) -> Self {
        Self::new(code, message.to_string(), Some(field))
    }

    fn from_error_of_name_of_prototype(error: ErrorOfNameOfPrototype) -> Self {
        let code = match error.kind() {
            KindOfValidationErrorOfName::Empty => {
                COMMAND_ERROR_CODES_OF_PROTOTYPE.name_of_prototype_required
            }
            KindOfValidationErrorOfName::TooLong { .. } => {
                COMMAND_ERROR_CODES_OF_PROTOTYPE.name_of_prototype_too_long
            }
        };

        Self::error_of_field(code, error, FieldOfPrototype::Name)
    }

    fn from_error_of_description_of_prototype(error: ErrorOfDescriptionOfPrototype) -> Self {
        Self::error_of_field(
            COMMAND_ERROR_CODES_OF_PROTOTYPE.description_of_prototype_too_long,
            error,
            FieldOfPrototype::Description,
        )
    }

    fn storage_error() -> Self {
        Self::new(
            COMMAND_ERROR_CODES_OF_PROTOTYPE.storage_error,
            format!(
                "The {entity_name} operation could not be completed because of a storage error.",
                entity_name = NAMES_OF_PROTOTYPE.singular
            ),
            None,
        )
    }
}

impl From<ApplicationErrorOfPrototype> for CommandErrorOfPrototype {
    fn from(error: ApplicationErrorOfPrototype) -> Self {
        match error {
            ApplicationErrorOfPrototype::InvalidPrototype(ErrorOfPrototype::InvalidName(error)) => {
                Self::from_error_of_name_of_prototype(error)
            }
            ApplicationErrorOfPrototype::InvalidPrototype(
                ErrorOfPrototype::InvalidDescription(error),
            ) => Self::from_error_of_description_of_prototype(error),
            error @ ApplicationErrorOfPrototype::DuplicateName => Self::error_of_field(
                COMMAND_ERROR_CODES_OF_PROTOTYPE.name_of_prototype_already_exists,
                error,
                FieldOfPrototype::Name,
            ),
            error @ ApplicationErrorOfPrototype::ProjectNotFound(_) => Self::new(
                COMMAND_ERROR_CODES_OF_PROTOTYPE.project_not_found,
                error.to_string(),
                None,
            ),
            error @ ApplicationErrorOfPrototype::NotFound(_) => Self::new(
                COMMAND_ERROR_CODES_OF_PROTOTYPE.prototype_not_found,
                error.to_string(),
                None,
            ),
            ApplicationErrorOfPrototype::ProjectRepository(repository_error) => {
                log_project_repository_error(&repository_error);
                Self::storage_error()
            }
            ApplicationErrorOfPrototype::Repository(repository_error) => {
                log_prototype_repository_error(&repository_error);
                Self::storage_error()
            }
        }
    }
}

fn log_project_repository_error(error: &RepositoryErrorOfProject) {
    eprintln!("The project repository operation failed: {error}");
}

fn log_prototype_repository_error(error: &RepositoryErrorOfPrototype) {
    eprintln!(
        "The {entity_name} repository operation failed: {error}",
        entity_name = NAMES_OF_PROTOTYPE.singular
    );
}

#[cfg(test)]
mod tests {
    use crate::features::{
        projects::{
            application::ports::{RepositoryErrorOfProject, RepositoryOperationOfProject},
            domain::IdOfProject,
        },
        prototypes::{
            application::{
                errors::ApplicationErrorOfPrototype,
                ports::{RepositoryErrorOfPrototype, RepositoryOperationOfPrototype},
            },
            domain::{
                ErrorOfDescriptionOfPrototype, ErrorOfNameOfPrototype, ErrorOfPrototype,
                IdOfPrototype, RULES_OF_PROTOTYPE,
            },
        },
    };

    use super::{COMMAND_ERROR_CODES_OF_PROTOTYPE, CommandErrorOfPrototype, FieldOfPrototype};

    #[test]
    fn maps_an_empty_name_to_the_required_name_field_error() {
        let error = CommandErrorOfPrototype::from(ApplicationErrorOfPrototype::InvalidPrototype(
            ErrorOfPrototype::InvalidName(ErrorOfNameOfPrototype::empty()),
        ));

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.name_of_prototype_required
        );
        assert_eq!(
            error.message,
            "The name field of the prototype must not be empty."
        );
        assert_eq!(error.field, Some("name".to_owned()));
    }

    #[test]
    fn maps_an_overlong_name_to_the_name_field_error() {
        let error = CommandErrorOfPrototype::from(ApplicationErrorOfPrototype::InvalidPrototype(
            ErrorOfPrototype::InvalidName(ErrorOfNameOfPrototype::too_long(
                RULES_OF_PROTOTYPE.name.max_graphemes,
            )),
        ));

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.name_of_prototype_too_long
        );
        assert_eq!(
            error.message,
            format!(
                "The name field of the prototype must not exceed {} characters.",
                RULES_OF_PROTOTYPE.name.max_graphemes
            )
        );
        assert_eq!(error.field, Some("name".to_owned()));
    }

    #[test]
    fn maps_an_overlong_description_to_the_description_field_error() {
        let error = CommandErrorOfPrototype::from(ApplicationErrorOfPrototype::InvalidPrototype(
            ErrorOfPrototype::InvalidDescription(ErrorOfDescriptionOfPrototype::too_long(
                RULES_OF_PROTOTYPE.description.max_graphemes,
            )),
        ));

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.description_of_prototype_too_long
        );
        assert_eq!(
            error.message,
            format!(
                "The description field of the prototype must not exceed {} characters.",
                RULES_OF_PROTOTYPE.description.max_graphemes
            )
        );
        assert_eq!(error.field, Some("description".to_owned()));
    }

    #[test]
    fn maps_duplicate_names_to_the_name_field_error() {
        let error = CommandErrorOfPrototype::from(ApplicationErrorOfPrototype::DuplicateName);

        assert_eq!(
            error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.name_of_prototype_already_exists
        );
        assert_eq!(
            error.message,
            "The name field of the prototype is already in use."
        );
        assert_eq!(error.field, Some("name".to_owned()));
    }

    #[test]
    fn distinguishes_missing_projects_and_prototypes() {
        let id_of_project = IdOfProject::new_v4();
        let project_error = CommandErrorOfPrototype::from(
            ApplicationErrorOfPrototype::ProjectNotFound(id_of_project),
        );
        assert_eq!(
            project_error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.project_not_found
        );
        assert_eq!(
            project_error.message,
            format!("The project with identifier {id_of_project} was not found.")
        );

        let id_of_prototype = IdOfPrototype::new_v4();
        let prototype_error =
            CommandErrorOfPrototype::from(ApplicationErrorOfPrototype::NotFound(id_of_prototype));
        assert_eq!(
            prototype_error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.prototype_not_found
        );
        assert_eq!(
            prototype_error.message,
            format!("The prototype with identifier {id_of_prototype} was not found.")
        );
    }

    #[test]
    fn formats_malformed_identifiers_with_stable_errors() {
        let id_of_project_error = CommandErrorOfPrototype::invalid_id_of_project();
        assert_eq!(
            id_of_project_error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.invalid_id_of_project
        );
        assert_eq!(
            id_of_project_error.message,
            "The identifier of the project is invalid."
        );

        let id_of_prototype_error = CommandErrorOfPrototype::invalid_id_of_prototype();
        assert_eq!(
            id_of_prototype_error.code,
            COMMAND_ERROR_CODES_OF_PROTOTYPE.invalid_id_of_prototype
        );
        assert_eq!(
            id_of_prototype_error.message,
            "The identifier of the prototype is invalid."
        );
    }

    #[test]
    fn hides_prototype_repository_diagnostics() {
        let error = CommandErrorOfPrototype::from(ApplicationErrorOfPrototype::Repository(
            RepositoryErrorOfPrototype::OperationFailed {
                operation: RepositoryOperationOfPrototype::Insert,
                message: "private database path and SQL details.".to_owned(),
            },
        ));

        assert_eq!(error.code, COMMAND_ERROR_CODES_OF_PROTOTYPE.storage_error);
        assert_eq!(
            error.message,
            "The prototype operation could not be completed because of a storage error."
        );
        assert_eq!(error.field, None);
        assert!(!error.message.contains("private database path"));
    }

    #[test]
    fn hides_parent_project_repository_diagnostics() {
        let error = CommandErrorOfPrototype::from(ApplicationErrorOfPrototype::ProjectRepository(
            RepositoryErrorOfProject::OperationFailed {
                operation: RepositoryOperationOfProject::FindById,
                message: "private database path and SQL details.".to_owned(),
            },
        ));

        assert_eq!(error.code, COMMAND_ERROR_CODES_OF_PROTOTYPE.storage_error);
        assert_eq!(
            error.message,
            "The prototype operation could not be completed because of a storage error."
        );
        assert_eq!(error.field, None);
        assert!(!error.message.contains("private database path"));
    }
}
