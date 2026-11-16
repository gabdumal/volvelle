use thiserror::Error;

use crate::shared::domain::ids::IdOfPrototype;
use crate::shared::domain::ids::IdOfProject;

use super::{
    DescriptionOfPrototype, ErrorOfDescriptionOfPrototype, ErrorOfNameOfPrototype,
    LudemeOfPrototype, NameOfPrototype,
};

/// Prototype aggregate belonging to a Project.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prototype {
    id: IdOfPrototype,
    project_id: IdOfProject,
    name: NameOfPrototype,
    description: DescriptionOfPrototype,
    ludeme: LudemeOfPrototype,
}

impl Prototype {
    /// Creates a Prototype with a new identifier and immutable Ludeme source.
    pub fn create(
        project_id: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
        ludeme: impl Into<LudemeOfPrototype>,
    ) -> Result<Self, ErrorOfPrototype> {
        Self::build(IdOfPrototype::new_v4(), project_id, name, description, ludeme.into())
    }

    /// Rebuilds a persisted Prototype, preserving its source exactly.
    pub fn reconstitute(
        id: IdOfPrototype,
        project_id: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
        ludeme: impl Into<LudemeOfPrototype>,
    ) -> Result<Self, ErrorOfPrototype> {
        Self::build(id, project_id, name, description, ludeme.into())
    }

    fn build(
        id: IdOfPrototype,
        project_id: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
        ludeme: LudemeOfPrototype,
    ) -> Result<Self, ErrorOfPrototype> {
        let (name, description) = validate_details(name, description)?;
        Ok(Self { id, project_id, name, description, ludeme })
    }

    /// Validates all editable fields before mutating the aggregate.
    ///
    /// Ludeme is intentionally excluded: uploaded source cannot be edited.
    pub fn update(
        &mut self,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<(), ErrorOfPrototype> {
        let (name, description) = validate_details(name, description)?;
        self.name = name;
        self.description = description;
        Ok(())
    }

    pub fn id(&self) -> &IdOfPrototype { &self.id }
    pub fn project_id(&self) -> &IdOfProject { &self.project_id }
    pub fn name(&self) -> &NameOfPrototype { &self.name }
    pub fn description(&self) -> &DescriptionOfPrototype { &self.description }
    pub fn ludeme(&self) -> &LudemeOfPrototype { &self.ludeme }
}

fn validate_details(
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<(NameOfPrototype, DescriptionOfPrototype), ErrorOfPrototype> {
    Ok((
        NameOfPrototype::try_new(name.as_ref().to_owned())?,
        DescriptionOfPrototype::try_new(description.as_ref().to_owned())?,
    ))
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ErrorOfPrototype {
    #[error(transparent)]
    InvalidName(#[from] ErrorOfNameOfPrototype),
    #[error(transparent)]
    InvalidDescription(#[from] ErrorOfDescriptionOfPrototype),
}

#[cfg(test)]
mod tests {
    use super::{ErrorOfPrototype, Prototype};
    use crate::features::prototypes::domain::{
        ErrorOfNameOfPrototype, IdOfPrototype, RULES_OF_PROTOTYPE,
    };
    use crate::shared::domain::ids::IdOfProject;

    #[test]
    fn creates_prototype_with_parent_and_source() {
        let project_id = IdOfProject::new_v4();
        let prototype = Prototype::create(project_id, "Chess", "", "(game Chess)").unwrap();
        assert_eq!(prototype.project_id(), &project_id);
        assert_eq!(prototype.ludeme().as_ref(), "(game Chess)");
    }

    #[test]
    fn updates_details_without_changing_identity_parent_or_ludeme() {
        let project_id = IdOfProject::new_v4();
        let mut prototype = Prototype::create(project_id, "Chess", "old", "source").unwrap();
        let id = *prototype.id();
        prototype.update("Chess 2", "new").unwrap();
        assert_eq!(prototype.id(), &id);
        assert_eq!(prototype.project_id(), &project_id);
        assert_eq!(prototype.ludeme().as_ref(), "source");
        assert_eq!(prototype.description().as_ref(), "new");
    }

    #[test]
    fn failed_update_is_atomic() {
        let mut prototype = Prototype::create(IdOfProject::new_v4(), "Chess", "old", "source").unwrap();
        let original = prototype.clone();
        assert_eq!(
            prototype.update(" ", "changed"),
            Err(ErrorOfPrototype::InvalidName(ErrorOfNameOfPrototype::empty()))
        );
        assert_eq!(prototype, original);
    }

    #[test]
    fn reconstitutes_existing_identity() {
        let id = IdOfPrototype::new_v4();
        let project_id = IdOfProject::new_v4();
        let prototype = Prototype::reconstitute(id, project_id, "Chess", "", "source").unwrap();
        assert_eq!(prototype.id(), &id);
    }

    #[test]
    fn prototype_rules_have_project_description_limits() {
        assert_eq!(RULES_OF_PROTOTYPE.description.max_graphemes, 4_000);
    }
}
