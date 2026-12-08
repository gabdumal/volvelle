use serde::{Deserialize, Serialize};
use specta::Type;

use super::model::Project;

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToCreateProject {
    pub name: String,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RequestToUpdateProject {
    pub id: String,
    pub name: String,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ResponseOfProjectDetails {
    pub id: String,
    pub name: String,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInListOfProjects {
    pub id: String,
    pub name: String,
    pub notes: String,
}

impl From<Project> for ResponseOfProjectDetails {
    fn from(project: Project) -> Self {
        Self {
            id: project.id().to_string(),
            name: project.name().to_string(),
            notes: project.notes().to_string(),
        }
    }
}

impl From<&Project> for ProjectInListOfProjects {
    fn from(project: &Project) -> Self {
        Self {
            id: project.id().to_string(),
            name: project.name().to_string(),
            notes: project.notes().to_string(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FieldOfProject {
    Name,
    Notes,
}
