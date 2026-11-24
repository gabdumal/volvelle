use serde::Serialize;
use specta::Type;
use thiserror::Error;
use unicode_segmentation::UnicodeSegmentation;

pub const MAX_GRAPHEMES_OF_NAME: usize = 120;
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
    NameIsRequired,
    #[error("Name cannot exceed {maximum_graphemes} graphemes.")]
    NameIsTooLong { maximum_graphemes: usize },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ErrorOfNotes {
    #[error("Notes cannot exceed {maximum_graphemes} graphemes.")]
    NotesAreTooLong { maximum_graphemes: usize },
}

pub fn grapheme_count(text: &str) -> usize {
    text.graphemes(true).count()
}

pub fn validate_name(text: &str, maximum_graphemes: usize) -> Result<(), ErrorOfName> {
    if text.trim().is_empty() {
        return Err(ErrorOfName::NameIsRequired);
    }

    let count = grapheme_count(text);
    if count > maximum_graphemes {
        return Err(ErrorOfName::NameIsTooLong { maximum_graphemes });
    }

    Ok(())
}

pub fn validate_notes(text: &str, maximum_graphemes: usize) -> Result<(), ErrorOfNotes> {
    if grapheme_count(text) > maximum_graphemes {
        return Err(ErrorOfNotes::NotesAreTooLong { maximum_graphemes });
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{ErrorOfName, ErrorOfNotes, grapheme_count, validate_name, validate_notes};

    #[test]
    fn counts_user_perceived_characters() {
        assert_eq!(grapheme_count("Volvelle"), 8);
        assert_eq!(grapheme_count("e\u{301}"), 1);
        assert_eq!(grapheme_count("👨‍👩‍👧‍👦"), 1);
        assert_eq!(grapheme_count("🇧🇷"), 1);
    }

    #[test]
    fn validates_name_required_and_maximum_length() {
        assert_eq!(validate_name("  ", 120), Err(ErrorOfName::NameIsRequired));
        assert!(validate_name("  Chess  ", 120).is_ok());
        assert_eq!(
            validate_name("x".repeat(121).as_str(), 120),
            Err(ErrorOfName::NameIsTooLong {
                maximum_graphemes: 120
            })
        );
    }

    #[test]
    fn notes_allow_empty_text_and_preserve_whitespace() {
        assert!(validate_notes("", 4_000).is_ok());
        assert!(validate_notes("  first line\n second line  ", 4_000).is_ok());
        assert_eq!(
            validate_notes("x".repeat(4_001).as_str(), 4_000),
            Err(ErrorOfNotes::NotesAreTooLong {
                maximum_graphemes: 4_000
            })
        );
    }
}
