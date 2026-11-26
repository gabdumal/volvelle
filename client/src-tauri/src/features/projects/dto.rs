use serde::{Deserialize, Serialize};
use specta::Type;

use super::model::Project;

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreateRequestOfProject {
    pub name: String,
    pub notes: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateRequestOfProject {
    pub id: String,
    pub name: String,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfProject {
    pub id: String,
    pub name: String,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfSummaryOfProject {
    pub id: String,
    pub name: String,
    pub notes: String,
}

impl From<Project> for DtoOfProject {
    fn from(project: Project) -> Self {
        Self {
            id: project.id().to_string(),
            name: project.name().to_string(),
            notes: project.notes().to_string(),
        }
    }
}

impl From<&Project> for DtoOfSummaryOfProject {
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
