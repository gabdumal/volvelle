use crate::shared::domain::ids::{IdOfProject, IdOfPrototype};

use super::{
    errors::ErrorOfPrototype,
    validation::{NameOfPrototype, NotesOfPrototype, SourceFileNameOfPrototype},
};

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct ContentOfPrototype(String);

impl ContentOfPrototype {
    pub fn try_new(content: impl Into<String>) -> Result<Self, ErrorOfPrototype> {
        let content = content.into();
        if content.trim().is_empty() {
            return Err(ErrorOfPrototype::ContentIsRequired);
        }
        Ok(Self(content))
    }
}

impl AsRef<str> for ContentOfPrototype {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SummaryOfPrototype {
    pub id: IdOfPrototype,
    pub id_of_project: IdOfProject,
    pub name: NameOfPrototype,
    pub notes: NotesOfPrototype,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prototype {
    id: IdOfPrototype,
    id_of_project: IdOfProject,
    name: NameOfPrototype,
    notes: NotesOfPrototype,
    source_file_name: SourceFileNameOfPrototype,
    content: ContentOfPrototype,
}

impl Prototype {
    pub fn create(
        id_of_project: IdOfProject,
        name: impl AsRef<str>,
        notes: impl AsRef<str>,
        source_file_name: impl Into<String>,
        content: impl Into<String>,
    ) -> Result<Self, ErrorOfPrototype> {
        Self::reconstitute(
            IdOfPrototype::new_v4(),
            id_of_project,
            name,
            notes,
            source_file_name,
            content,
        )
    }

    pub fn reconstitute(
        id: IdOfPrototype,
        id_of_project: IdOfProject,
        name: impl AsRef<str>,
        notes: impl AsRef<str>,
        source_file_name: impl Into<String>,
        content: impl Into<String>,
    ) -> Result<Self, ErrorOfPrototype> {
        Ok(Self {
            id,
            id_of_project,
            name: NameOfPrototype::try_new(name.as_ref().to_owned())?,
            notes: NotesOfPrototype::try_new(notes.as_ref().to_owned())?,
            source_file_name: SourceFileNameOfPrototype::try_new(source_file_name)?,
            content: ContentOfPrototype::try_new(content)?,
        })
    }

    /// Metadata can change; the source content deliberately cannot.
    pub fn update(
        &mut self,
        name: impl AsRef<str>,
        notes: impl AsRef<str>,
        source_file_name: impl Into<String>,
    ) -> Result<(), ErrorOfPrototype> {
        let name = NameOfPrototype::try_new(name.as_ref().to_owned())?;
        let notes = NotesOfPrototype::try_new(notes.as_ref().to_owned())?;
        let source_file_name = SourceFileNameOfPrototype::try_new(source_file_name)?;
        self.name = name;
        self.notes = notes;
        self.source_file_name = source_file_name;
        Ok(())
    }

    pub fn id(&self) -> &IdOfPrototype {
        &self.id
    }
    pub fn id_of_project(&self) -> &IdOfProject {
        &self.id_of_project
    }
    pub fn name(&self) -> &NameOfPrototype {
        &self.name
    }
    pub fn notes(&self) -> &NotesOfPrototype {
        &self.notes
    }
    pub fn source_file_name(&self) -> &SourceFileNameOfPrototype {
        &self.source_file_name
    }
    pub fn content(&self) -> &ContentOfPrototype {
        &self.content
    }
}

#[cfg(test)]
mod tests {
    use crate::shared::domain::ids::{IdOfProject, IdOfPrototype};

    use super::{ContentOfPrototype, Prototype};

    #[test]
    fn preserves_prototype_content_exactly() {
        let content = "  (game \"Chess\")\n\t";
        let prototype = Prototype::create(
            IdOfProject::new_v4(),
            "Chess",
            "notes",
            "Chess.lud",
            content,
        )
        .unwrap();
        assert_eq!(prototype.content().as_ref(), content);
    }

    #[test]
    fn metadata_update_does_not_change_content_or_identity() {
        let id_of_project = IdOfProject::new_v4();
        let mut prototype =
            Prototype::create(id_of_project, "Chess", "old", "Chess.lud", "(game Chess)").unwrap();
        let id_of_prototype = *prototype.id();
        prototype
            .update("Chess revised", "new notes", "Chess-revised.lud")
            .unwrap();
        assert_eq!(prototype.id(), &id_of_prototype);
        assert_eq!(prototype.id_of_project(), &id_of_project);
        assert_eq!(prototype.source_file_name().as_ref(), "Chess-revised.lud");
        assert_eq!(prototype.content().as_ref(), "(game Chess)");
    }

    #[test]
    fn rejects_empty_source_content() {
        assert!(ContentOfPrototype::try_new("  ").is_err());
    }
}
