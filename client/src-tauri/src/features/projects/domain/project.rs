use thiserror::Error;

use super::{
    ProjectDescription, ProjectDescriptionError, ProjectId, ProjectName, ProjectNameError,
};

/// A game-development project.
///
/// `Project` is the aggregate root for project-level information. It owns its
/// identity and controls changes to its name and description.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    id: ProjectId,
    name: ProjectName,
    description: ProjectDescription,
}

impl Project {
    /// Creates a project with a newly generated UUID v4 identifier.
    pub fn create(
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ProjectError> {
        Self::build(ProjectId::new_v4(), name, description)
    }

    /// Reconstitutes a project with an existing identifier.
    ///
    /// This is intended for persistence and backup restoration. The supplied
    /// values pass through the same validation as newly created projects.
    pub fn reconstitute(
        id: ProjectId,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ProjectError> {
        Self::build(id, name, description)
    }

    /// Shared validated construction path for new and restored Projects.
    fn build(
        id: ProjectId,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<Self, ProjectError> {
        let name = ProjectName::try_new(name.as_ref().to_owned())?;
        let description = ProjectDescription::try_new(description.as_ref().to_owned())?;

        Ok(Self {
            id,
            name,
            description,
        })
    }

    /// Updates the editable details without changing the project's identity.
    ///
    /// Both new values are validated before any state is changed. A failed
    /// update therefore leaves the aggregate unchanged.
    pub fn update(
        &mut self,
        name: impl AsRef<str>,
        description: impl AsRef<str>,
    ) -> Result<(), ProjectError> {
        let name = ProjectName::try_new(name.as_ref().to_owned())?;
        let description = ProjectDescription::try_new(description.as_ref().to_owned())?;

        self.name = name;
        self.description = description;

        Ok(())
    }

    /// Returns this project's stable identifier.
    pub fn id(&self) -> &ProjectId {
        &self.id
    }

    /// Returns this project's validated name.
    pub fn name(&self) -> &ProjectName {
        &self.name
    }

    /// Returns this project's validated description.
    pub fn description(&self) -> &ProjectDescription {
        &self.description
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ProjectError {
    #[error(transparent)]
    InvalidName(#[from] ProjectNameError),

    #[error(transparent)]
    InvalidDescription(#[from] ProjectDescriptionError),
}

#[cfg(test)]
mod tests {
    use super::{Project, ProjectError};
    use crate::features::projects::{
        DEFINITIONS_OF_PROJECT,
        domain::{ProjectDescriptionError, ProjectId, ProjectNameError},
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
        let description = "x".repeat(
            DEFINITIONS_OF_PROJECT
                .entity
                .fields
                .description
                .max_graphemes
                + 1,
        );

        assert_eq!(
            Project::create("Chess variants", description),
            Err(ProjectError::InvalidDescription(
                ProjectDescriptionError::TooLong {
                    max_graphemes: DEFINITIONS_OF_PROJECT
                        .entity
                        .fields
                        .description
                        .max_graphemes,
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
            Err(ProjectError::InvalidName(ProjectNameError::Empty))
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
            "x".repeat(
                DEFINITIONS_OF_PROJECT
                    .entity
                    .fields
                    .description
                    .max_graphemes
                    + 1,
            ),
        );

        assert_eq!(
            result,
            Err(ProjectError::InvalidDescription(
                ProjectDescriptionError::TooLong {
                    max_graphemes: DEFINITIONS_OF_PROJECT
                        .entity
                        .fields
                        .description
                        .max_graphemes,
                }
            ))
        );
        assert_eq!(project, original);
    }

    #[test]
    fn reconstitutes_a_project_with_an_existing_identity() {
        let id = ProjectId::new_v4();
        let project = Project::reconstitute(id, "Restored", "From backup").expect("valid project");

        assert_eq!(project.id(), &id);
        assert_eq!(project.name().as_ref(), "Restored");
        assert_eq!(project.description().as_ref(), "From backup");
    }
}
