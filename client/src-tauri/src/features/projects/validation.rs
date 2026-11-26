use nutype::nutype;

use crate::shared::domain::text::{
    ErrorOfName, ErrorOfNotes, MAX_GRAPHEMES_OF_NAME, validate_name, validate_notes,
};

use super::rules::RULES_OF_PROJECT;

pub type ErrorOfNameOfProject = ErrorOfName;
pub type ErrorOfNotesOfProject = ErrorOfNotes;

#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_project, error = ErrorOfNameOfProject),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfProject(String);

#[nutype(
    validate(with = validate_notes_of_project, error = ErrorOfNotesOfProject),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NotesOfProject(String);

fn validate_name_of_project(name: &str) -> Result<(), ErrorOfNameOfProject> {
    validate_name(name, MAX_GRAPHEMES_OF_NAME)
}

fn validate_notes_of_project(notes: &str) -> Result<(), ErrorOfNotesOfProject> {
    validate_notes(notes, RULES_OF_PROJECT.notes.max_graphemes)
}

#[cfg(test)]
mod tests {
    use super::{NameOfProject, NotesOfProject};

    #[test]
    fn name_is_trimmed_and_validated() {
        assert_eq!(
            NameOfProject::try_new("  Chess  ").unwrap().as_ref(),
            "Chess"
        );
        assert!(NameOfProject::try_new(" ").is_err());
    }

    #[test]
    fn notes_preserve_whitespace() {
        let notes = "  first line\n second line  ";
        assert_eq!(NotesOfProject::try_new(notes).unwrap().as_ref(), notes);
    }
}
