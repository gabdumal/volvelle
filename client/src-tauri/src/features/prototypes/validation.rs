use nutype::nutype;
use sanitise_file_name::{Options, sanitise_with_options};
use unicode_segmentation::UnicodeSegmentation;

use crate::shared::domain::text::{
    ErrorOfName, ErrorOfNotes, MAX_GRAPHEMES_OF_NAME, count_graphemes, validate_name,
    validate_notes,
};

use super::{
    errors::ErrorOfPrototype,
    rules::{
        MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE, MAX_UTF8_BYTES_OF_NORMALIZED_NAME_OF_SOURCE_FILE,
        RULES_OF_PROTOTYPE,
    },
};

pub type ErrorOfNameOfPrototype = ErrorOfName;
pub type ErrorOfNotesOfPrototype = ErrorOfNotes;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct NameOfSourceFileOfPrototype(String);

impl NameOfSourceFileOfPrototype {
    pub fn try_new(file_name: impl Into<String>) -> Result<Self, ErrorOfPrototype> {
        let file_name = file_name.into();
        let trimmed_file_name = file_name.trim();

        if trimmed_file_name.is_empty() {
            return Err(ErrorOfPrototype::RequiredNameOfSourceFile);
        }

        let graphemes = count_graphemes(trimmed_file_name);
        if graphemes > MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE {
            return Err(ErrorOfPrototype::NameOfSourceFileTooLong {
                maximum_graphemes: MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE,
            });
        }

        // Windows ignores trailing dots when resolving file names. Remove them before
        // sanitisation so extension-aware reserved-name checks still see the real stem
        // (for example, `CON.LUD.` must be treated as the reserved `CON.LUD`).
        let file_name_without_trailing_dots = trimmed_file_name.trim_end_matches('.');
        let sanitized_input = sanitize_file_name(file_name_without_trailing_dots);
        let file_name_with_lud_extension = with_lud_extension(&sanitized_input);
        // Run the final name through Windows reserved-name checks after adding the extension.
        let sanitized_file_name = sanitize_file_name(&file_name_with_lud_extension);
        let normalized_file_name = normalize_lud_file_name_length(sanitized_file_name);

        Ok(Self(normalized_file_name))
    }
}

impl AsRef<str> for NameOfSourceFileOfPrototype {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Display for NameOfSourceFileOfPrototype {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.0)
    }
}

fn sanitize_file_name(file_name: &str) -> String {
    let options = Options {
        // Preserve internal whitespace; only trim what is invalid at filesystem boundaries.
        normalise_whitespace: false,
        // Apply the byte limit ourselves so truncation never splits a grapheme cluster.
        length_limit: usize::MAX,
        trim_more_punctuation: false,
        ..Options::DEFAULT
    };

    sanitise_with_options(file_name, &options)
}

fn with_lud_extension(file_name: &str) -> String {
    match file_name.rsplit_once('.') {
        Some((stem, extension)) if extension.eq_ignore_ascii_case("lud") => {
            format!("{stem}.lud")
        }
        _ => format!("{file_name}.lud"),
    }
}

fn normalize_lud_file_name_length(file_name: String) -> String {
    let stem = file_name.strip_suffix(".lud").unwrap_or(&file_name);
    let maximum_stem_bytes = MAX_UTF8_BYTES_OF_NORMALIZED_NAME_OF_SOURCE_FILE - ".lud".len();
    let truncated_stem = truncate_at_grapheme_boundary(stem, maximum_stem_bytes);

    let file_name = if truncated_stem.is_empty() {
        "game.lud".to_owned()
    } else {
        format!("{truncated_stem}.lud")
    };

    // Truncation can expose a reserved device name or a trailing dot, so check the final result.
    sanitize_file_name(&file_name)
}

fn truncate_at_grapheme_boundary(value: &str, maximum_bytes: usize) -> &str {
    let mut end = 0;

    for (start, grapheme) in value.grapheme_indices(true) {
        let next_end = start + grapheme.len();
        if next_end > maximum_bytes {
            break;
        }
        end = next_end;
    }

    &value[..end]
}

#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_prototype, error = ErrorOfNameOfPrototype),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfPrototype(String);

#[nutype(
    validate(with = validate_notes_of_prototype, error = ErrorOfNotesOfPrototype),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NotesOfPrototype(String);

fn validate_name_of_prototype(name: &str) -> Result<(), ErrorOfNameOfPrototype> {
    validate_name(name, MAX_GRAPHEMES_OF_NAME)
}

fn validate_notes_of_prototype(notes: &str) -> Result<(), ErrorOfNotesOfPrototype> {
    validate_notes(notes, RULES_OF_PROTOTYPE.notes.max_graphemes)
}

#[cfg(test)]
mod tests {
    use super::{
        ErrorOfPrototype, MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE,
        MAX_UTF8_BYTES_OF_NORMALIZED_NAME_OF_SOURCE_FILE, NameOfPrototype,
        NameOfSourceFileOfPrototype, NotesOfPrototype,
    };
    use crate::shared::domain::text::count_graphemes;
    use unicode_segmentation::UnicodeSegmentation;

    #[test]
    fn name_is_trimmed_and_validated() {
        assert_eq!(
            NameOfPrototype::try_new("  Chess  ").unwrap().as_ref(),
            "Chess"
        );
        assert!(NameOfPrototype::try_new(" ").is_err());
    }

    #[test]
    fn notes_preserve_whitespace() {
        let notes = "  note\n";
        assert_eq!(NotesOfPrototype::try_new(notes).unwrap().as_ref(), notes);
    }

    #[test]
    fn trims_the_filename_and_normalizes_the_lud_extension() {
        assert_eq!(
            NameOfSourceFileOfPrototype::try_new("  Chess   960.LUD  ")
                .unwrap()
                .as_ref(),
            "Chess   960.lud"
        );
    }

    #[test]
    fn appends_the_lud_extension_when_it_is_missing() {
        assert_eq!(
            NameOfSourceFileOfPrototype::try_new("Chess 960")
                .unwrap()
                .as_ref(),
            "Chess 960.lud"
        );
        assert_eq!(
            NameOfSourceFileOfPrototype::try_new("Chess 960.")
                .unwrap()
                .as_ref(),
            "Chess 960.lud"
        );
    }

    #[test]
    fn replaces_unsafe_characters_and_disarms_reserved_windows_names() {
        assert_eq!(
            NameOfSourceFileOfPrototype::try_new("Chess?.lud")
                .unwrap()
                .as_ref(),
            "Chess_.lud"
        );
        assert_eq!(
            NameOfSourceFileOfPrototype::try_new("CON.lud")
                .unwrap()
                .as_ref(),
            "CON_.lud"
        );
        assert_eq!(
            NameOfSourceFileOfPrototype::try_new("CON.LUD.")
                .unwrap()
                .as_ref(),
            "CON_.lud"
        );
    }

    #[test]
    fn preserves_unicode_and_enforces_the_normalized_filename_byte_limit() {
        // The user-entered limit applies to the complete filename, including `.lud`.
        let extension_graphemes = count_graphemes(".lud");
        let source_stem_graphemes = MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE - extension_graphemes;
        let source = format!("{}.lud", "棋".repeat(source_stem_graphemes));
        let normalized = NameOfSourceFileOfPrototype::try_new(source).unwrap();

        assert!(normalized.as_ref().ends_with(".lud"));
        assert!(normalized.as_ref().len() <= MAX_UTF8_BYTES_OF_NORMALIZED_NAME_OF_SOURCE_FILE);
        assert_eq!(
            normalized
                .as_ref()
                .trim_end_matches(".lud")
                .graphemes(true)
                .count(),
            65
        );
    }

    #[test]
    fn truncates_at_grapheme_boundaries() {
        let family = "👨‍👩‍👧‍👦";
        let source = family.repeat(MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE);
        let normalized = NameOfSourceFileOfPrototype::try_new(source).unwrap();

        let stem = normalized.as_ref().strip_suffix(".lud").unwrap();
        let expected_stem = family.repeat(stem.graphemes(true).count());
        assert_eq!(stem, expected_stem.as_str());
        assert!(normalized.as_ref().len() <= MAX_UTF8_BYTES_OF_NORMALIZED_NAME_OF_SOURCE_FILE);
    }

    #[test]
    fn rechecks_windows_reserved_names_after_grapheme_safe_truncation() {
        let oversized_grapheme = format!("👩{}", "\u{301}".repeat(100));
        let file_name = format!("CON{oversized_grapheme}");
        let normalized = NameOfSourceFileOfPrototype::try_new(file_name).unwrap();

        assert_eq!(normalized.as_ref(), "CON_.lud");
        assert!(normalized.as_ref().len() <= MAX_UTF8_BYTES_OF_NORMALIZED_NAME_OF_SOURCE_FILE);
    }

    #[test]
    fn rejects_empty_and_overlong_user_supplied_filenames() {
        assert!(matches!(
            NameOfSourceFileOfPrototype::try_new("   "),
            Err(ErrorOfPrototype::RequiredNameOfSourceFile)
        ));

        let too_long = "a".repeat(MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE + 1);
        assert!(matches!(
            NameOfSourceFileOfPrototype::try_new(too_long),
            Err(ErrorOfPrototype::NameOfSourceFileTooLong {
                maximum_graphemes: MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE
            })
        ));
    }

    #[test]
    fn normalizes_path_like_and_empty_stem_names_into_downloadable_lud_names() {
        for file_name in ["../Chess.lud", "C:\\Games\\Chess.lud", "...", "???"] {
            let normalized = NameOfSourceFileOfPrototype::try_new(file_name).unwrap();
            assert!(normalized.as_ref().ends_with(".lud"));
            assert!(!normalized.as_ref().contains('/'));
            assert!(!normalized.as_ref().contains('\\'));
            assert!(normalized.as_ref().len() <= MAX_UTF8_BYTES_OF_NORMALIZED_NAME_OF_SOURCE_FILE);
            assert!(count_graphemes(normalized.as_ref()) > 0);
        }
    }
}
