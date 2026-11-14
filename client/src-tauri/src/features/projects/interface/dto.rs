//! Request and response types for Project Tauri commands.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::features::projects::domain::Project;

// One field list drives request payloads and typed validation-error keys.
macro_rules! define_entity_request_contract {
    (
        $field_enum:ident,
        $create_request:ident,
        $update_request:ident {
            $($variant:ident => $field:ident: $field_type:ty),+ $(,)?
        }
    ) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
        #[serde(rename_all = "camelCase")]
        pub enum $field_enum {
            $($variant),+
        }

        #[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
        #[serde(rename_all = "camelCase")]
        pub struct $create_request {
            $(pub $field: $field_type),+
        }

        #[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
        #[serde(rename_all = "camelCase")]
        pub struct $update_request {
            pub id: String,
            $(pub $field: $field_type),+
        }
    };
}

define_entity_request_contract!(
    FieldOfProject,
    CreateRequestOfProject,
    UpdateRequestOfProject {
        Name => name: String,
        Description => description: String,
    }
);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfProject {
    pub id: String,
    pub name: String,
    pub description: String,
}

impl From<Project> for DtoOfProject {
    fn from(project: Project) -> Self {
        Self {
            id: project.id().to_string(),
            name: project.name().to_string(),
            description: project.description().to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::features::projects::domain::Project;

    use super::{CreateRequestOfProject, DtoOfProject, FieldOfProject, UpdateRequestOfProject};

    #[test]
    fn serializes_field_names_as_request_keys() {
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
    fn converts_a_domain_project_to_its_ipc_dto() {
        let project = Project::create("Chess Research", "Opening ideas").expect("valid Project");
        let dto = DtoOfProject::from(project.clone());

        assert_eq!(dto.id, project.id().to_string());
        assert_eq!(dto.name, "Chess Research");
        assert_eq!(dto.description, "Opening ideas");
    }

    #[test]
    fn request_types_deserialize_camel_case_json() {
        let create: CreateRequestOfProject =
            serde_json::from_str(r#"{"name":"Chess","description":"Research"}"#)
                .expect("create request should deserialize");
        assert_eq!(create.name, "Chess");
        assert_eq!(create.description, "Research");

        let update: UpdateRequestOfProject =
            serde_json::from_str(r#"{"id":"project-id","name":"Go","description":"Strategy"}"#)
                .expect("update request should deserialize");
        assert_eq!(update.id, "project-id");
        assert_eq!(update.name, "Go");
        assert_eq!(update.description, "Strategy");
    }
}
