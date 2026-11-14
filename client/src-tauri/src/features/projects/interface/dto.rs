//! Types that cross the Tauri IPC boundary.
//!
//! These are intentionally separate from domain types: the frontend sees
//! JSON-friendly DTOs and UUID strings, never domain value objects.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::features::projects::domain::Project;

/// A field in the Project IPC request contract.
///
/// Error responses use this enum instead of arbitrary strings, keeping their
/// field references aligned with the form-facing IPC contract.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FieldOfProject {
    Name,
    Description,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDto {
    pub id: String,
    pub name: String,
    pub description: String,
}

impl From<Project> for ProjectDto {
    fn from(project: Project) -> Self {
        Self {
            id: project.id().to_string(),
            name: project.name().to_string(),
            description: project.description().to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectRequest {
    pub name: String,
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProjectRequest {
    pub id: String,
    pub name: String,
    pub description: String,
}

#[cfg(test)]
mod tests {
    use crate::features::projects::domain::Project;

    use super::{CreateProjectRequest, FieldOfProject, ProjectDto, UpdateProjectRequest};

    #[test]
    fn serializes_project_field_names_as_ipc_field_keys() {
        assert_eq!(
            serde_json::to_string(&FieldOfProject::Name).unwrap(),
            r#""name""#
        );
        assert_eq!(
            serde_json::to_string(&FieldOfProject::Description).unwrap(),
            r#""description""#
        );
    }

    #[test]
    fn maps_domain_project_to_ipc_dto() {
        let project = Project::create("Chess Research", "Opening ideas").expect("valid Project");

        let dto = ProjectDto::from(project.clone());

        assert_eq!(dto.id, project.id().to_string());
        assert_eq!(dto.name, "Chess Research");
        assert_eq!(dto.description, "Opening ideas");
    }

    #[test]
    fn request_dtos_deserialize_camel_case_json() {
        let create: CreateProjectRequest =
            serde_json::from_str(r#"{"name":"Chess","description":"Research"}"#)
                .expect("create request should deserialize");
        assert_eq!(create.name, "Chess");
        assert_eq!(create.description, "Research");

        let update: UpdateProjectRequest =
            serde_json::from_str(r#"{"id":"project-id","name":"Go","description":"Strategy"}"#)
                .expect("update request should deserialize");
        assert_eq!(update.id, "project-id");
        assert_eq!(update.name, "Go");
        assert_eq!(update.description, "Strategy");
    }
}
