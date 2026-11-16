use thiserror::Error;

use crate::shared::domain::ids::{IdOfProject, IdOfPrototype};

use super::{
    DescriptionOfPrototype, ErrorOfDescriptionOfPrototype, ErrorOfNameOfPrototype,
    LudemeOfPrototype, NameOfPrototype,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prototype {
    id: IdOfPrototype,
    id_of_project: IdOfProject,
    name: NameOfPrototype,
    description: DescriptionOfPrototype,
    ludeme: LudemeOfPrototype,
}

impl Prototype {
    pub fn create(
        id_of_project: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
        ludeme_source: impl Into<LudemeOfPrototype>,
    ) -> Result<Self, ErrorOfPrototype> {
        Self::build_prototype(
            IdOfPrototype::new_v4(),
            id_of_project,
            name,
            description,
            ludeme_source.into(),
        )
    }

    pub fn reconstitute(
        id: IdOfPrototype,
        id_of_project: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
        ludeme_source: impl Into<LudemeOfPrototype>,
    ) -> Result<Self, ErrorOfPrototype> {
        Self::build_prototype(id, id_of_project, name, description, ludeme_source.into())
    }

    fn build_prototype(
        id: IdOfPrototype,
        id_of_project: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
        ludeme_source: LudemeOfPrototype,
    ) -> Result<Self, ErrorOfPrototype> {
        let (validated_name, validated_description) =
            validate_details_of_prototype(name, description)?;

        Ok(Self {
            id,
            id_of_project,
            name: validated_name,
            description: validated_description,
            ludeme: ludeme_source,
        })
    }

    pub fn update(
        &mut self,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<(), ErrorOfPrototype> {
        let (validated_name, validated_description) =
            validate_details_of_prototype(name, description)?;

        self.name = validated_name;
        self.description = validated_description;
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

    pub fn description(&self) -> &DescriptionOfPrototype {
        &self.description
    }

    pub fn ludeme(&self) -> &LudemeOfPrototype {
        &self.ludeme
    }
}

fn validate_details_of_prototype(
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<(NameOfPrototype, DescriptionOfPrototype), ErrorOfPrototype> {
    let validated_name = NameOfPrototype::try_new(name.as_ref().to_owned())?;
    let validated_description = DescriptionOfPrototype::try_new(description.as_ref().to_owned())?;

    Ok((validated_name, validated_description))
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
        let id_of_project = IdOfProject::new_v4();
        let created_prototype = Prototype::create(id_of_project, "Chess", "", "(game Chess)")
            .expect("prototype should be valid");

        assert_eq!(created_prototype.id_of_project(), &id_of_project);
        assert_eq!(created_prototype.ludeme().as_ref(), "(game Chess)");
    }

    #[test]
    fn updates_details_without_changing_identity_parent_or_ludeme() {
        let id_of_project = IdOfProject::new_v4();
        let mut existing_prototype =
            Prototype::create(id_of_project, "Chess", "old", "source").unwrap();
        let original_prototype_id = *existing_prototype.id();

        existing_prototype.update("Chess 2", "new").unwrap();

        assert_eq!(existing_prototype.id(), &original_prototype_id);
        assert_eq!(existing_prototype.id_of_project(), &id_of_project);
        assert_eq!(existing_prototype.ludeme().as_ref(), "source");
        assert_eq!(existing_prototype.description().as_ref(), "new");
    }

    #[test]
    fn failed_update_is_atomic() {
        let mut existing_prototype =
            Prototype::create(IdOfProject::new_v4(), "Chess", "old", "source").unwrap();
        let original_prototype = existing_prototype.clone();

        let update_result = existing_prototype.update(" ", "changed");

        assert_eq!(
            update_result,
            Err(ErrorOfPrototype::InvalidName(
                ErrorOfNameOfPrototype::empty()
            ))
        );
        assert_eq!(existing_prototype, original_prototype);
    }

    #[test]
    fn reconstitutes_existing_identity() {
        let id = IdOfPrototype::new_v4();
        let id_of_project = IdOfProject::new_v4();
        let reconstituted_prototype =
            Prototype::reconstitute(id, id_of_project, "Chess", "description", "(game Chess)")
                .expect("prototype should be valid");

        assert_eq!(reconstituted_prototype.id(), &id);
        assert_eq!(reconstituted_prototype.id_of_project(), &id_of_project);
        assert_eq!(reconstituted_prototype.ludeme().as_ref(), "(game Chess)");
    }

    #[test]
    fn exposes_the_prototype_validation_rules() {
        assert_eq!(RULES_OF_PROTOTYPE.name.max_graphemes, 120);
        assert_eq!(RULES_OF_PROTOTYPE.description.max_graphemes, 4_000);
    }
}
