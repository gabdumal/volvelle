use nutype::nutype;
use unicode_segmentation::UnicodeSegmentation;

use crate::shared::domain::text::{
    ErrorOfName, ErrorOfNotes, MAX_GRAPHEMES_OF_NAME, count_graphemes, validate_name,
    validate_notes,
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

/// Normalizes an imported ruleset heading for initial display.
///
/// Empty headings remain absent. Non-empty headings are trimmed and truncated
/// at extended grapheme boundaries to satisfy the same limit as user-entered
/// Variant names.
pub(crate) fn normalize_imported_name(name: &str) -> Option<String> {
    let normalized = name.trim();
    if normalized.is_empty() {
        return None;
    }

    let maximum_graphemes = RULES_OF_VARIANT.name.max_graphemes;
    if count_graphemes(normalized) <= maximum_graphemes {
        return Some(normalized.to_owned());
    }

    let shortened = normalized
        .graphemes(true)
        .take(maximum_graphemes.saturating_sub(1))
        .collect::<String>();
    Some(format!("{shortened}…"))
}

#[cfg(test)]
mod tests {
    use super::{NameOfVariant, NotesOfVariant, normalize_imported_name};
    use crate::shared::domain::text::count_graphemes;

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
    fn imported_name_is_trimmed_before_grapheme_safe_truncation() {
        let source = format!("  {}  ", "👨‍👩‍👧‍👦".repeat(60));
        let result = normalize_imported_name(&source).unwrap();
        assert!(count_graphemes(&result) <= 40);
        assert!(result.ends_with('…'));
        assert!(!result.starts_with(' '));
        assert!(!result.ends_with(' '));
    }

    #[test]
    fn blank_imported_name_remains_absent() {
        assert_eq!(normalize_imported_name(" 	 "), None);
    }

    #[test]
    fn imported_name_that_fits_is_preserved_after_trimming() {
        assert_eq!(
            normalize_imported_name("  Tournament Rules  ").as_deref(),
            Some("Tournament Rules")
        );
    }
}
