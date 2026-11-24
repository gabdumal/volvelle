use nutype::nutype;

use crate::shared::domain::text::{ErrorOfName, ErrorOfNotes, validate_name, validate_notes};

use super::rules::RULES_OF_PROTOTYPE;

pub type ErrorOfNameOfPrototype = ErrorOfName;
pub type ErrorOfNotesOfPrototype = ErrorOfNotes;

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
    validate_name(name, RULES_OF_PROTOTYPE.name.max_graphemes)
}

fn validate_notes_of_prototype(notes: &str) -> Result<(), ErrorOfNotesOfPrototype> {
    validate_notes(notes, RULES_OF_PROTOTYPE.notes.max_graphemes)
}

#[cfg(test)]
mod tests {
    use super::{NameOfPrototype, NotesOfPrototype};

    #[test]
    fn trims_names_and_preserves_notes() {
        assert_eq!(
            NameOfPrototype::try_new("  Chess  ").unwrap().as_ref(),
            "Chess"
        );
        let notes = "  note\n";
        assert_eq!(NotesOfPrototype::try_new(notes).unwrap().as_ref(), notes);
    }
}
