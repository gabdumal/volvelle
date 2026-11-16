use thiserror::Error;

use super::{
    DescriptionOfProject, ErrorOfDescriptionOfProject, ErrorOfNameOfProject, IdOfProject,
    NameOfProject,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    id: IdOfProject,
    name: NameOfProject,
    description: DescriptionOfProject,
}

impl Project {
    pub fn create(
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ErrorOfProject> {
        Self::build_project(IdOfProject::new_v4(), name, description)
    }

    pub fn reconstitute(
        id: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ErrorOfProject> {
        Self::build_project(id, name, description)
    }

    fn build_project(
        id: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ErrorOfProject> {
        let (validated_name, validated_description) =
            validate_details_of_project(name, description)?;

        Ok(Self {
            id,
            name: validated_name,
            description: validated_description,
        })
    }

    pub fn update(
        &mut self,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<(), ErrorOfProject> {
        let (validated_name, validated_description) =
            validate_details_of_project(name, description)?;

        self.name = validated_name;
        self.description = validated_description;
        Ok(())
    }

    pub fn id(&self) -> &IdOfProject {
        &self.id
    }

    pub fn name(&self) -> &NameOfProject {
        &self.name
    }

    pub fn description(&self) -> &DescriptionOfProject {
        &self.description
    }
}

fn validate_details_of_project(
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<(NameOfProject, DescriptionOfProject), ErrorOfProject> {
    let validated_name = NameOfProject::try_new(name.as_ref().to_owned())?;
    let validated_description = DescriptionOfProject::try_new(description.as_ref().to_owned())?;

    Ok((validated_name, validated_description))
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ErrorOfProject {
    #[error(transparent)]
    InvalidName(#[from] ErrorOfNameOfProject),

    #[error(transparent)]
    InvalidDescription(#[from] ErrorOfDescriptionOfProject),
}

#[cfg(test)]
mod tests {
    use super::{ErrorOfProject, Project};
    use crate::features::projects::domain::{
        ErrorOfDescriptionOfProject, ErrorOfNameOfProject, IdOfProject, RULES_OF_PROJECT,
    };

    #[test]
    fn creates_project_with_generated_identity() {
        let created_project =
            Project::create("Chess variants", "Research notes").expect("valid project");

        assert_eq!(created_project.name().as_ref(), "Chess variants");
        assert_eq!(created_project.description().as_ref(), "Research notes");
        assert!(!created_project.id().to_string().is_empty());
    }

    #[test]
    fn allows_an_empty_description() {
        let created_project = Project::create("Chess variants", "").expect("valid project");

        assert_eq!(created_project.description().as_ref(), "");
    }

    #[test]
    fn rejects_a_description_over_the_grapheme_limit() {
        let description_over_limit = "x".repeat(RULES_OF_PROJECT.description.max_graphemes + 1);

        assert_eq!(
            Project::create("Chess variants", description_over_limit),
            Err(ErrorOfProject::InvalidDescription(
                ErrorOfDescriptionOfProject::too_long(RULES_OF_PROJECT.description.max_graphemes)
            ))
        );
    }

    #[test]
    fn update_preserves_identity_and_changes_details() {
        let mut existing_project =
            Project::create("First name", "First description").expect("valid project");
        let original_id_of_project = *existing_project.id();

        existing_project
            .update("Updated name", "Updated description")
            .expect("valid update");

        assert_eq!(existing_project.id(), &original_id_of_project);
        assert_eq!(existing_project.name().as_ref(), "Updated name");
        assert_eq!(
            existing_project.description().as_ref(),
            "Updated description"
        );
    }

    #[test]
    fn failed_name_update_does_not_partially_mutate_project() {
        let mut existing_project =
            Project::create("Original", "Original description").expect("valid project");
        let original_project = existing_project.clone();

        let update_result = existing_project.update("  ", "Changed description");

        assert_eq!(
            update_result,
            Err(ErrorOfProject::InvalidName(ErrorOfNameOfProject::empty()))
        );
        assert_eq!(existing_project, original_project);
    }

    #[test]
    fn failed_description_update_does_not_partially_mutate_project() {
        let mut existing_project =
            Project::create("Original", "Original description").expect("valid project");
        let original_project = existing_project.clone();
        let description_over_limit = "x".repeat(RULES_OF_PROJECT.description.max_graphemes + 1);

        let update_result = existing_project.update("Changed name", description_over_limit);

        assert_eq!(
            update_result,
            Err(ErrorOfProject::InvalidDescription(
                ErrorOfDescriptionOfProject::too_long(RULES_OF_PROJECT.description.max_graphemes)
            ))
        );
        assert_eq!(existing_project, original_project);
    }

    #[test]
    fn reconstitutes_a_project_with_an_existing_identifier() {
        let id_of_project = IdOfProject::new_v4();
        let reconstituted_project =
            Project::reconstitute(id_of_project, "Restored", "From backup").expect("valid project");

        assert_eq!(reconstituted_project.id(), &id_of_project);
        assert_eq!(reconstituted_project.name().as_ref(), "Restored");
        assert_eq!(reconstituted_project.description().as_ref(), "From backup");
    }

    #[test]
    fn reports_invalid_names() {
        assert_eq!(
            Project::create("", "Description"),
            Err(ErrorOfProject::InvalidName(ErrorOfNameOfProject::empty()))
        );
    }
}
