use thiserror::Error;

use super::{ProjectId, ProjectName, ProjectNameError};

/// A game-development project.
///
/// `Project` is the aggregate root for project-level information. It owns its
/// identity and validates changes to its name and description.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    id: ProjectId,
    name: ProjectName,
    description: String,
}

impl Project {
    /// Maximum number of Unicode scalar values in a project description.
    pub const MAX_DESCRIPTION_LENGTH: usize = 4_000;

    /// Creates a new project and generates its identity.
    pub fn create(
        name: impl AsRef<str>,
        description: impl Into<String>,
    ) -> Result<Self, ProjectError> {
        Self::build(ProjectId::new(), name, description)
    }

    /// Reconstitutes a project with an existing identity.
    ///
    /// This is intended for persistence and backup restoration. The supplied
    /// values are validated just like values used to create a new project.
    pub fn reconstitute(
        id: ProjectId,
        name: impl AsRef<str>,
        description: impl Into<String>,
    ) -> Result<Self, ProjectError> {
        Self::build(id, name, description)
    }

    fn build(
        id: ProjectId,
        name: impl AsRef<str>,
        description: impl Into<String>,
    ) -> Result<Self, ProjectError> {
        let name = ProjectName::new(name)?;
        let description = description.into();
        Self::validate_description(&description)?;

        Ok(Self {
            id,
            name,
            description,
        })
    }

    /// Updates the editable project details without changing its identity.
    ///
    /// Both values are validated before the aggregate is mutated, so a failed
    /// update leaves the project unchanged.
    pub fn update_details(
        &mut self,
        name: impl AsRef<str>,
        description: impl Into<String>,
    ) -> Result<(), ProjectError> {
        let name = ProjectName::new(name)?;
        let description = description.into();
        Self::validate_description(&description)?;

        self.name = name;
        self.description = description;

        Ok(())
    }

    /// Returns this project's stable identity.
    pub const fn id(&self) -> ProjectId {
        self.id
    }

    /// Returns this project's validated name.
    pub fn name(&self) -> &ProjectName {
        &self.name
    }

    /// Returns this project's description.
    pub fn description(&self) -> &str {
        &self.description
    }

    fn validate_description(description: &str) -> Result<(), ProjectError> {
        if description.chars().count() > Self::MAX_DESCRIPTION_LENGTH {
            return Err(ProjectError::DescriptionTooLong {
                max_chars: Self::MAX_DESCRIPTION_LENGTH,
            });
        }

        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ProjectError {
    #[error(transparent)]
    InvalidName(#[from] ProjectNameError),

    #[error("Project description cannot exceed {max_chars} characters.")]
    DescriptionTooLong { max_chars: usize },
}

#[cfg(test)]
mod tests {
    use super::{Project, ProjectError};
    use crate::features::projects::domain::{ProjectId, ProjectNameError};

    #[test]
    fn creates_project_with_generated_identity() {
        let project = Project::create("Chess variants", "Research notes").expect("valid project");

        assert_eq!(project.name().as_str(), "Chess variants");
        assert_eq!(project.description(), "Research notes");
        assert_ne!(
            project.id().to_string(),
            "00000000-0000-0000-0000-000000000000"
        );
    }

    #[test]
    fn allows_an_empty_description() {
        let project = Project::create("Chess variants", "").expect("valid project");

        assert_eq!(project.description(), "");
    }

    #[test]
    fn rejects_a_description_over_the_limit() {
        let description = "x".repeat(Project::MAX_DESCRIPTION_LENGTH + 1);

        assert_eq!(
            Project::create("Chess variants", description),
            Err(ProjectError::DescriptionTooLong {
                max_chars: Project::MAX_DESCRIPTION_LENGTH,
            })
        );
    }

    #[test]
    fn update_preserves_identity_and_changes_details() {
        let mut project =
            Project::create("First name", "First description").expect("valid project");
        let original_id = project.id();

        project
            .update_details("Updated name", "Updated description")
            .expect("valid update");

        assert_eq!(project.id(), original_id);
        assert_eq!(project.name().as_str(), "Updated name");
        assert_eq!(project.description(), "Updated description");
    }

    #[test]
    fn failed_update_does_not_partially_mutate_project() {
        let mut project =
            Project::create("Original", "Original description").expect("valid project");
        let original = project.clone();

        let result = project.update_details("  ", "Changed description");

        assert_eq!(
            result,
            Err(ProjectError::InvalidName(ProjectNameError::Empty))
        );
        assert_eq!(project, original);
    }

    #[test]
    fn reconstitutes_project_with_existing_identity() {
        let id = ProjectId::new();
        let project =
            Project::reconstitute(id, "Restored", "From backup").expect("valid restored project");

        assert_eq!(project.id(), id);
        assert_eq!(project.name().as_str(), "Restored");
        assert_eq!(project.description(), "From backup");
    }
}
