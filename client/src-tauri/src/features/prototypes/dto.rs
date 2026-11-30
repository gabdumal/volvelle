use serde::{Deserialize, Serialize};
use specta::Type;

use super::model::{Prototype, SummaryOfPrototype};

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreateRequestOfPrototype {
    pub id_of_project: String,
    pub name: String,
    pub notes: String,
    pub name_of_source_file: String,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateRequestOfPrototype {
    pub id_of_project: String,
    pub id_of_prototype: String,
    pub name: String,
    pub notes: String,
    pub name_of_source_file: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfPrototype {
    pub id: String,
    pub id_of_project: String,
    pub name: String,
    pub notes: String,
    pub name_of_source_file: String,
    pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfSummaryOfPrototype {
    pub id: String,
    pub id_of_project: String,
    pub name: String,
    pub notes: String,
}

impl From<Prototype> for DtoOfPrototype {
    fn from(prototype: Prototype) -> Self {
        Self {
            id: prototype.id().to_string(),
            id_of_project: prototype.id_of_project().to_string(),
            name: prototype.name().to_string(),
            notes: prototype.notes().to_string(),
            name_of_source_file: prototype.name_of_source_file().to_string(),
            content: prototype.content().as_ref().to_owned(),
        }
    }
}

impl From<SummaryOfPrototype> for DtoOfSummaryOfPrototype {
    fn from(prototype: SummaryOfPrototype) -> Self {
        Self {
            id: prototype.id.to_string(),
            id_of_project: prototype.id_of_project.to_string(),
            name: prototype.name.to_string(),
            notes: prototype.notes.to_string(),
        }
    }
}

impl From<&Prototype> for DtoOfSummaryOfPrototype {
    fn from(prototype: &Prototype) -> Self {
        Self {
            id: prototype.id().to_string(),
            id_of_project: prototype.id_of_project().to_string(),
            name: prototype.name().to_string(),
            notes: prototype.notes().to_string(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FieldOfPrototype {
    Name,
    Notes,
    Content,
    NameOfSourceFile,
}
