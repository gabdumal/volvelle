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
