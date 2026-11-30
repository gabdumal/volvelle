use tauri::State;

use crate::{
    app::state::StateOfApp,
    shared::domain::ids::{IdOfPrototype, IdOfVariant},
};

use super::{
    dto::{
        DtoOfCatalogueOfVariants, DtoOfVariant, RequestToUpdateActivationOfVariants,
        RequestToUpdateAnnotationsOfVariant,
    },
    errors::CommandErrorOfVariant,
    model::AnnotationsOfVariant,
    operations,
    persistence::ChangeOfActivationOfVariant,
};

#[tauri::command]
#[specta::specta]
pub async fn get_catalogue_of_prototype(
    state: State<'_, StateOfApp>,
    id_of_prototype: String,
) -> Result<DtoOfCatalogueOfVariants, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&id_of_prototype)?;
    operations::get_catalogue_of_prototype(&state.database, id_of_prototype)
        .await
        .map(DtoOfCatalogueOfVariants::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn update_activation_of_variants(
    state: State<'_, StateOfApp>,
    request: RequestToUpdateActivationOfVariants,
) -> Result<DtoOfCatalogueOfVariants, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    let updates = request
        .updates
        .into_iter()
        .map(|update| {
            Ok(ChangeOfActivationOfVariant {
                id_of_variant: parse_id_of_variant(&update.id_of_variant)?,
                is_active: update.is_active,
            })
        })
        .collect::<Result<Vec<_>, CommandErrorOfVariant>>()?;

    operations::update_activation_of_variants(&state.database, id_of_prototype, updates)
        .await
        .map(DtoOfCatalogueOfVariants::from)
        .map_err(Into::into)
}

#[tauri::command]
#[specta::specta]
pub async fn update_annotations_of_variant(
    state: State<'_, StateOfApp>,
    request: RequestToUpdateAnnotationsOfVariant,
) -> Result<DtoOfVariant, CommandErrorOfVariant> {
    let id_of_prototype = parse_id_of_prototype(&request.id_of_prototype)?;
    let id_of_variant = parse_id_of_variant(&request.id_of_variant)?;

    operations::update_annotations_of_variant(
        &state.database,
        id_of_prototype,
        id_of_variant,
        AnnotationsOfVariant {
            name: request.name,
            notes: request.notes,
        },
    )
    .await
    .map(|variant| DtoOfVariant::from(&variant))
    .map_err(Into::into)
}

fn parse_id_of_prototype(id: &str) -> Result<IdOfPrototype, CommandErrorOfVariant> {
    id.parse::<IdOfPrototype>()
        .map_err(|_| CommandErrorOfVariant::invalid_id_of_prototype())
}

fn parse_id_of_variant(id: &str) -> Result<IdOfVariant, CommandErrorOfVariant> {
    id.parse::<IdOfVariant>()
        .map_err(|_| CommandErrorOfVariant::invalid_id_of_variant())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{RequestToUpdateActivationOfVariants, RequestToUpdateAnnotationsOfVariant};

    #[test]
    fn annotation_request_accepts_an_unnamed_variant() {
        let request = serde_json::from_value::<RequestToUpdateAnnotationsOfVariant>(json!({
            "idOfPrototype": "00000000-0000-4000-8000-000000000001",
            "idOfVariant": "00000000-0000-4000-8000-000000000002",
            "name": null,
            "notes": "Designer notes"
        }))
        .unwrap();

        assert_eq!(request.name, None);
        assert_eq!(request.notes, "Designer notes");
    }

    #[test]
    fn activation_request_preserves_a_batch_of_staged_changes() {
        let request = serde_json::from_value::<RequestToUpdateActivationOfVariants>(json!({
            "idOfPrototype": "00000000-0000-4000-8000-000000000001",
            "updates": [
                { "idOfVariant": "00000000-0000-4000-8000-000000000002", "isActive": true },
                { "idOfVariant": "00000000-0000-4000-8000-000000000003", "isActive": false }
            ]
        }))
        .unwrap();

        assert_eq!(request.updates.len(), 2);
        assert!(request.updates[0].is_active);
        assert!(!request.updates[1].is_active);
    }
}
