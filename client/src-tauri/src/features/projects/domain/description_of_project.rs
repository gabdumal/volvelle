use nutype::nutype;
use thiserror::Error;

use crate::shared::domain::text::{exceeds_grapheme_limit, grapheme_limit_error_message};

use crate::features::projects::DEFINITIONS_OF_PROJECT;

/// A validated project description.
///
/// Unlike a project name, a description is not trimmed: whitespace and
/// line breaks are meaningful content. An empty description is valid.
#[nutype(
    validate(with = validate_description_of_project, error = DescriptionOfProjectError),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct DescriptionOfProject(String);

fn validate_description_of_project(value: &str) -> Result<(), DescriptionOfProjectError> {
    if exceeds_grapheme_limit(
        value,
        DEFINITIONS_OF_PROJECT
            .entity
            .fields
            .description
            .max_graphemes,
    ) {
        return Err(DescriptionOfProjectError::TooLong {
            max_graphemes: DEFINITIONS_OF_PROJECT
                .entity
                .fields
                .description
                .max_graphemes,
        });
    }

    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum DescriptionOfProjectError {
    #[error(
        "{}",
        grapheme_limit_error_message(
            DEFINITIONS_OF_PROJECT.entity.name.singular,
            DEFINITIONS_OF_PROJECT.entity.fields.description.name,
            *(.max_graphemes),
        )
    )]
    TooLong { max_graphemes: usize },
}

#[cfg(test)]
mod tests {
    use super::{DEFINITIONS_OF_PROJECT, DescriptionOfProject, DescriptionOfProjectError};

    #[test]
    fn allows_an_empty_description() {
        let description = DescriptionOfProject::try_new("").expect("empty description is valid");

        assert_eq!(description.as_ref(), "");
    }

    #[test]
    fn preserves_whitespace_and_line_breaks() {
        let value = "  First line\n  Second line  ";
        let description = DescriptionOfProject::try_new(value).expect("valid description");

        assert_eq!(description.as_ref(), value);
    }

    #[test]
    fn accepts_description_at_maximum_grapheme_length() {
        let value = "a".repeat(
            DEFINITIONS_OF_PROJECT
                .entity
                .fields
                .description
                .max_graphemes,
        );

        assert!(DescriptionOfProject::try_new(value).is_ok());
    }

    #[test]
    fn rejects_description_over_maximum_grapheme_length() {
        let value = "a".repeat(
            DEFINITIONS_OF_PROJECT
                .entity
                .fields
                .description
                .max_graphemes
                + 1,
        );

        assert_eq!(
            DescriptionOfProject::try_new(value),
            Err(DescriptionOfProjectError::TooLong {
                max_graphemes: DEFINITIONS_OF_PROJECT
                    .entity
                    .fields
                    .description
                    .max_graphemes,
            })
        );
    }

    #[test]
    fn counts_combining_sequences_as_one_character() {
        let value = "e\u{301}".repeat(
            DEFINITIONS_OF_PROJECT
                .entity
                .fields
                .description
                .max_graphemes,
        );

        assert!(DescriptionOfProject::try_new(value).is_ok());
    }
}
