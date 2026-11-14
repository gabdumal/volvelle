use thiserror::Error;

use super::{
    DescriptionOfProject, ErrorOfDescriptionOfProject, ErrorOfNameOfProject, IdOfProject,
    NameOfProject,
};

/// Aggregate root for a game-development project.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    id: IdOfProject,
    name: NameOfProject,
    description: DescriptionOfProject,
}

impl Project {
    /// Creates a project with a new UUID v4 identifier.
    pub fn create(
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ErrorOfProject> {
        Self::build(IdOfProject::new_v4(), name, description)
    }

    /// Rebuilds a persisted project and validates its stored fields.
    pub fn reconstitute(
        id: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ErrorOfProject> {
        Self::build(id, name, description)
    }

    fn build(
        id: IdOfProject,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ErrorOfProject> {
        let (name, description) = validate_details(name, description)?;

        Ok(Self {
            id,
            name,
            description,
        })
    }

    /// Validates both fields before changing either one.
    pub fn update(
        &mut self,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<(), ErrorOfProject> {
        let (name, description) = validate_details(name, description)?;
        self.name = name;
        self.description = description;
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

fn validate_details(
    name: impl AsRef<str>,
    description: impl AsRef<str>,
) -> Result<(NameOfProject, DescriptionOfProject), ErrorOfProject> {
    let name = NameOfProject::try_new(name.as_ref().to_owned())?;
    let description = DescriptionOfProject::try_new(description.as_ref().to_owned())?;

    Ok((name, description))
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
        let project = Project::create("Chess variants", "Research notes").expect("valid project");

        assert_eq!(project.name().as_ref(), "Chess variants");
        assert_eq!(project.description().as_ref(), "Research notes");
        assert!(!project.id().to_string().is_empty());
    }

    #[test]
    fn allows_an_empty_description() {
        let project = Project::create("Chess variants", "").expect("valid project");

        assert_eq!(project.description().as_ref(), "");
    }

    #[test]
    fn rejects_a_description_over_the_grapheme_limit() {
        let description = "x".repeat(RULES_OF_PROJECT.description.max_graphemes + 1);

        assert_eq!(
            Project::create("Chess variants", description),
            Err(ErrorOfProject::InvalidDescription(
                ErrorOfDescriptionOfProject::TooLong {
                    max_graphemes: RULES_OF_PROJECT.description.max_graphemes,
                }
            ))
        );
    }

    #[test]
    fn update_preserves_identity_and_changes_details() {
        let mut project =
            Project::create("First name", "First description").expect("valid project");
        let original_id = *project.id();

        project
            .update("Updated name", "Updated description")
            .expect("valid update");

        assert_eq!(project.id(), &original_id);
        assert_eq!(project.name().as_ref(), "Updated name");
        assert_eq!(project.description().as_ref(), "Updated description");
    }

    #[test]
    fn failed_name_update_does_not_partially_mutate_project() {
        let mut project =
            Project::create("Original", "Original description").expect("valid project");
        let original = project.clone();

        let result = project.update("  ", "Changed description");

        assert_eq!(
            result,
            Err(ErrorOfProject::InvalidName(ErrorOfNameOfProject::Empty))
        );
        assert_eq!(project, original);
    }

    #[test]
    fn failed_description_update_does_not_partially_mutate_project() {
        let mut project =
            Project::create("Original", "Original description").expect("valid project");
        let original = project.clone();

        let result = project.update(
            "Changed name",
            "x".repeat(RULES_OF_PROJECT.description.max_graphemes + 1),
        );

        assert_eq!(
            result,
            Err(ErrorOfProject::InvalidDescription(
                ErrorOfDescriptionOfProject::TooLong {
                    max_graphemes: RULES_OF_PROJECT.description.max_graphemes,
                }
            ))
        );
        assert_eq!(project, original);
    }

    #[test]
    fn reconstitutes_a_project_with_an_existing_identifier() {
        let id = IdOfProject::new_v4();
        let project = Project::reconstitute(id, "Restored", "From backup").expect("valid project");

        assert_eq!(project.id(), &id);
        assert_eq!(project.name().as_ref(), "Restored");
        assert_eq!(project.description().as_ref(), "From backup");
    }

    #[test]
    fn reports_invalid_names() {
        assert_eq!(
            Project::create(" \t\n", "Description"),
            Err(ErrorOfProject::InvalidName(ErrorOfNameOfProject::Empty))
        );
    }
}
