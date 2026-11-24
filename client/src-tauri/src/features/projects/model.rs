use crate::shared::domain::ids::IdOfProject;

use super::{
    errors::ErrorOfProject,
    validation::{NameOfProject, NotesOfProject},
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    id: IdOfProject,
    name: NameOfProject,
    notes: NotesOfProject,
}

impl Project {
    pub fn create(name: impl AsRef<str>, notes: impl AsRef<str>) -> Result<Self, ErrorOfProject> {
        Self::reconstitute(IdOfProject::new_v4(), name, notes)
    }

    pub fn reconstitute(
        id: IdOfProject,
        name: impl AsRef<str>,
        notes: impl AsRef<str>,
    ) -> Result<Self, ErrorOfProject> {
        Ok(Self {
            id,
            name: NameOfProject::try_new(name.as_ref().to_owned())?,
            notes: NotesOfProject::try_new(notes.as_ref().to_owned())?,
        })
    }

    pub fn update(
        &mut self,
        name: impl AsRef<str>,
        notes: impl AsRef<str>,
    ) -> Result<(), ErrorOfProject> {
        let name = NameOfProject::try_new(name.as_ref().to_owned())?;
        let notes = NotesOfProject::try_new(notes.as_ref().to_owned())?;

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
    use super::Project;

    #[test]
    fn failed_update_does_not_partially_change_the_project() {
        let mut project = Project::create("Chess", "original").unwrap();
        let original = project.clone();
        assert!(project.update("  ", "changed").is_err());
        assert_eq!(project, original);
    }

    #[test]
    fn notes_are_preserved_exactly() {
        let notes = "  first line\nsecond line  ";
        let project = Project::create("Chess", notes).unwrap();
        assert_eq!(project.notes().as_ref(), notes);
    }
}
