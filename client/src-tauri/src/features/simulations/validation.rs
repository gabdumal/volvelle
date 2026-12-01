use nutype::nutype;

use crate::shared::domain::text::{
    ErrorOfName, ErrorOfNotes, MAX_GRAPHEMES_OF_NAME, MAX_GRAPHEMES_OF_NOTES, validate_name,
    validate_notes,
};

pub type ErrorOfNameOfSimulation = ErrorOfName;
pub type ErrorOfNotesOfSimulation = ErrorOfNotes;

#[nutype(
    sanitize(trim),
    validate(with = validate_name_of_simulation, error = ErrorOfNameOfSimulation),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NameOfSimulation(String);

#[nutype(
    validate(with = validate_notes_of_simulation, error = ErrorOfNotesOfSimulation),
    derive(Debug, Clone, PartialEq, Eq, Hash, Display, AsRef),
)]
pub struct NotesOfSimulation(String);

fn validate_name_of_simulation(name: &str) -> Result<(), ErrorOfNameOfSimulation> {
    validate_name(name, MAX_GRAPHEMES_OF_NAME)
}

fn validate_notes_of_simulation(notes: &str) -> Result<(), ErrorOfNotesOfSimulation> {
    validate_notes(notes, MAX_GRAPHEMES_OF_NOTES)
}

#[cfg(test)]
mod tests {
    use super::{NameOfSimulation, NotesOfSimulation};

    #[test]
    fn trims_and_requires_simulation_name() {
        assert_eq!(
            NameOfSimulation::try_new("  Tournament  ")
                .unwrap()
                .as_ref(),
            "Tournament"
        );
        assert!(NameOfSimulation::try_new(" ").is_err());
    }

    #[test]
    fn preserves_simulation_notes() {
        let notes = "  seed study\nsecond line  ";
        assert_eq!(NotesOfSimulation::try_new(notes).unwrap().as_ref(), notes);
    }
}
