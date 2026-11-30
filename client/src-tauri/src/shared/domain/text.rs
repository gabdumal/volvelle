use serde::Serialize;
use specta::Type;
use thiserror::Error;
use unicode_segmentation::UnicodeSegmentation;

pub const MAX_GRAPHEMES_OF_NAME: usize = 40;
pub const MAX_GRAPHEMES_OF_NOTES: usize = 4_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RuleOfGraphemeLength {
    pub min_graphemes: usize,
    pub max_graphemes: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ErrorOfName {
    #[error("Name is required.")]
    RequiredName,
    #[error("Name cannot exceed {maximum_graphemes} graphemes.")]
    NameTooLong { maximum_graphemes: usize },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ErrorOfNotes {
    #[error("Notes cannot exceed {maximum_graphemes} graphemes.")]
    NotesTooLong { maximum_graphemes: usize },
}

pub fn count_graphemes(text: &str) -> usize {
    text.graphemes(true).count()
}

pub fn validate_name(text: &str, maximum_graphemes: usize) -> Result<(), ErrorOfName> {
    if text.trim().is_empty() {
        return Err(ErrorOfName::RequiredName);
    }

    let count = count_graphemes(text);
    if count > maximum_graphemes {
        return Err(ErrorOfName::NameTooLong { maximum_graphemes });
    }

    Ok(())
}

pub fn validate_notes(text: &str, maximum_graphemes: usize) -> Result<(), ErrorOfNotes> {
    if count_graphemes(text) > maximum_graphemes {
        return Err(ErrorOfNotes::NotesTooLong { maximum_graphemes });
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{ErrorOfName, ErrorOfNotes, MAX_GRAPHEMES_OF_NAME, validate_name, validate_notes};

    #[test]
    fn validates_the_name_limit_in_graphemes() {
        assert_eq!(
            validate_name("  ", MAX_GRAPHEMES_OF_NAME),
            Err(ErrorOfName::RequiredName)
        );
        assert!(validate_name("👨‍👩‍👧‍👦".repeat(40).as_str(), MAX_GRAPHEMES_OF_NAME).is_ok());
        assert_eq!(
            validate_name("👨‍👩‍👧‍👦".repeat(41).as_str(), MAX_GRAPHEMES_OF_NAME),
            Err(ErrorOfName::NameTooLong {
                maximum_graphemes: MAX_GRAPHEMES_OF_NAME,
            })
        );
    }

    #[test]
    fn notes_allow_empty_text_and_preserve_whitespace() {
        assert!(validate_notes("", 4_000).is_ok());
        assert!(validate_notes("  first line\n second line  ", 4_000).is_ok());
        assert_eq!(
            validate_notes("x".repeat(4_001).as_str(), 4_000),
            Err(ErrorOfNotes::NotesTooLong {
                maximum_graphemes: 4_000
            })
        );
    }
}
