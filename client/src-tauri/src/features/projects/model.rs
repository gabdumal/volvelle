use crate::shared::domain::ids::IdOfProject;

use super::{
    errors::ErrorOfProject,
    validation::{NameOfProject, NotesOfProject},
};

/// Complete data used to build or reconstitute a project.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttributesOfProject {
    pub name: String,
    pub notes: String,
}

/// Editable project fields. Identity is deliberately excluded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChangesOfProject {
    pub name: String,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    id: IdOfProject,
    name: NameOfProject,
    notes: NotesOfProject,
}

impl Project {
    /// Builds a new project and assigns a fresh identifier.
    pub fn build(attributes: AttributesOfProject) -> Result<Self, ErrorOfProject> {
        Self::reconstitute(IdOfProject::new_v4(), attributes)
    }

    /// Reconstitutes a project while preserving its persisted identifier.
    pub fn reconstitute(
        id: IdOfProject,
        attributes: AttributesOfProject,
    ) -> Result<Self, ErrorOfProject> {
        Ok(Self {
            id,
            name: NameOfProject::try_new(attributes.name)?,
            notes: NotesOfProject::try_new(attributes.notes)?,
        })
    }

    /// Applies all editable project fields atomically.
    pub fn update(&mut self, changes: ChangesOfProject) -> Result<(), ErrorOfProject> {
        let name = NameOfProject::try_new(changes.name)?;
        let notes = NotesOfProject::try_new(changes.notes)?;

        self.name = name;
        self.notes = notes;
        Ok(())
    }

    pub fn id(&self) -> &IdOfProject {
        &self.id
    }

    pub fn name(&self) -> &NameOfProject {
        &self.name
    }

    pub fn notes(&self) -> &NotesOfProject {
        &self.notes
    }
}

#[cfg(test)]
mod tests {
    use super::{AttributesOfProject, ChangesOfProject, Project};

    fn attributes(name: &str, notes: &str) -> AttributesOfProject {
        AttributesOfProject {
            name: name.to_owned(),
            notes: notes.to_owned(),
        }
    }

    #[test]
    fn failed_update_does_not_partially_change_the_project() {
        let mut project = Project::build(attributes("Chess", "original")).unwrap();
        let original = project.clone();
        assert!(
            project
                .update(ChangesOfProject {
                    name: "  ".to_owned(),
                    notes: "changed".to_owned(),
                })
                .is_err()
        );
        assert_eq!(project, original);
    }

    #[test]
    fn notes_are_preserved_exactly() {
        let notes = "  first line\nsecond line  ";
        let project = Project::build(attributes("Chess", notes)).unwrap();
        assert_eq!(project.notes().as_ref(), notes);
    }

    #[test]
    fn reconstitution_preserves_the_supplied_identifier() {
        let id = crate::shared::domain::ids::IdOfProject::new_v4();
        let project = Project::reconstitute(id, attributes("Chess", "notes")).unwrap();
        assert_eq!(project.id(), &id);
    }
}
