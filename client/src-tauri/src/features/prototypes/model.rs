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

/// Complete source and metadata required to build or reconstitute a Prototype.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PrototypeAttributes {
    pub id_of_project: IdOfProject,
    pub name: String,
    pub notes: String,
    pub source_file_name: String,
    pub content: String,
}

/// Editable Prototype metadata. Identity, relationship, and source content are excluded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PrototypeChanges {
    pub name: String,
    pub notes: String,
    pub source_file_name: String,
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
    /// Builds a new Prototype and assigns a fresh identifier.
    pub fn build(attributes: PrototypeAttributes) -> Result<Self, ErrorOfPrototype> {
        Self::reconstitute(IdOfPrototype::new_v4(), attributes)
    }

    /// Reconstitutes a Prototype while preserving its persisted identifier.
    pub fn reconstitute(
        id: IdOfPrototype,
        attributes: PrototypeAttributes,
    ) -> Result<Self, ErrorOfPrototype> {
        Ok(Self {
            id,
            id_of_project: attributes.id_of_project,
            name: NameOfPrototype::try_new(attributes.name)?,
            notes: NotesOfPrototype::try_new(attributes.notes)?,
            source_file_name: SourceFileNameOfPrototype::try_new(attributes.source_file_name)?,
            content: ContentOfPrototype::try_new(attributes.content)?,
        })
    }

    /// Applies editable metadata atomically. Source content and identity do not change.
    pub fn update(&mut self, changes: PrototypeChanges) -> Result<(), ErrorOfPrototype> {
        let name = NameOfPrototype::try_new(changes.name)?;
        let notes = NotesOfPrototype::try_new(changes.notes)?;
        let source_file_name = SourceFileNameOfPrototype::try_new(changes.source_file_name)?;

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
    use crate::shared::domain::ids::IdOfProject;

    use super::{ContentOfPrototype, Prototype, PrototypeAttributes, PrototypeChanges};

    fn attributes(id_of_project: IdOfProject, content: &str) -> PrototypeAttributes {
        PrototypeAttributes {
            id_of_project,
            name: "Chess".to_owned(),
            notes: "notes".to_owned(),
            source_file_name: "Chess.lud".to_owned(),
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
            .update(PrototypeChanges {
                name: "Chess revised".to_owned(),
                notes: "new notes".to_owned(),
                source_file_name: "Chess-revised.lud".to_owned(),
            })
            .unwrap();
        assert_eq!(prototype.id(), &id_of_prototype);
        assert_eq!(prototype.id_of_project(), &id_of_project);
        assert_eq!(prototype.source_file_name().as_ref(), "Chess-revised.lud");
        assert_eq!(prototype.content().as_ref(), "(game Chess)");
    }

    #[test]
    fn failed_metadata_update_is_atomic() {
        let id_of_project = IdOfProject::new_v4();
        let mut prototype = Prototype::build(attributes(id_of_project, "(game Chess)")).unwrap();
        let original = prototype.clone();

        assert!(
            prototype
                .update(PrototypeChanges {
                    name: "  ".to_owned(),
                    notes: "changed".to_owned(),
                    source_file_name: "Updated.lud".to_owned(),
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
