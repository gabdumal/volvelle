use nutype::nutype;
use unicode_segmentation::UnicodeSegmentation;

use crate::shared::domain::text::{
    ErrorOfName, ErrorOfNotes, MAX_GRAPHEMES_OF_NAME, grapheme_count, validate_name, validate_notes,
};

use super::rules::RULES_OF_VARIANT;

pub type ErrorOfNameOfVariant = ErrorOfName;
pub type ErrorOfNotesOfVariant = ErrorOfNotes;

#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_variant, error = ErrorOfNameOfVariant),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfVariant(String);

#[nutype(
    validate(with = validate_notes_of_variant, error = ErrorOfNotesOfVariant),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NotesOfVariant(String);

fn validate_name_of_variant(name: &str) -> Result<(), ErrorOfNameOfVariant> {
    validate_name(name, MAX_GRAPHEMES_OF_NAME)
}

fn validate_notes_of_variant(notes: &str) -> Result<(), ErrorOfNotesOfVariant> {
    validate_notes(notes, RULES_OF_VARIANT.notes.max_graphemes)
}

/// Truncates an automatically suggested name without splitting a Unicode grapheme.
pub(crate) fn truncate_suggested_name(name: &str) -> String {
    let maximum_graphemes = RULES_OF_VARIANT.name.max_graphemes;
    if grapheme_count(name) <= maximum_graphemes {
        return name.to_owned();
    }

    let mut graphemes = name.graphemes(true);
    let shortened = graphemes
        .by_ref()
        .take(maximum_graphemes.saturating_sub(1))
        .collect::<String>();
    format!("{shortened}…")
}

#[cfg(test)]
mod tests {
    use super::{NameOfVariant, NotesOfVariant, truncate_suggested_name};
    use crate::shared::domain::text::grapheme_count;

    #[test]
    fn names_are_trimmed_and_required() {
        assert_eq!(
            NameOfVariant::try_new("  Standard Rules  ")
                .unwrap()
                .as_ref(),
            "Standard Rules"
        );
        assert!(NameOfVariant::try_new("  ").is_err());
    }

    #[test]
    fn notes_preserve_whitespace_and_allow_empty_content() {
        let notes = "  useful detail\nsecond line  ";
        assert_eq!(NotesOfVariant::try_new(notes).unwrap().as_ref(), notes);
        assert_eq!(NotesOfVariant::try_new("").unwrap().as_ref(), "");
    }

    #[test]
    fn suggested_name_truncation_respects_grapheme_boundaries() {
        let source = "👨‍👩‍👧‍👦".repeat(60);
        let result = truncate_suggested_name(&source);
        assert!(grapheme_count(&result) <= 40);
        assert!(result.ends_with('…'));
    }
}
