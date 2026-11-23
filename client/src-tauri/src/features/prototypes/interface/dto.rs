use serde::Serialize;
use specta::Type;

use crate::{
    features::prototypes::domain::Prototype, shared::interface::define_request_types_of_entity,
};

define_request_types_of_entity!(
    FieldOfPrototype,
    CreateRequestOfPrototype {
        id_of_project: String,
        name: String,
        description: String,
        ludeme: String,
    },
    UpdateRequestOfPrototype {
        name: String,
        description: String,
    },
    fields { Name, Description }
);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub struct FieldsOfPrototype {
    pub name: &'static str,
    pub description: &'static str,
}

pub const FIELD_OF_PROTOTYPE: FieldsOfPrototype = FieldsOfPrototype {
    name: "name",
    description: "description",
};

impl FieldOfPrototype {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Name => FIELD_OF_PROTOTYPE.name,
            Self::Description => FIELD_OF_PROTOTYPE.description,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfPrototypeSummary {
    pub id: String,
    pub id_of_project: String,
    pub name: String,
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DtoOfPrototype {
    pub id: String,
    pub id_of_project: String,
    pub name: String,
    pub description: String,
    pub ludeme: String,
}

impl From<Prototype> for DtoOfPrototypeSummary {
    fn from(prototype: Prototype) -> Self {
        Self {
            id: prototype.id().to_string(),
            id_of_project: prototype.id_of_project().to_string(),
            name: prototype.name().to_string(),
            description: prototype.description().to_string(),
        }
    }
}

impl From<Prototype> for DtoOfPrototype {
    fn from(prototype: Prototype) -> Self {
        Self {
            id: prototype.id().to_string(),
            id_of_project: prototype.id_of_project().to_string(),
            name: prototype.name().to_string(),
            description: prototype.description().to_string(),
            ludeme: prototype.ludeme().as_ref().to_owned(),
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::features::{projects::domain::IdOfProject, prototypes::domain::Prototype};

    use super::{
        CreateRequestOfPrototype, DtoOfPrototype, DtoOfPrototypeSummary, FieldOfPrototype,
        UpdateRequestOfPrototype,
    };

    #[test]
    fn serializes_editable_field_names_as_request_keys() {
        assert_eq!(
            serde_json::to_value(FieldOfPrototype::Name).unwrap(),
            json!("name")
        );
        assert_eq!(
            serde_json::to_value(FieldOfPrototype::Description).unwrap(),
            json!("description")
        );
    }

    #[test]
    fn converts_a_prototype_to_full_and_summary_dtos() {
        let id_of_project = IdOfProject::new_v4();
        let source = "  (game \"Chess\")\n";
        let prototype = Prototype::create(id_of_project, "Chess", "Opening research", source)
            .expect("valid prototype");

        let summary_dto = DtoOfPrototypeSummary::from(prototype.clone());
        let full_dto = DtoOfPrototype::from(prototype.clone());

        assert_eq!(summary_dto.id, prototype.id().to_string());
        assert_eq!(summary_dto.id_of_project, id_of_project.to_string());
        assert_eq!(summary_dto.name, "Chess");
        assert_eq!(summary_dto.description, "Opening research");
        let summary_json = serde_json::to_value(&summary_dto).unwrap();
        let summary_fields = summary_json.as_object().unwrap();
        assert!(summary_fields.contains_key("idOfProject"));
        assert!(!summary_fields.contains_key("ludeme"));

        assert_eq!(full_dto.id, prototype.id().to_string());
        assert_eq!(full_dto.id_of_project, id_of_project.to_string());
        assert_eq!(full_dto.ludeme, source);
    }

    #[test]
    fn prototype_requests_deserialize_id_of_project_as_camel_case() {
        let id_of_project = IdOfProject::new_v4().to_string();
        let create_request: CreateRequestOfPrototype = serde_json::from_value(json!({
            "idOfProject": id_of_project.clone(),
            "name": "Chess",
            "description": "Research",
            "ludeme": "(game Chess)"
        }))
        .expect("create request should deserialize");

        assert_eq!(create_request.id_of_project, id_of_project);
        assert_eq!(create_request.name, "Chess");
        assert_eq!(create_request.description, "Research");
        assert_eq!(create_request.ludeme, "(game Chess)");

        let update_request: UpdateRequestOfPrototype = serde_json::from_value(json!({
            "id": "prototype-id",
            "name": "Chess 2",
            "description": "Updated"
        }))
        .expect("update request should deserialize");

        assert_eq!(update_request.id, "prototype-id");
        assert_eq!(update_request.name, "Chess 2");
        assert_eq!(update_request.description, "Updated");

        let update_with_ludeme = serde_json::from_value::<UpdateRequestOfPrototype>(json!({
            "id": "prototype-id",
            "name": "Chess 2",
            "description": "Updated",
            "ludeme": "attempted replacement",
        }));
        assert!(
            update_with_ludeme.is_err(),
            "prototype update must reject a Ludeme field"
        );
    }
}
