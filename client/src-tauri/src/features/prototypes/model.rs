use crate::shared::domain::ids::{IdOfProject, IdOfPrototype};

use super::{
    errors::ErrorOfPrototype,
    validation::{NameOfPrototype, NameOfSourceFileOfPrototype, NotesOfPrototype},
};

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct ContentOfPrototype(String);

impl ContentOfPrototype {
    pub fn try_new(content: impl Into<String>) -> Result<Self, ErrorOfPrototype> {
        let content = content.into();
        if content.trim().is_empty() {
            return Err(ErrorOfPrototype::RequiredContent);
        }
        Ok(Self(content))
    }
}

impl AsRef<str> for ContentOfPrototype {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

/// Complete source and metadata required to build or reconstitute a Prototype.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttributesOfPrototype {
    pub id_of_project: IdOfProject,
    pub name: String,
    pub notes: String,
    pub name_of_source_file: String,
    pub content: String,
}

/// Editable Prototype metadata. Identity, relationship, and source content are excluded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChangesOfPrototype {
    pub name: String,
    pub notes: String,
    pub name_of_source_file: String,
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
    name_of_source_file: NameOfSourceFileOfPrototype,
    content: ContentOfPrototype,
}

impl Prototype {
    /// Builds a new Prototype and assigns a fresh identifier.
    pub fn build(attributes: AttributesOfPrototype) -> Result<Self, ErrorOfPrototype> {
        Self::reconstitute(IdOfPrototype::new_v4(), attributes)
    }

    /// Reconstitutes a Prototype while preserving its persisted identifier.
    pub fn reconstitute(
        id: IdOfPrototype,
        attributes: AttributesOfPrototype,
    ) -> Result<Self, ErrorOfPrototype> {
        Ok(Self {
            id,
            id_of_project: attributes.id_of_project,
            name: NameOfPrototype::try_new(attributes.name)?,
            notes: NotesOfPrototype::try_new(attributes.notes)?,
            name_of_source_file: NameOfSourceFileOfPrototype::try_new(
                attributes.name_of_source_file,
            )?,
            content: ContentOfPrototype::try_new(attributes.content)?,
        })
    }

    /// Applies editable metadata atomically. Source content and identity do not change.
    pub fn update(&mut self, changes: ChangesOfPrototype) -> Result<(), ErrorOfPrototype> {
        let name = NameOfPrototype::try_new(changes.name)?;
        let notes = NotesOfPrototype::try_new(changes.notes)?;
        let name_of_source_file =
            NameOfSourceFileOfPrototype::try_new(changes.name_of_source_file)?;

        self.name = name;
        self.notes = notes;
        self.name_of_source_file = name_of_source_file;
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

    pub fn name_of_source_file(&self) -> &NameOfSourceFileOfPrototype {
        &self.name_of_source_file
    }

    pub fn content(&self) -> &ContentOfPrototype {
        &self.content
    }
}

#[cfg(test)]
mod tests {
    use crate::shared::domain::ids::IdOfProject;

    use super::{AttributesOfPrototype, ChangesOfPrototype, ContentOfPrototype, Prototype};

    fn attributes(id_of_project: IdOfProject, content: &str) -> AttributesOfPrototype {
        AttributesOfPrototype {
            id_of_project,
            name: "Chess".to_owned(),
            notes: "notes".to_owned(),
            name_of_source_file: "Chess.lud".to_owned(),
            content: content.to_owned(),
        }
    }

    #[test]
    fn preserves_prototype_content_exactly() {
        let content = "  (game \"Chess\")\n\t";
        let prototype = Prototype::build(attributes(IdOfProject::new_v4(), content)).unwrap();
        assert_eq!(prototype.content().as_ref(), content);
    }

    #[test]
    fn metadata_update_does_not_change_content_or_identity() {
        let id_of_project = IdOfProject::new_v4();
        let mut prototype = Prototype::build(attributes(id_of_project, "(game Chess)")).unwrap();
        let id_of_prototype = *prototype.id();
        prototype
            .update(ChangesOfPrototype {
                name: "Chess revised".to_owned(),
                notes: "new notes".to_owned(),
                name_of_source_file: "Chess-revised.lud".to_owned(),
            })
            .unwrap();
        assert_eq!(prototype.id(), &id_of_prototype);
        assert_eq!(prototype.id_of_project(), &id_of_project);
        assert_eq!(
            prototype.name_of_source_file().as_ref(),
            "Chess-revised.lud"
        );
        assert_eq!(prototype.content().as_ref(), "(game Chess)");
    }

    #[test]
    fn failed_metadata_update_is_atomic() {
        let id_of_project = IdOfProject::new_v4();
        let mut prototype = Prototype::build(attributes(id_of_project, "(game Chess)")).unwrap();
        let original = prototype.clone();

        assert!(
            prototype
                .update(ChangesOfPrototype {
                    name: "  ".to_owned(),
                    notes: "changed".to_owned(),
                    name_of_source_file: "Updated.lud".to_owned(),
                })
                .is_err()
        );
        assert_eq!(prototype, original);
    }

    #[test]
    fn rejects_empty_source_content() {
        assert!(ContentOfPrototype::try_new("  ").is_err());
    }

    #[test]
    fn reconstitution_preserves_identity_and_relationship() {
        let id = crate::shared::domain::ids::IdOfPrototype::new_v4();
        let id_of_project = IdOfProject::new_v4();
        let prototype =
            Prototype::reconstitute(id, attributes(id_of_project, "(game Chess)")).unwrap();
        assert_eq!(prototype.id(), &id);
        assert_eq!(prototype.id_of_project(), &id_of_project);
    }
}
